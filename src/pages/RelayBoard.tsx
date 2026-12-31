import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNow, useToday, useTitle } from '../app/hooks';
import { useStore } from '../app/store';
import { allObligations, daysLeft, obligations, determine } from '../domain/breach';
import { EVENT_INFO, ROLE_INFO, SITES, siteNames, STATUS_INFO, STATUS_ORDER, TYPES } from '../domain/catalog';
import { isActive, can } from '../domain/lifecycle';
import { progress, PHASES, type Phase } from '../domain/runbooks';
import { nextUpdateDue, SEVERITY_LEVELS } from '../domain/severity';
import { isOverdue } from '../domain/actions';
import { postmortemDue } from '../domain/postmortem';
import { summarize, within } from '../domain/metrics';
import { formatDate, formatDuration, formatStamp, formatTime } from '../domain/time';
import { parseQuickAdd } from '../domain/quickadd';
import type { Incident, EventKind } from '../domain/types';
import { clockText, Digits, Modal, SevBadge } from '../ui/kit';
import { logEvent } from '../data/repo';
import { RelayIcon as Icon } from '../ui/RelayIcon';
import { SiteTheatre, SEV_COLOR } from './SiteTheatre';

const eventColor: Record<EventKind, string> = {
  detected: '#f18c65',
  declared: '#ef8b5b',
  severity: '#f18c65',
  status: '#75c7ce',
  role: '#8498ad',
  event: '#bacbd6',
  decision: '#c1b1ec',
  action: '#74c1b0',
  note: '#8e9fb3',
  update: '#e6bd77',
  runbook: '#8ec5ab',
  breach: '#c3a6e4',
};
const phaseKeys: Phase[] = ['contain', 'assess', 'recover', 'notify'];
function stageProgress(i: Incident) {
  return STATUS_ORDER.indexOf(i.status);
}
function Countdown({ ms, tone }: { ms: number; tone?: string }) {
  return (
    <span className={'rl-clock ' + (tone ?? '')}>
      <Digits text={clockText(Math.abs(ms))} />
    </span>
  );
}

