import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { determine } from '../domain/breach';
import { ROLE_INFO, siteNames, STATUS_INFO, STATUS_ORDER, TYPES } from '../domain/catalog';
import { allowedNext, can, isActive, whoCan } from '../domain/lifecycle';
import { progress } from '../domain/runbooks';
import {
  ackResult,
  classify,
  nextUpdateDue,
  resolveResult,
  SEVERITY_LEVELS,
  sevLabel,
} from '../domain/severity';
import { formatDuration, formatStamp } from '../domain/time';
import type { Incident, Role, Severity, Status } from '../domain/types';
import { ROLES } from '../domain/types';
import { PEOPLE, RESPONDERS } from '../data/people';
import { assignRole, changeStatus, editIncident, setSeverity } from '../data/repo';
import { useIncident, useNow, useTitle } from '../app/hooks';
import { useStore } from '../app/store';
import { BigClock, Btn, Empty, Field, Modal, SevBadge } from '../ui/kit';
import { Timeline } from './room/Timeline';

const Runbook = lazy(() => import('./room/Runbook'));
const Updates = lazy(() => import('./room/Updates'));
const BreachPanel = lazy(() => import('./room/BreachPanel'));
const PostmortemPanel = lazy(() => import('./room/PostmortemPanel'));

const TABS = [
  { id: 'timeline', label: 'Timeline' },
  { id: 'runbook', label: 'Runbook' },
  { id: 'updates', label: 'Updates' },
  { id: 'breach', label: 'HIPAA breach' },
  { id: 'postmortem', label: 'Postmortem' },
] as const;
type TabId = (typeof TABS)[number]['id'];

