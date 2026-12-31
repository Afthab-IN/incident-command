import { useEffect, useState } from 'react';
import { isOverdue } from '../../domain/actions';
import { ACTION_CATEGORIES, FACTOR_CATEGORIES } from '../../domain/catalog';
import { can, whoCan } from '../../domain/lifecycle';
import {
  blamelessLint,
  keyTimeline,
  postmortemDue,
  publishBlockers,
  rootCause,
  toMarkdown,
} from '../../domain/postmortem';
import { SEVERITY_LEVELS } from '../../domain/severity';
import { addDays, formatDate, formatStamp, localDate } from '../../domain/time';
import type {
  ActionCategory,
  ContributingFactor,
  FactorCategory,
  Incident,
  Postmortem,
  Priority,
} from '../../domain/types';
import { PEOPLE } from '../../data/people';
import {
  addAction,
  patchPostmortem,
  publishPostmortem,
  refillPostmortem,
  setActionStatus,
  startPostmortem,
} from '../../data/repo';
import { download, useToday } from '../../app/hooks';
import { useStore } from '../../app/store';
import { Btn, Empty, Field, SavedText } from '../../ui/kit';

function Factors({
  pm,
  locked,
  save,
}: {
  pm: Postmortem;
  locked: boolean;
  save: (f: ContributingFactor[]) => void;
}) {
  const [rows, setRows] = useState(pm.factors);
  useEffect(() => setRows(pm.factors), [pm.factors]);
  return (
    <fieldset className="factorlist" disabled={locked}>
      <legend>Contributing factors</legend>
      <p className="field-hint">
        Conditions that made the incident possible or worse. Systems and processes, not people.
      </p>
      {rows.map((f, k) => (
        <div key={k} className="factorrow">
          <select
            aria-label={`Category of factor ${k + 1}`}
            value={f.category}
            onChange={(e) => {
              const next = rows.map((x, j) =>
                j === k ? { ...x, category: e.target.value as FactorCategory } : x,
              );
              setRows(next);
              save(next);
            }}
          >
            {(Object.keys(FACTOR_CATEGORIES) as FactorCategory[]).map((c) => (
              <option key={c} value={c}>
                {FACTOR_CATEGORIES[c]}
              </option>
            ))}
          </select>
          <input
            aria-label={`Contributing factor ${k + 1}`}
            value={f.text}
            onChange={(e) => setRows(rows.map((x, j) => (j === k ? { ...x, text: e.target.value } : x)))}
            onBlur={() => save(rows)}
          />
          <Btn
            size="sm"
            kind="quiet"
            onClick={() => {
              const next = rows.filter((_, j) => j !== k);
              setRows(next);
              save(next);
            }}
          >
            Remove
          </Btn>
        </div>
      ))}
      <Btn size="sm" onClick={() => setRows([...rows, { category: 'process', text: '' }])}>
        Add factor
      </Btn>
    </fieldset>
  );
}

function ActionForm({ i }: { i: Incident }) {
  const { run } = useStore();
  const today = useToday();
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('P02');
  const [due, setDue] = useState(addDays(today, 14));
  const [priority, setPriority] = useState<Priority>('P2');
  const [category, setCategory] = useState<ActionCategory>('prevent');
  return (
    <form
      className="actionform"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(
          (db, a) => addAction(db, i.id, { title, owner, due, priority, category }, a),
          (x) => `${x.id} added and assigned.`,
        );
        if (r) setTitle('');
      }}
    >
      <Field label="New action item" htmlFor="ai-title">
        <input
          id="ai-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Alert on new mailbox forwarding rules"
        />
      </Field>
      <Field label="Owner" htmlFor="ai-owner">
        <select id="ai-owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
          {PEOPLE.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Due" htmlFor="ai-due">
        <input id="ai-due" type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} />
      </Field>
      <Field label="Priority" htmlFor="ai-pri">
        <select id="ai-pri" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
          <option value="P1">P1</option>
          <option value="P2">P2</option>
          <option value="P3">P3</option>
        </select>
      </Field>
      <Field label="Type" htmlFor="ai-cat">
        <select id="ai-cat" value={category} onChange={(e) => setCategory(e.target.value as ActionCategory)}>
          {(Object.keys(ACTION_CATEGORIES) as ActionCategory[]).map((c) => (
            <option key={c} value={c}>
              {ACTION_CATEGORIES[c]}
            </option>
          ))}
        </select>
      </Field>
      <Btn type="submit" kind="primary">
        Add action
      </Btn>
    </form>
  );
}