export default function RelayBoard() {
  useTitle('Command deck');
  const { data, role, name, run, setStartHereHidden } = useStore(),
    now = useNow(),
    today = useToday();
  const active = useMemo(
    () =>
      data.incidents
        .filter(isActive)
        .sort((a, b) => a.severity - b.severity || a.declaredAt.localeCompare(b.declaredAt)),
    [data.incidents],
  );
  const [incId, setIncId] = useState(active[0]?.id ?? ''),
    [site, setSite] = useState(active[0]?.sites[0] ?? 'AVL'),
    [zoom, setZoom] = useState(1),
    [mapMode, setMapMode] = useState<'theatre' | 'directory'>(() =>
      window.matchMedia('(max-width: 600px)').matches ? 'directory' : 'theatre',
    );
  const eventList = useRef<HTMLDivElement>(null);
  const [replay, setReplay] = useState(false),
    [play, setPlay] = useState(false),
    [playhead, setPlayhead] = useState(0),
    [newEvent, setNewEvent] = useState(''),
    [error, setError] = useState(''),
    [guide, setGuide] = useState(false);
  const notices = useMemo(
    () =>
      data.assessments
        .flatMap((a) => {
          const inc = data.incidents.find((i) => i.id === a.incidentId);
          return inc
            ? allObligations(obligations(a, today))
                .filter((o) => o.status === 'open' || o.status === 'overdue')
                .map((o) => ({ o, inc }))
            : [];
        })
        .sort((a, b) => a.o.due.localeCompare(b.o.due)),
    [data.assessments, data.incidents, today],
  );
  const noticeSites = new Set(notices.flatMap((n) => n.inc.sites));
  const impacted = new Set(active.flatMap((i) => i.sites));
  const overdueActions = data.actions.filter((a) => isOverdue(a, today));
  const postmortems = data.incidents.filter(
    (i) =>
      i.status === 'resolved' &&
      SEVERITY_LEVELS[i.severity].postmortem === 'required' &&
      data.postmortems.find((p) => p.incidentId === i.id)?.state !== 'published',
  );
  const pmLate = postmortems.filter((i) => i.resolvedAt && postmortemDue(i.resolvedAt) < today);
  const quarter = summarize(within(data.incidents, 90, now));
  const current =
    active.find((i) => i.id === incId && i.sites.includes(site)) ??
    active.find((i) => i.sites.includes(site));
  const history = data.incidents
    .filter((i) => i.sites.includes(site))
    .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  const currentEvents = useMemo(
    () =>
      current
        ? data.events
            .filter((e) => e.incidentId === current.id)
            .sort(
              (a, b) =>
                a.at.localeCompare(b.at) || a.loggedAt.localeCompare(b.loggedAt) || a.id.localeCompare(b.id),
            )
        : [],
    [current, data.events],
  );
  const evtIndex = Math.min(playhead, Math.max(0, currentEvents.length - 1)),
    event = replay ? currentEvents[evtIndex] : currentEvents.at(-1);
  const rb = current ? progress(current.type, current.id, data.checks) : null,
    update = current ? nextUpdateDue(current, data.events, now) : null;
  const assessment = current ? data.assessments.find((a) => a.incidentId === current.id) : null,
    determination = assessment ? determine(assessment) : null;
  const overdueUpdates = active.filter((i) => nextUpdateDue(i, data.events, now).overdue).length;
  const selectSite = (s: string) => {
    setSite(s);
    setIncId(active.find((i) => i.sites.includes(s))?.id ?? '');
    setReplay(false);
    setPlay(false);
    setPlayhead(0);
    setNewEvent('');
    setError('');
  };
  const selectIncident = (i: Incident) => {
    setIncId(i.id);
    setSite(i.sites[0] ?? 'AVL');
    setReplay(false);
    setPlay(false);
    setPlayhead(0);
    setNewEvent('');
    setError('');
  };
  useEffect(() => {
    if (!play) return;
    if (evtIndex >= currentEvents.length - 1) {
      setPlay(false);
      return;
    }
    const t = window.setTimeout(() => setPlayhead((v) => v + 1), 1150);
    return () => window.clearTimeout(t);
  }, [play, evtIndex, currentEvents.length]);
  useEffect(() => {
    if (!event) return;
    const list = eventList.current;
    if (!replay) {
      if (list) list.scrollTop = 0;
      return;
    }
    const el = list?.querySelector<HTMLElement>('[data-event-id="' + event.id + '"]');
    if (list && el) {
      const a = el.getBoundingClientRect(),
        b = list.getBoundingClientRect();
      if (a.top < b.top) list.scrollTop += a.top - b.top;
      else if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom;
    }
  }, [replay, event]);
  const startReplay = () => {
    if (!currentEvents.length) return;
    setReplay(true);
    setPlayhead(0);
    setPlay(true);
  };
  const seek = (idx: number) => {
    setReplay(true);
    setPlay(false);
    setPlayhead(Math.min(Math.max(idx, 0), currentEvents.length - 1));
  };
  const backLive = () => {
    setReplay(false);
    setPlay(false);
  };
  const onLog = async () => {
    if (!current) return;
    const result = parseQuickAdd(newEvent, new Date());
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const saved = await run(
      (db, actor) => logEvent(db, current.id, { kind: result.kind, text: result.text, at: result.at }, actor),
      'Timeline updated.',
    );
    if (saved) {
      setNewEvent('');
      setError('');
      backLive();
    }
  };
  return (
    <div className="relay-board">
      <header className="rl-heading">
        <div>
          <div className="rl-context">
            <span className="rl-live-dot" /> Cedarline Health <span>/</span> Incident operations
          </div>
          <h1>
            Command deck<span>.</span>
          </h1>
          <p>
            {formatDate(today)} <span>·</span> Live demo workspace
          </p>
        </div>
        <div className="rl-summary">
          <Link to="/incidents?status=open" className="rl-summary-item">
            <span>Active incidents</span>
            <strong>
              {String(active.length).padStart(2, '0')}
              <i className={active.length ? 'rl-alarm-tick' : ''} />
            </strong>
            <small>{active.filter((i) => i.severity === 1).length} critical</small>
          </Link>
          <div className="rl-summary-item">
            <span>Sites involved</span>
            <strong>
              {String(impacted.size).padStart(2, '0')}
              <small className="rl-fraction"> / {Object.keys(SITES).length}</small>
            </strong>
            <small>Active incidents only</small>
          </div>
          <Link to="/incidents?status=open" className="rl-summary-item rl-hot">
            <span>Overdue updates</span>
            <strong>{String(overdueUpdates).padStart(2, '0')}</strong>
            <small>Stakeholder cadence</small>
          </Link>
          {!data.meta.startHereHidden && (
            <button
              className="rl-guide-btn"
              onClick={() => setGuide(true)}
              title="Quick guide"
              aria-label="Quick guide"
            >
              ?
            </button>
          )}
        </div>
      </header>

      <div className="rl-workspace">
        <aside className="rl-incidents" aria-label="Active incident queue">
          <header>
            <div>
              <span className="rl-overline">RESPONSE QUEUE</span>
              <h2>Active incidents</h2>
            </div>
            <span className="rl-count">{active.length}</span>
          </header>
          <div className="rl-inc-list">
            {active.map((i) => {
              const due = nextUpdateDue(i, data.events, now),
                prog = progress(i.type, i.id, data.checks),
                selected = current?.id === i.id;
              return (
                <article
                  key={i.id}
                  className={'rl-inc' + (selected ? ' selected' : '')}
                  data-testid={'active-' + i.id}
                  style={{ '--sev': SEV_COLOR[i.severity] } as React.CSSProperties}
                >
                  <button className="rl-inc-focus" onClick={() => selectIncident(i)} aria-pressed={selected}>
                    <div className="rl-inc-meta">
                      <SevBadge sev={i.severity} size="sm" />
                      <code>{i.id}</code>
                      <span className="rl-inc-status">
                        <i />
                        {STATUS_INFO[i.status].label}
                      </span>
                    </div>
                    <h3>{i.title}</h3>
                    <div className="rl-inc-site">
                      <Icon name="pin" width="13" height="13" />
                      {siteNames(i.sites)}
                    </div>
                    <div className="rl-inc-timing">
                      <div>
                        <span>ELAPSED</span>
                        <Countdown ms={now - Date.parse(i.declaredAt)} />
                      </div>
                      <div>
                        <span>{due.overdue ? 'UPDATE LATE' : 'NEXT UPDATE'}</span>
                        <Countdown ms={(due.dueAt ?? now) - now} tone={due.overdue ? 'late' : 'muted'} />
                      </div>
                    </div>
                    <div className="rl-inc-prog">
                      <span>Runbook</span>
                      <strong>
                        {prog.done + prog.skipped} / {prog.total}
                      </strong>
                      <div className="rl-prog-track">
                        <i style={{ width: prog.pct + '%' }} />
                      </div>
                    </div>
                  </button>
                  <Link className="rl-room-button" to={'/incidents/' + i.id}>
                    Open room <Icon name="arrow" width="15" height="15" />
                  </Link>
                </article>
              );
            })}
            {!active.length && (
              <div className="rl-quiet">
                <Icon name="check" width="25" height="25" />
                <strong>No active incidents</strong>
                <p>Declare an incident if a system breaks or data may be exposed.</p>
                <Link to="/declare">
                  Declare incident <Icon name="arrow" />
                </Link>
              </div>
            )}
          </div>
          <Link to="/incidents" className="rl-queue-all">
            Incident archive <Icon name="external" width="14" height="14" />
          </Link>
        </aside>

        <section className="rl-theatre" aria-label="Operational site theatre">
          <header className="rl-theatre-head">
            <div>
              <div className="rl-map-title">
                <Icon name="map" width="19" height="19" />
                <h2>Site theatre</h2>
              </div>
              <p>9 clinics + remote revenue cycle · schematic</p>
            </div>
            <div className="rl-seg">
              <button aria-pressed={mapMode === 'theatre'} onClick={() => setMapMode('theatre')}>
                <Icon name="map" width="15" height="15" /> Spatial
              </button>
              <button aria-pressed={mapMode === 'directory'} onClick={() => setMapMode('directory')}>
                <Icon name="list" width="15" height="15" /> Directory
              </button>
            </div>
          </header>
          <div className="rl-map-space">
            {mapMode === 'theatre' ? (
              <>
                <div className="rl-theatre-map">
                  <SiteTheatre
                    active={active}
                    selectedSite={site}
                    focusSites={current?.sites ?? [site]}
                    noticeSites={noticeSites}
                    onSelect={selectSite}
                    zoom={zoom}
                  />
                </div>
                <div className="rl-map-zoom">
                  <button
                    aria-label="Zoom out"
                    disabled={zoom <= 1}
                    onClick={() => setZoom((v) => Math.max(1, v - 0.15))}
                  >
                    −
                  </button>
                  <button aria-label="Reset map zoom" onClick={() => setZoom(1)}>
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    aria-label="Zoom in"
                    disabled={zoom >= 1.6}
                    onClick={() => setZoom((v) => Math.min(1.6, v + 0.15))}
                  >
                    +
                  </button>
                </div>
              </>
            ) : (
              <div className="rl-directory">
                {Object.entries(SITES).map(([code, s]) => {
                  const si = active.filter((i) => i.sites.includes(code)),
                    notice = noticeSites.has(code);
                  const color = si[0] ? SEV_COLOR[si[0].severity] : notice ? '#b3a5df' : '#a4bacb';
                  return (
                    <button key={code} aria-pressed={site === code} onClick={() => selectSite(code)}>
                      <span
                        className="rl-directory-symbol"
                        style={{ '--site': color } as React.CSSProperties}
                      >
                        <Icon name="plus" width="19" height="19" />
                      </span>
                      <span>
                        <strong>{s.name}</strong>
                        <small>
                          {code} · {s.state}
                        </small>
                      </span>
                      <span style={{ color }}>
                        {si.length ? si.length + ' active' : notice ? 'Notice due' : 'No active incident'}
                      </span>
                      <Icon name="chevron" width="14" height="14" />
                    </button>
                  );
                })}
              </div>
            )}
            <div className="rl-map-legend">
              <span>
                <i style={{ background: SEV_COLOR[1] }} /> Critical (SEV1)
              </span>
              <span>
                <i style={{ background: SEV_COLOR[2] }} /> Other active
              </span>
              <span>
                <i style={{ background: '#b3a5df' }} /> Notice due
              </span>
              <span>
                <i style={{ background: '#8198aa' }} /> No active incident
              </span>
            </div>
          </div>
          <div className="rl-site-footer">
            <div className="rl-site-selected">
              <span className="rl-sitecode">{site}</span>
              <div>
                <strong>{SITES[site]?.name ?? site}</strong>
                <small>
                  {active.filter((i) => i.sites.includes(site)).length} active · {history.length} incident
                  records
                </small>
              </div>
            </div>
            <Link to={'/incidents?site=' + site}>
              Site history <Icon name="arrow" width="15" height="15" />
            </Link>
          </div>
          {current && rb ? (
            <div className="rl-phases">
              <div>
                <span>Response lifecycle</span>
                <strong>{STATUS_INFO[current.status].label}</strong>
              </div>
              <ol aria-label="Incident lifecycle">
                {STATUS_ORDER.map((s, k) => (
                  <li
                    key={s}
                    className={
                      k === stageProgress(current) ? 'now' : k < stageProgress(current) ? 'past' : ''
                    }
                  >
                    <i>{k < stageProgress(current) ? <Icon name="check" width="11" height="11" /> : ''}</i>
                    <span>{STATUS_INFO[s].label}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div className="rl-quiet-footer">
              <Icon name="check" /> No active incident at this site. Select an active site to run its room.
            </div>
          )}
        </section>

        <aside className="rl-watch" aria-label="Incident briefing and event record">
          <header className="rl-watch-head">
            <div>
              <span className="rl-overline">{current ? 'INCIDENT ROOM' : 'SELECTED SITE'}</span>
              <h2>{current ? 'Room watch' : (SITES[site]?.name ?? site)}</h2>
            </div>
            {current && (
              <Link
                to={'/incidents/' + current.id}
                title="Open incident room"
                aria-label="Open incident room"
              >
                <Icon name="external" width="19" height="19" />
              </Link>
            )}
          </header>
          {current && rb ? (
            <>
              <div className="rl-brief">
                <div className="rl-brief-title">
                  <SevBadge sev={current.severity} size="sm" />
                  <span>{TYPES[current.type].label}</span>
                </div>
                <p>{current.summary}</p>
                <div className="rl-command-person">
                  <div className="rl-avatar">
                    {name(current.ic)
                      .split(' ')
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')}
                  </div>
                  <span>
                    <small>Incident commander</small>
                    <strong>{name(current.ic)}</strong>
                  </span>
                </div>
                <Link to={'/incidents/' + current.id + '?tab=runbook'} className="rl-runbook-focus">
                  <div>
                    <span>Runbook progress</span>
                    <strong>
                      {rb.done + rb.skipped}/{rb.total}
                    </strong>
                    <Icon name="chevron" width="15" height="15" />
                  </div>
                  <div className="rl-runbook-phases">
                    {phaseKeys.map((p) => (
                      <span
                        key={p}
                        title={
                          PHASES[p] + ': ' + rb.byPhase[p].closed + ' of ' + rb.byPhase[p].total + ' closed'
                        }
                      >
                        <i
                          style={{
                            width:
                              (rb.byPhase[p].total ? (rb.byPhase[p].closed / rb.byPhase[p].total) * 100 : 0) +
                              '%',
                          }}
                        />
                        <small>{p === 'notify' ? 'Notify' : PHASES[p]}</small>
                      </span>
                    ))}
                  </div>
                </Link>
                {determination && (
                  <Link className="rl-assessment" to={'/incidents/' + current.id + '?tab=breach'}>
                    <Icon name="shield" width="14" height="14" />
                    <span>HIPAA assessment</span>
                    <strong>{determination.kind.replaceAll('-', ' ')}</strong>
                    <Icon name="chevron" width="13" height="13" />
                  </Link>
                )}
                {update?.dueAt && (
                  <Link className="rl-update-link" to={'/incidents/' + current.id + '?tab=updates'}>
                    <Icon name="clock" width="14" height="14" />
                    {update.overdue ? 'Update overdue' : 'Post stakeholder update'}{' '}
                    <Icon name="arrow" width="14" height="14" />
                  </Link>
                )}
              </div>
              <div className="rl-event-head">
                <h3>Event record</h3>
                <div className="rl-live-toggle">
                  <button aria-pressed={!replay} onClick={backLive}>
                    <i className="rl-live-dot" /> Live
                  </button>
                  <button
                    aria-pressed={replay}
                    onClick={() => {
                      setReplay(true);
                      setPlay(false);
                      setPlayhead(Math.max(0, currentEvents.length - 1));
                    }}
                  >
                    Replay
                  </button>
                </div>
              </div>
              <div className="rl-event-list" ref={eventList}>
                {currentEvents.length ? (
                  [...currentEvents].reverse().map((e) => {
                    const idx = currentEvents.indexOf(e),
                      chosen = event?.id === e.id;
                    return (
                      <button
                        className={
                          'rl-event' +
                          (chosen ? ' chosen' : '') +
                          (replay && idx > evtIndex ? ' pending' : '')
                        }
                        key={e.id}
                        data-event-id={e.id}
                        aria-pressed={chosen}
                        onClick={() => seek(idx)}
                      >
                        <span className="rl-event-time">
                          {formatTime(e.at)}
                          <i style={{ background: eventColor[e.kind] }} />
                        </span>
                        <span>
                          <span className="rl-event-kind" style={{ color: eventColor[e.kind] }}>
                            {EVENT_INFO[e.kind].label}{' '}
                            <span>· {e.role ? ROLE_INFO[e.role].short : 'System'}</span>
                          </span>
                          <strong>{e.text}</strong>
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p className="rl-muted">No event records yet.</p>
                )}
              </div>
              <div className="rl-replay">
                <div className="rl-replay-top">
                  <button
                    className="rl-play-btn"
                    aria-label={play ? 'Pause event replay' : 'Play event replay'}
                    disabled={!currentEvents.length}
                    onClick={() => {
                      if (play) setPlay(false);
                      else if (!replay || evtIndex >= currentEvents.length - 1) startReplay();
                      else setPlay(true);
                    }}
                  >
                    <Icon name={play ? 'pause' : 'play'} width="16" height="16" />
                  </button>
                  <div>
                    <strong>
                      {replay
                        ? 'Replay event ' + (evtIndex + 1) + ' / ' + currentEvents.length
                        : 'Latest recorded event'}
                    </strong>
                    <small>{event ? formatStamp(event.at) : 'No event'}</small>
                  </div>
                  <button
                    title="Previous event"
                    aria-label="Previous event"
                    disabled={currentEvents.length < 2 || (replay && evtIndex === 0)}
                    onClick={() => seek((replay ? evtIndex : currentEvents.length - 1) - 1)}
                  >
                    <Icon name="back" width="16" height="16" />
                  </button>
                  <button
                    title="Next event"
                    aria-label="Next event"
                    disabled={!replay || evtIndex >= currentEvents.length - 1}
                    onClick={() => seek(evtIndex + 1)}
                  >
                    <Icon name="chevron" width="16" height="16" />
                  </button>
                </div>
                <input
                  aria-label="Replay recorded events"
                  type="range"
                  min={0}
                  max={Math.max(0, currentEvents.length - 1)}
                  value={replay ? evtIndex : Math.max(0, currentEvents.length - 1)}
                  onChange={(e) => seek(Number(e.target.value))}
                  disabled={currentEvents.length < 2}
                  style={
                    {
                      '--event-progress':
                        (currentEvents.length <= 1
                          ? 100
                          : replay
                            ? (evtIndex / (currentEvents.length - 1)) * 100
                            : 100) + '%',
                    } as React.CSSProperties
                  }
                />
                <div className="rl-event-markers">
                  {currentEvents.map((e, idx) => (
                    <i
                      key={e.id}
                      style={{
                        background: eventColor[e.kind],
                        opacity: !replay || idx <= evtIndex ? 1 : 0.35,
                      }}
                    />
                  ))}
                </div>
              </div>
              {can(role, 'add-timeline') && (
                <form
                  className="rl-quicklog"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void onLog();
                  }}
                >
                  <div>
                    <input
                      aria-label="Quick log event"
                      placeholder="Log event or d: decision…"
                      value={newEvent}
                      onChange={(e) => {
                        setNewEvent(e.target.value);
                        setError('');
                      }}
                      maxLength={520}
                    />
                    <button type="submit" aria-label="Add timeline event" disabled={!newEvent.trim()}>
                      <Icon name="plus" width="19" height="19" />
                    </button>
                  </div>
                  {error && <span role="alert">{error}</span>}
                </form>
              )}
            </>
          ) : (
            <div className="rl-site-detail">
              <div className="rl-quiet-status">
                <Icon name="check" width="21" height="21" />
                <span>No active incidents</span>
              </div>
              <p>{history.length} incident records at this site.</p>
              <h3>Recent incident history</h3>
              {history.slice(0, 4).map((i) => (
                <Link key={i.id} to={'/incidents/' + i.id}>
                  <SevBadge sev={i.severity} size="sm" />
                  <div>
                    <strong>{i.title}</strong>
                    <small>
                      {STATUS_INFO[i.status].label} · {formatStamp(i.detectedAt)}
                    </small>
                  </div>
                  <Icon name="chevron" width="15" height="15" />
                </Link>
              ))}
              {!history.length && <p>No recorded incidents for this site.</p>}
              <Link to={'/incidents?site=' + site}>
                View complete history <Icon name="arrow" width="15" height="15" />
              </Link>
            </div>
          )}
        </aside>
      </div>
      <section className="rl-bottom" aria-label="Breach and follow-up attention">
        <div className="rl-bottom-head">
          <span className="rl-overline">AFTERCARE</span>
          <h2>Watchlist</h2>
          <span>Deadlines and follow-up</span>
        </div>
        <Link className="rl-bottom-stat" to="/breach">
          <span>
            <Icon name="shield" width="15" height="15" /> Breach notices
          </span>
          <strong>
            {notices.length}
            <Icon name="arrow" width="17" height="17" />
          </strong>
          <small>
            {notices.filter((n) => n.o.status === 'overdue').length} overdue · assessment register
          </small>
        </Link>
        {notices.slice(0, 2).map(({ o, inc }) => {
          const left = daysLeft(o.due, today);
          return (
            <Link
              key={inc.id + o.key}
              className="rl-bottom-notice"
              to={'/incidents/' + inc.id + '?tab=breach'}
            >
              <span className={left < 0 ? 'danger' : 'notice'}>
                <strong>{Math.abs(left)}</strong> {left < 0 ? 'd late' : 'd left'}
              </span>
              <strong>{o.label}</strong>
              <small>
                {inc.id} · {formatDate(o.due)}
              </small>
            </Link>
          );
        })}
        <Link className="rl-bottom-stat" to="/actions?view=overdue">
          <span>
            <Icon name="list" width="15" height="15" /> Action items
          </span>
          <strong>
            {overdueActions.length}
            <Icon name="arrow" width="17" height="17" />
          </strong>
          <small>Overdue · {pmLate.length} late postmortems</small>
        </Link>
        <Link className="rl-bottom-stat rl-metric" to="/metrics">
          <span>
            <Icon name="activity" width="15" height="15" /> MTTR · 90 days
          </span>
          <strong>
            {quarter.mttrMin === null ? 'Not available' : formatDuration(quarter.mttrMin)}
            <Icon name="arrow" width="17" height="17" />
          </strong>
          <small>{quarter.count} incidents in period</small>
        </Link>
      </section>
      <Modal open={guide} title="Quick guide" onClose={() => setGuide(false)}>
        <p>
          Select an active incident to focus its clinics. Select any site to see its incident register. The
          site theatre is schematic, not a geographic or network topology map.
        </p>
        <p>
          Use the event replay to review the recorded sequence, or open the room to work the runbook, post an
          update, assess a breach or draft a postmortem. Quick log accepts the same prefixes as the timeline.
        </p>
        <p>Demo data stays in this browser. Breach assessments are decision support only.</p>
        <button
          className="btn btn-primary"
          onClick={() => {
            setGuide(false);
            void setStartHereHidden(true);
          }}
        >
          Hide this guide
        </button>
      </Modal>
    </div>
  );
}