function StatusControl({ i }: { i: Incident }) {
  const { role, run } = useStore();
  const next = allowedNext(i.status);
  const allowed = can(role, 'change-status');
  const current = STATUS_ORDER.indexOf(i.status);
  return (
    <div className="statusbar">
      <ol className="stepper" aria-label="Incident status">
        {STATUS_ORDER.map((s, k) => (
          <li
            key={s}
            className={k < current ? 'past' : k === current ? 'now' : ''}
            aria-current={k === current ? 'step' : undefined}
          >
            {STATUS_INFO[s].label}
          </li>
        ))}
      </ol>
      {next.length ? (
        <div className="statusbar-actions">
          {next.map((s: Status) => (
            <Btn
              key={s}
              size="sm"
              kind={STATUS_ORDER.indexOf(s) > current ? 'ghost' : 'quiet'}
              disabled={!allowed}
              title={allowed ? STATUS_INFO[s].help : `Only the ${whoCan('change-status')} can change status`}
              onClick={() =>
                void run(
                  (db, a) => changeStatus(db, i.id, s, a),
                  `${i.id} is now ${STATUS_INFO[s].label.toLowerCase()}.`,
                )
              }
            >
              {STATUS_ORDER.indexOf(s) > current
                ? `Mark ${STATUS_INFO[s].label.toLowerCase()}`
                : s === 'investigating' && i.status === 'resolved'
                  ? 'Reopen'
                  : 'Back to investigating'}
            </Btn>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SeverityDialog({ i, open, onClose }: { i: Incident; open: boolean; onClose: () => void }) {
  const { run } = useStore();
  const [level, setLevel] = useState<Severity>(i.severity);
  const [reason, setReason] = useState('');
  const matrix = classify(i.matrix).level;
  return (
    <Modal open={open} title={`Change severity of ${i.id}`} onClose={onClose}>
      <p>
        Currently {sevLabel(i.severity)}. The matrix at declaration said {sevLabel(matrix)}.
      </p>
      <fieldset className="choice">
        <legend>New severity</legend>
        <div className="choice-opts">
          {([1, 2, 3, 4] as Severity[]).map((s) => (
            <label key={s} className={level === s ? 'on' : ''}>
              <input type="radio" name="newsev" checked={level === s} onChange={() => setLevel(s)} />
              {sevLabel(s)} {SEVERITY_LEVELS[s].name}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Reason (goes on the timeline)" htmlFor="sev-reason">
        <textarea id="sev-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="row-actions">
        <Btn
          kind="primary"
          disabled={level === i.severity}
          onClick={async () => {
            const r = await run(
              (db, a) => setSeverity(db, i.id, level, reason, a),
              `Severity is now ${sevLabel(level)}.`,
            );
            if (r) {
              setReason('');
              onClose();
            }
          }}
        >
          Set {sevLabel(level)}
        </Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  );
}

function Sidebar({ i }: { i: Incident }) {
  const { role, run, name } = useStore();
  const [summary, setSummary] = useState(i.summary);
  const [workaround, setWorkaround] = useState(i.workaround);
  useEffect(() => setSummary(i.summary), [i.summary]);
  useEffect(() => setWorkaround(i.workaround), [i.workaround]);
  const ack = ackResult(i);
  const res = resolveResult(i);
  const canAssign = can(role, 'assign-roles');
  const save = (patch: Partial<Pick<Incident, 'summary' | 'workaround'>>) =>
    void run((db, a) => editIncident(db, i.id, patch, a));
  return (
    <aside className="room-side" aria-label="Incident details">
      <section>
        <h2>Roles</h2>
        <ul className="roles">
          {ROLES.map((r: Role) => (
            <li key={r} className={role === r ? 'is-me' : ''}>
              <span className="roles-role">{ROLE_INFO[r].label}</span>
              {canAssign ? (
                <select
                  aria-label={`${ROLE_INFO[r].label} for ${i.id}`}
                  value={i[r]}
                  onChange={(e) =>
                    void run(
                      (db, a) => assignRole(db, i.id, r, e.target.value, a),
                      `${ROLE_INFO[r].label} reassigned.`,
                    )
                  }
                >
                  {RESPONDERS.map((id) => (
                    <option key={id} value={id}>
                      {PEOPLE.find((p) => p.id === id)!.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="roles-name">{name(i[r])}</span>
              )}
              {role === r ? <span className="roles-you">You</span> : null}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Key times</h2>
        <dl className="keytimes">
          <dt>Detected</dt>
          <dd>{formatStamp(i.detectedAt)}</dd>
          <dt>Declared</dt>
          <dd>
            {formatStamp(i.declaredAt)}{' '}
            <span className={ack.met ? 'met' : 'missed'}>
              {formatDuration(ack.minutes ?? 0)} {ack.met ? 'within' : 'over'} {formatDuration(ack.target)}{' '}
              target
            </span>
          </dd>
          <dt>Mitigated</dt>
          <dd>{i.mitigatedAt ? formatStamp(i.mitigatedAt) : 'Not yet'}</dd>
          <dt>Resolved</dt>
          <dd>
            {i.resolvedAt ? formatStamp(i.resolvedAt) : 'Not yet'}{' '}
            {res.minutes !== null ? (
              <span className={res.met ? 'met' : 'missed'}>
                {formatDuration(res.minutes)} vs {formatDuration(res.target)}
              </span>
            ) : null}
          </dd>
          {i.closedAt ? (
            <>
              <dt>Closed</dt>
              <dd>{formatStamp(i.closedAt)}</dd>
            </>
          ) : null}
        </dl>
      </section>
      <section>
        <h2>Severity basis</h2>
        <ul className="reasons">
          {classify(i.matrix).reasons.map((r) => (
            <li key={r.text}>
              <span className="muted">{sevLabel(r.level)}</span> {r.text}
            </li>
          ))}
        </ul>
        {i.severityOverride ? <p className="override">Commander override: {i.severityOverride}</p> : null}
      </section>
      <section>
        <h2>Situation</h2>
        <Field label="What is happening" htmlFor="side-summary">
          <textarea
            id="side-summary"
            rows={5}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            onBlur={() => summary !== i.summary && save({ summary })}
          />
        </Field>
        <Field label="Workaround" htmlFor="side-work">
          <textarea
            id="side-work"
            rows={4}
            value={workaround}
            onChange={(e) => setWorkaround(e.target.value)}
            onBlur={() => workaround !== i.workaround && save({ workaround })}
          />
        </Field>
      </section>
    </aside>
  );
}

export default function Room() {
  const { id } = useParams();
  const i = useIncident(id);
  const { data, role, name, setViewing } = useStore();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'timeline') as TabId;
  const [sevOpen, setSevOpen] = useState(false);
  const now = useNow();
  useTitle(i ? `${i.id} ${i.title}` : 'Incident not found');
  useEffect(() => {
    setViewing(i?.id ?? null);
    return () => setViewing(null);
  }, [i?.id, setViewing]);

  if (!i) {
    return (
      <div className="page">
        <h1>Incident not found</h1>
        <Empty title={`No incident ${id ?? ''}`}>
          <p>
            It may have been removed by a demo reset. <Link to="/incidents">See all incidents</Link>.
          </p>
        </Empty>
      </div>
    );
  }

  const upd = nextUpdateDue(i, data.events, now);
  const rb = progress(i.type, i.id, data.checks);
  const a = data.assessments.find((x) => x.incidentId === i.id);
  const det = a ? determine(a) : null;
  const pm = data.postmortems.find((p) => p.incidentId === i.id);
  const live = isActive(i);
  const counts: Record<TabId, string> = {
    timeline: String(data.events.filter((e) => e.incidentId === i.id).length),
    runbook: `${rb.done + rb.skipped}/${rb.total}`,
    updates: String(data.events.filter((e) => e.incidentId === i.id && e.kind === 'update').length),
    breach: det
      ? det.kind === 'presumed-breach'
        ? 'Presumed'
        : det.reportable === true
          ? 'Notify'
          : det.reportable === false
            ? 'No notice'
            : 'Open'
      : 'None',
    postmortem: pm
      ? pm.state === 'published'
        ? 'Published'
        : 'Draft'
      : SEVERITY_LEVELS[i.severity].postmortem === 'required'
        ? 'Required'
        : 'Optional',
  };

  return (
    <div className={`page room room-sev${i.severity} ${live ? 'is-live' : ''}`}>
      <header className="roomhead">
        <div className="roomhead-main">
          <div className="roomhead-meta">
            <Link to="/incidents" className="room-back">
              Incidents
            </Link>
            <span aria-hidden="true">/</span>
            <span>{i.id}</span>
            <span className="roomhead-type">
              {TYPES[i.type].label} · {siteNames(i.sites)}
            </span>
          </div>
          <div className="roomhead-title">
            <div className="roomhead-sev">
              <SevBadge sev={i.severity} size="lg" />
              <Btn
                size="sm"
                kind="quiet"
                disabled={!can(role, 'set-severity')}
                title={
                  can(role, 'set-severity') ? '' : `Only the ${whoCan('set-severity')} can change severity`
                }
                onClick={() => setSevOpen(true)}
              >
                Change severity
              </Btn>
            </div>
            <h1>{i.title}</h1>
          </div>
        </div>
        <div className="roomhead-clocks">
          {live ? (
            <BigClock
              label="Elapsed since declared"
              ms={now - Date.parse(i.declaredAt)}
              testId="room-elapsed"
            />
          ) : (
            <BigClock
              label="Detection to resolution"
              ms={Date.parse(i.resolvedAt ?? i.declaredAt) - Date.parse(i.detectedAt)}
              tone="muted"
            />
          )}
          {upd.dueAt !== null ? (
            <BigClock
              label={upd.overdue ? 'Update overdue by' : 'Next update due in'}
              ms={Math.abs(upd.dueAt - now)}
              tone={upd.overdue ? 'alert' : 'plain'}
              sub={`Every ${formatDuration(upd.everyMin)} at ${sevLabel(i.severity)}`}
              testId="room-next-update"
            />
          ) : null}
        </div>
        <StatusControl i={i} />
      </header>
      <p className="actingas" data-testid="acting-as">
        You are acting as <strong>{ROLE_INFO[role].label}</strong> ({name(i[role])}). {ROLE_INFO[role].duty}
      </p>

      <div className="room-grid">
        <div className="room-main">
          <div className="tabs" role="tablist" aria-label="Incident room">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                tabIndex={tab === t.id ? 0 : -1}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                  e.preventDefault();
                  const index = TABS.findIndex((item) => item.id === t.id);
                  const next =
                    e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? TABS.length - 1
                        : (index + (e.key === 'ArrowLeft' ? -1 : 1) + TABS.length) % TABS.length;
                  const nextTab = TABS[next]!;
                  setParams(nextTab.id === 'timeline' ? {} : { tab: nextTab.id }, { replace: true });
                  document.getElementById(`tab-${nextTab.id}`)?.focus();
                }}
                aria-controls={`panel-${t.id}`}
                className={tab === t.id ? 'on' : ''}
                onClick={() => setParams(t.id === 'timeline' ? {} : { tab: t.id }, { replace: true })}
              >
                {t.label} <span className="tabs-count">{counts[t.id]}</span>
              </button>
            ))}
          </div>
          {TABS.map((t) => (
            <div
              key={t.id}
              role="tabpanel"
              id={`panel-${t.id}`}
              aria-labelledby={`tab-${t.id}`}
              className="tabpanel"
              hidden={tab !== t.id}
            >
              {tab === t.id ? (
                <Suspense fallback={<div className="page-loading" aria-busy="true" />}>
                  {t.id === 'timeline' ? <Timeline i={i} /> : null}
                  {t.id === 'runbook' ? <Runbook i={i} /> : null}
                  {t.id === 'updates' ? <Updates i={i} /> : null}
                  {t.id === 'breach' ? <BreachPanel i={i} /> : null}
                  {t.id === 'postmortem' ? <PostmortemPanel i={i} /> : null}
                </Suspense>
              ) : null}
            </div>
          ))}
        </div>
        <Sidebar i={i} />
      </div>
      <SeverityDialog i={i} open={sevOpen} onClose={() => setSevOpen(false)} />
    </div>
  );
}
