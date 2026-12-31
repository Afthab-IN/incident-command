import { Link } from 'react-router-dom';
import { isOverdue } from '../domain/actions';
import { allObligations, daysLeft, determine, obligations } from '../domain/breach';
import { ROLE_INFO, siteNames, STATUS_INFO, TYPES } from '../domain/catalog';
import { isActive } from '../domain/lifecycle';
import { summarize, within } from '../domain/metrics';
import { postmortemDue } from '../domain/postmortem';
import { progress } from '../domain/runbooks';
import { nextUpdateDue, SEVERITY_LEVELS } from '../domain/severity';
import { formatDate, formatDuration } from '../domain/time';
import type { Incident } from '../domain/types';
import { useNow, useTitle, useToday } from '../app/hooks';
import { useStore } from '../app/store';
import { BigClock, Btn, Digits, Empty, SevBadge, Stat } from '../ui/kit';

function StartHere() {
  const { data, setStartHereHidden } = useStore();
  const live = data.incidents.find((i) => i.type === 'ransomware' && isActive(i));
  const breach = data.incidents.find((i) => i.type === 'phishing' && i.status === 'resolved');
  if (data.meta.startHereHidden) return null;
  return (
    <details className="redesign-guide"><summary>Quick guide</summary><section className="starthere" aria-labelledby="sh-title">
      <h2 id="sh-title">Start here</h2>
      <p className="starthere-lead">
        This is the incident room for Cedarline Health's three-person IT team. When something breaks or leaks,
        they declare an incident here, run it with clear roles, work out whether HIPAA requires notifying
        anyone, and learn from it afterwards.
      </p>
      <ol className="starthere-steps">
        <li>
          <strong>Declare.</strong> A severity matrix turns five plain questions into SEV1 to SEV4, which sets
          response targets and who gets paged.
        </li>
        <li>
          <strong>Run the room.</strong> Big clocks, roles, a fast timeline, runbooks and update templates.{' '}
          {live ? <Link to={`/incidents/${live.id}`}>Open the live ransomware incident.</Link> : null}
        </li>
        <li>
          <strong>Breach clock.</strong> The four-factor HIPAA assessment and the 60-day notice deadlines,
          counting down.{' '}
          {breach ? <Link to={`/incidents/${breach.id}?tab=breach`}>See a confirmed breach.</Link> : null}
        </li>
        <li>
          <strong>Learn.</strong> Blameless postmortems filled from the timeline, action items tracked to
          closure, and response times across the year.
        </li>
      </ol>
      <p className="starthere-tip">
        Try it with two tabs open side by side: switch one to Scribe, add a timeline entry, and watch the
        other update.
      </p>
      <Btn kind="quiet" size="sm" onClick={() => void setStartHereHidden(true)}>
        Hide this panel
      </Btn>
    </section></details>
  );
}

function ActiveCard({ i }: { i: Incident }) {
  const { data, name } = useStore();
  const now = useNow();
  const upd = nextUpdateDue(i, data.events, now);
  const rb = progress(i.type, i.id, data.checks);
  const a = data.assessments.find((x) => x.incidentId === i.id);
  const d = a ? determine(a) : null;
  return (
    <article className={`activecard activecard-sev${i.severity}`} data-testid={`active-${i.id}`}>
      <Link to={`/incidents/${i.id}`} className="activecard-link" aria-label={`Open ${i.id}: ${i.title}`} />
      <div className="activecard-sev">
        <SevBadge sev={i.severity} size="xl" />
        <span className="activecard-status">{STATUS_INFO[i.status].label}</span>
      </div>
      <div className="activecard-main">
        <p className="activecard-meta">
          {i.id} | {TYPES[i.type].label} | {siteNames(i.sites)}
        </p>
        <h3>{i.title}</h3>
        <p className="activecard-roles">
          {ROLE_INFO.ic.short} {name(i.ic)} | {ROLE_INFO.comms.short} {name(i.comms)} | {ROLE_INFO.ops.short}{' '}
          {name(i.ops)}
        </p>
        <p className="activecard-facts">
          Runbook {rb.done + rb.skipped}/{rb.total}
          {d
            ? ` | HIPAA: ${d.kind === 'presumed-breach' ? 'presumed breach' : d.kind === 'secured' ? 'secured, not reportable' : d.kind.replace('-', ' ')}`
            : ''}
        </p>
      </div>
      <div className="activecard-clocks">
        <BigClock label="Elapsed" ms={now - Date.parse(i.declaredAt)} />
        {upd.dueAt !== null ? (
          <BigClock
            label={upd.overdue ? 'Update overdue' : 'Next update'}
            ms={upd.dueAt - now}
            tone={upd.overdue ? 'alert' : 'muted'}
          />
        ) : null}
      </div>
    </article>
  );
}

