import { useEffect, useState } from 'react';
import { AUDIENCES } from '../../domain/catalog';
import { can, whoCan } from '../../domain/lifecycle';
import { nextUpdateDue } from '../../domain/severity';
import { render, unresolvedPlaceholders } from '../../domain/templates';
import { formatStamp } from '../../domain/time';
import type { Audience, Incident } from '../../domain/types';
import { postUpdate } from '../../data/repo';
import { useNow } from '../../app/hooks';
import { useStore } from '../../app/store';
import { BigClock, Btn, Denied, Empty, Field } from '../../ui/kit';

export default function Updates({ i }: { i: Incident }) {
  const { data, role, run, name, notify } = useStore();
  const now = useNow();
  const [audience, setAudience] = useState<Audience>('staff');
  const due = nextUpdateDue(i, data.events, now);
  const nextAt = due.dueAt === null ? null : Math.max(now, due.dueAt);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const fillTemplate = (aud: Audience) => {
    const next = Date.now() + due.everyMin * 60_000;
    const r = render(aud, { incident: i, name, nextAt: due.dueAt === null ? null : next });
    setSubject(r.subject);
    setBody(r.body);
  };
  // Refill when the audience changes or another incident is opened; keep the writer's edits otherwise.
  useEffect(() => {
    fillTemplate(audience);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, i.id]);

  const allowed = can(role, 'post-update');
  const missing = unresolvedPlaceholders(`${subject}\n${body}`);
  const history = data.events
    .filter((e) => e.incidentId === i.id && e.kind === 'update')
    .slice()
    .reverse();
  const full = `${subject}\n\n${body}`;

  return (
    <div className="updates">
      <div className="updates-compose">
        <div className="updates-head">
          <h2>Stakeholder update</h2>
          {nextAt !== null ? (
            <BigClock
              label={due.overdue ? 'Overdue by' : 'Due in'}
              ms={Math.abs((due.dueAt ?? now) - now)}
              tone={due.overdue ? 'alert' : 'plain'}
            />
          ) : (
            <p className="muted">
              Resolved: no further updates are scheduled. A closing note is still good practice.
            </p>
          )}
        </div>
        <fieldset className="choice">
          <legend>Audience</legend>
          <div className="choice-opts">
            {(Object.keys(AUDIENCES) as Audience[]).map((a) => (
              <label key={a} className={audience === a ? 'on' : ''}>
                <input type="radio" name="aud" checked={audience === a} onChange={() => setAudience(a)} />
                {AUDIENCES[a].label}
              </label>
            ))}
          </div>
          <p className="field-hint">{AUDIENCES[audience].who}</p>
        </fieldset>
        <Field label="Subject" htmlFor="upd-subject">
          <input id="upd-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field
          label="Message"
          htmlFor="upd-body"
          hint="Filled from the incident. Edit freely; anything in [brackets] must be filled in before posting."
        >
          <textarea id="upd-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {missing.length ? (
          <p className="warnline" role="note">
            Still to fill in: {missing.map((m) => `[${m}]`).join(', ')}
          </p>
        ) : null}
        {!allowed ? <Denied text={`Only the ${whoCan('post-update')} can post updates.`} /> : null}
        <div className="row-actions">
          <Btn
            kind="primary"
            disabled={!allowed || missing.length > 0}
            onClick={async () => {
              const r = await run(
                (db, a) => postUpdate(db, i.id, audience, full, a),
                `Update to ${AUDIENCES[audience].label.toLowerCase()} posted. Cadence clock restarted.`,
              );
              if (r) fillTemplate(audience);
            }}
          >
            Post update
          </Btn>
          <Btn
            onClick={() =>
              void navigator.clipboard.writeText(full).then(
                () => notify('Copied. Paste it into email or chat.'),
                () => notify('Copy failed: the browser blocked clipboard access.', 'error'),
              )
            }
          >
            Copy text
          </Btn>
          <Btn kind="quiet" onClick={() => fillTemplate(audience)}>
            Reset to template
          </Btn>
        </div>
      </div>
      <section className="updates-history" aria-labelledby="upd-hist">
        <h2 id="upd-hist">Sent</h2>
        {history.length ? (
          <ol>
            {history.map((e) => (
              <li key={e.id}>
                <p className="muted">
                  {formatStamp(e.loggedAt)} to {e.audience ? AUDIENCES[e.audience].label : 'stakeholders'} by{' '}
                  {name(e.by)}
                </p>
                <p className="prewrap">{e.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <Empty title="No updates yet">
            <p>
              The first update is the one people remember. Send it even if all you know is that you are on it.
            </p>
          </Empty>
        )}
      </section>
    </div>
  );
}