export default function PostmortemPanel({ i }: { i: Incident }) {
  const { data, role, run, name } = useStore();
  const today = useToday();
  const pm = data.postmortems.find((p) => p.incidentId === i.id);
  const actions = data.actions.filter((a) => a.incidentId === i.id);
  const need = SEVERITY_LEVELS[i.severity].postmortem;

  if (!pm) {
    return (
      <div className="pm">
        <Empty title={`No postmortem yet (${need} at SEV${i.severity})`}>
          <p>
            Starting one fills the summary, impact, detection and response sections and a key timeline from
            what the scribe already logged. You then add what went well, the contributing factors and the five
            whys.
          </p>
          {i.resolvedAt && need === 'required' ? (
            <p>Due {formatDate(postmortemDue(i.resolvedAt))}: five business days after resolution.</p>
          ) : null}
          <Btn
            kind="primary"
            onClick={() =>
              void run((db, a) => startPostmortem(db, i.id, a), 'Postmortem draft created from the timeline.')
            }
          >
            Start postmortem
          </Btn>
        </Empty>
      </div>
    );
  }

  const locked = pm.state === 'published';
  const save = (patch: Parameters<typeof patchPostmortem>[2]) =>
    void run((db, a) => patchPostmortem(db, i.id, patch, a));
  const blockers = publishBlockers(pm, data.actions, PEOPLE);
  const lint = blamelessLint(pm, PEOPLE);
  const tl = keyTimeline(i, data.events);
  const root = rootCause(pm.whys);
  const canPublish = can(role, 'publish-postmortem');

  return (
    <div className={`pm ${locked ? 'pm-locked' : ''}`}>
      <div className="pm-head">
        <div>
          <h2>Blameless postmortem</h2>
          <p className="muted">
            {locked
              ? `Published ${formatStamp(pm.publishedAt)} by ${name(pm.publishedBy)}. Locked.`
              : 'Draft.'}
            {i.resolvedAt && need === 'required' && !locked
              ? ` Due ${formatDate(postmortemDue(i.resolvedAt))}.`
              : ''}
          </p>
        </div>
        <div className="row-actions">
          {!locked ? (
            <Btn
              size="sm"
              kind="quiet"
              onClick={() =>
                void run(
                  (db, a) => refillPostmortem(db, i.id, a),
                  'Summary, impact, detection and response refilled from the timeline.',
                )
              }
            >
              Refill from timeline
            </Btn>
          ) : null}
          <Btn
            size="sm"
            kind="quiet"
            onClick={() =>
              download(`${i.id}-postmortem.md`, 'text/markdown', toMarkdown(pm, i, tl, actions, name))
            }
          >
            Download Markdown
          </Btn>
          <Btn size="sm" kind="quiet" onClick={() => window.print()}>
            Print
          </Btn>
          {locked ? (
            <Btn
              size="sm"
              disabled={!canPublish}
              onClick={() =>
                void run((db, a) => publishPostmortem(db, i.id, false, a), 'Reopened as a draft.')
              }
            >
              Reopen draft
            </Btn>
          ) : (
            <Btn
              kind="primary"
              size="sm"
              disabled={!canPublish || blockers.length > 0}
              title={
                !canPublish ? `Only the ${whoCan('publish-postmortem')} can publish` : blockers.join(' ')
              }
              onClick={() =>
                void run((db, a) => publishPostmortem(db, i.id, true, a), 'Postmortem published.')
              }
            >
              Publish
            </Btn>
          )}
        </div>
      </div>

      {!locked && (blockers.length || lint.length) ? (
        <div className="pm-checks" aria-live="polite">
          {blockers.length ? (
            <div>
              <h3>Before publishing</h3>
              <ul data-testid="pm-blockers">
                {blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {lint.length ? (
            <div>
              <h3>Blameless language</h3>
              <ul data-testid="pm-lint">
                {lint.map((l, k) => (
                  <li key={k}>
                    {l.field}: "{l.match}". {l.suggestion}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="pm-grid">
        <SavedText
          id="pm-summary"
          label="Summary (auto-filled)"
          value={pm.summary}
          disabled={locked}
          rows={3}
          onSave={(v) => save({ summary: v })}
        />
        <SavedText
          id="pm-impact"
          label="Impact (auto-filled)"
          value={pm.impact}
          disabled={locked}
          rows={3}
          onSave={(v) => save({ impact: v })}
        />
        <SavedText
          id="pm-detection"
          label="Detection (auto-filled)"
          value={pm.detection}
          disabled={locked}
          rows={3}
          onSave={(v) => save({ detection: v })}
        />
        <SavedText
          id="pm-response"
          label="Response (auto-filled)"
          value={pm.response}
          disabled={locked}
          rows={3}
          onSave={(v) => save({ response: v })}
        />
      </div>

      <section aria-labelledby="pm-tl">
        <h3 id="pm-tl">Key timeline (from the incident log)</h3>
        <div
          className="tablewrap rl-metric-table"
          role="region"
          tabIndex={0}
          aria-label="Incident timeline table"
        >
          <table className="tbl tbl-compact">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">After detection</th>
                <th scope="col">Type</th>
                <th scope="col">What happened</th>
              </tr>
            </thead>
            <tbody>
              {tl.map((e, k) => (
                <tr key={k}>
                  <td className="nowrap">{formatStamp(e.at)}</td>
                  <td className="num">{e.offsetMin} min</td>
                  <td>{e.label}</td>
                  <td>{e.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="rl-mobile-metrics rl-mobile-timeline" aria-label="Key timeline">
          {tl.map((e, k) => (
            <li key={k}>
              <div className="rl-mobile-timeline-meta">
                <time dateTime={e.at}>{formatStamp(e.at)}</time>
                <span>
                  {e.offsetMin > 0 ? '+' : ''}
                  {e.offsetMin} min
                </span>
              </div>
              <strong>{e.label}</strong>
              <p>{e.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="pm-grid">
        <SavedText
          id="pm-well"
          label="What went well"
          value={pm.wentWell}
          disabled={locked}
          rows={3}
          onSave={(v) => save({ wentWell: v })}
        />
        <SavedText
          id="pm-poorly"
          label="What went poorly"
          value={pm.wentPoorly}
          disabled={locked}
          rows={3}
          onSave={(v) => save({ wentPoorly: v })}
        />
      </div>

      <Factors pm={pm} locked={locked} save={(f) => save({ factors: f })} />

      <fieldset className="whys" disabled={locked}>
        <legend>Five whys</legend>
        <SavedText
          id="pm-problem"
          label="Problem"
          value={pm.problem}
          single
          onSave={(v) => save({ problem: v })}
        />
        {pm.whys.map((w, k) => (
          <SavedText
            key={k}
            id={`pm-why-${k}`}
            label={`Why ${k + 1}`}
            value={w}
            single
            onSave={(v) => save({ whys: pm.whys.map((x, j) => (j === k ? v : x)) })}
          />
        ))}
        <p className="rootcause">
          Deepest answer so far: <strong>{root ?? 'none yet'}</strong>
        </p>
      </fieldset>

      <section aria-labelledby="pm-actions" className="pm-actions">
        <h3 id="pm-actions">Action items</h3>
        {actions.length ? (
          <div
            className="tablewrap rl-record-wrap"
            role="region"
            tabIndex={0}
            aria-label="Postmortem action items table"
          >
            <table className="tbl rl-record-table rl-record-postmortem" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    Id
                  </th>
                  <th scope="col" role="columnheader">
                    Action
                  </th>
                  <th scope="col" role="columnheader">
                    Owner
                  </th>
                  <th scope="col" role="columnheader">
                    Due
                  </th>
                  <th scope="col" role="columnheader">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {actions.map((a) => (
                  <tr role="row" key={a.id} className={isOverdue(a, today) ? 'is-overdue' : ''}>
                    <td role="cell" className="nowrap">
                      <span className="rl-record-label" aria-hidden="true">
                        Action ID
                      </span>
                      {a.id}
                    </td>
                    <td role="cell" className="rl-record-primary">
                      {a.title} <span className="tag">{a.priority}</span>
                    </td>
                    <td role="cell">
                      <span className="rl-record-label" aria-hidden="true">
                        Owner
                      </span>
                      {name(a.owner)}
                    </td>
                    <td role="cell" className="nowrap">
                      <span className="rl-record-label" aria-hidden="true">
                        Due
                      </span>
                      {formatDate(a.due)}
                      {isOverdue(a, today) ? <span className="overdue-tag">Overdue</span> : null}
                    </td>
                    <td role="cell">
                      <span className="rl-record-label" aria-hidden="true">
                        Status
                      </span>
                      {a.status === 'open' || a.status === 'in-progress' ? (
                        <select
                          aria-label={`Status of ${a.id}`}
                          value={a.status}
                          onChange={(e) =>
                            void run((db, ac) =>
                              setActionStatus(
                                db,
                                a.id,
                                e.target.value as 'open' | 'in-progress' | 'done',
                                '',
                                ac,
                              ),
                            )
                          }
                        >
                          <option value="open">Open</option>
                          <option value="in-progress">In progress</option>
                          <option value="done">Done</option>
                        </select>
                      ) : (
                        <span>
                          {a.status === 'done'
                            ? `Done ${formatDate(a.closedAt ? localDate(a.closedAt) : null)}`
                            : "Won't do"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No action items yet. Every postmortem needs at least one tracked follow-up.</p>
        )}
        <ActionForm i={i} />
      </section>

      <SavedText
        id="pm-lessons"
        label="Lessons"
        value={pm.lessons}
        disabled={locked}
        rows={3}
        onSave={(v) => save({ lessons: v })}
      />
    </div>
  );
}