export default function Board() {
  useTitle('Board');
  const { data, name } = useStore();
  const now = useNow();
  const today = useToday();
  const active = data.incidents.filter(isActive).sort((a, b) => a.severity - b.severity);

  const clocks = data.assessments
    .flatMap((a) => {
      const inc = data.incidents.find((i) => i.id === a.incidentId);
      if (!inc) return [];
      return allObligations(obligations(a, today))
        .filter((o) => o.status === 'open' || o.status === 'overdue')
        .map((o) => ({ o, inc }));
    })
    .sort((x, y) => x.o.due.localeCompare(y.o.due));

  const pmDue = data.incidents.filter(
    (i) =>
      i.status === 'resolved' &&
      SEVERITY_LEVELS[i.severity].postmortem === 'required' &&
      data.postmortems.find((p) => p.incidentId === i.id)?.state !== 'published',
  );
  const overdueActions = data.actions.filter((a) => isOverdue(a, today));
  const quarter = summarize(within(data.incidents, 90, now));

  return (
    <div className="page board command-page">
      <h1 className="board-title">
        {active.length
          ? `${active.length} active ${active.length === 1 ? 'incident' : 'incidents'}`
          : 'No active incidents'}
        <span className="board-title-sub">
          {clocks.length} breach {clocks.length === 1 ? 'notice' : 'notices'} due | {overdueActions.length}{' '}
          overdue {overdueActions.length === 1 ? 'action' : 'actions'}
        </span>
      </h1>
      <StartHere />
      <section aria-labelledby="active-h" className="board-active command-active">
        <div className="sectionhead">
          <h2 id="active-h">Active incidents</h2>
        </div>
        {active.length ? (
          <div className="activelist">
            {active.map((i) => (
              <ActiveCard key={i.id} i={i} />
            ))}
          </div>
        ) : (
          <Empty title="All quiet">
            <p>
              No incident is open. If something is wrong, declare it early; you can always lower the severity
              later.
            </p>
          </Empty>
        )}
      </section>

      <div className="board-grid">
        <section aria-labelledby="clock-h" className="board-clocks">
          <h2 id="clock-h">HIPAA breach clocks running</h2>
          {clocks.length ? (
            <ul className="clocklist">
              {clocks.map(({ o, inc }) => {
                const left = daysLeft(o.due, today);
                return (
                  <li key={`${inc.id}-${o.key}`} className={o.status === 'overdue' ? 'is-overdue' : ''}>
                    <Link to={`/incidents/${inc.id}?tab=breach`}>
                      <span className="clocklist-days">
                        <Digits text={String(Math.abs(left))} />
                        <span>{left < 0 ? 'days late' : left === 1 ? 'day left' : 'days left'}</span>
                      </span>
                      <span className="clocklist-what">
                        <strong>{o.label}</strong>
                        <span>
                          {inc.id} {inc.title}
                        </span>
                        <span className="muted">
                          Due {formatDate(o.due)} | {o.cite}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty title="No notices owed">
              <p>No open breach has a notice still to send.</p>
            </Empty>
          )}
        </section>

        <section aria-labelledby="attn-h" className="board-attn">
          <h2 id="attn-h">Needs attention</h2>
          <ul className="attn">
            {pmDue.map((i) => {
              const due = postmortemDue(i.resolvedAt!);
              return (
                <li key={i.id} className={due < today ? 'is-overdue' : ''}>
                  <Link to={`/incidents/${i.id}?tab=postmortem`}>
                    Postmortem for {i.id} {due < today ? 'overdue since' : 'due'} {formatDate(due)}
                  </Link>
                  <span className="muted">
                    {i.title}. Owner: {name(i.ic)}
                  </span>
                </li>
              );
            })}
            <li className={overdueActions.length ? 'is-overdue' : ''}>
              <Link to="/actions?view=overdue">
                {overdueActions.length} overdue action {overdueActions.length === 1 ? 'item' : 'items'}
              </Link>
              <span className="muted">
                {data.actions.filter((a) => a.status === 'open' || a.status === 'in-progress').length} open in
                total
              </span>
            </li>
          </ul>
          <h2 className="board-sub">Last 90 days</h2>
          <div className="statrow">
            <Stat label="Incidents" value={quarter.count} />
            <Stat
              label="MTTA"
              value={quarter.mttaMin === null ? 'n/a' : formatDuration(quarter.mttaMin)}
              sub="detect to declare"
              testId="board-mtta"
            />
            <Stat
              label="MTTR"
              value={quarter.mttrMin === null ? 'n/a' : formatDuration(quarter.mttrMin)}
              sub="detect to resolve"
            />
          </div>
          <Link to="/metrics" className="textlink">
            All metrics
          </Link>
        </section>
      </div>
    </div>
  );
}
