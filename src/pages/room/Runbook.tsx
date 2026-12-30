import { useState } from 'react';
import { ROLE_INFO } from '../../domain/catalog';
import { can, whoCan } from '../../domain/lifecycle';
import { PHASES, progress, RUNBOOKS, type Phase } from '../../domain/runbooks';
import { formatStamp } from '../../domain/time';
import type { Incident } from '../../domain/types';
import { setCheck } from '../../data/repo';
import { useStore } from '../../app/store';
import { Btn, Denied } from '../../ui/kit';

export default function Runbook({ i }: { i: Incident }) {
  const { data, role, run, name } = useStore();
  const [skipping, setSkipping] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const rb = RUNBOOKS[i.type];
  const p = progress(i.type, i.id, data.checks);
  const state = new Map(data.checks.filter((c) => c.incidentId === i.id).map((c) => [c.stepId, c]));
  const allowed = can(role, 'check-runbook');

  return (
    <div className="runbook">
      <div className="runbook-head">
        <div>
          <h2>{rb.title} runbook</h2>
          <p className="muted">
            {p.done} done, {p.skipped} not applicable, {p.open} open.{' '}
            {p.hipaaOpen
              ? `${p.hipaaOpen} HIPAA evidence steps still open.`
              : 'All HIPAA evidence steps closed.'}
          </p>
        </div>
        <div className="meter" role="img" aria-label={`${p.pct}% of steps closed`}>
          <span className="meter-num">{p.pct}%</span>
          <span className="meter-bar">
            <span className="meter-fill" style={{ width: `${p.pct}%` }} />
          </span>
        </div>
      </div>
      {!allowed ? (
        <Denied
          text={`Only the ${whoCan('check-runbook')} can tick steps. Switch role at the top to try it.`}
        />
      ) : null}
      {(Object.keys(PHASES) as Phase[]).map((ph) => {
        const steps = rb.steps.filter((s) => s.phase === ph);
        if (!steps.length) return null;
        return (
          <section key={ph} className="phase" aria-labelledby={`ph-${ph}`}>
            <h3 id={`ph-${ph}`}>
              {PHASES[ph]}{' '}
              <span className="muted">
                {p.byPhase[ph].closed}/{p.byPhase[ph].total}
              </span>
            </h3>
            <ul className="steps">
              {steps.map((s) => {
                const c = state.get(s.id);
                const st = c?.state ?? 'open';
                return (
                  <li key={s.id} className={`step step-${st}`} data-testid={`step-${s.id}`}>
                    <label className="step-check">
                      <input
                        type="checkbox"
                        checked={st === 'done'}
                        disabled={!allowed || st === 'skipped'}
                        onChange={(e) =>
                          void run((db, a) =>
                            setCheck(db, i.id, s.id, e.target.checked ? 'done' : 'open', '', a),
                          )
                        }
                      />
                      <span className="step-text">{s.text}</span>
                    </label>
                    <div className="step-meta">
                      <span className="tag">{ROLE_INFO[s.role].short}</span>
                      {s.hipaa ? <span className="tag tag-hipaa">HIPAA record</span> : null}
                      {c && st !== 'open' ? (
                        <span className="muted">
                          {st === 'done' ? 'Done' : 'Not applicable'} by {name(c.by)}, {formatStamp(c.at)}
                          {c.note ? `: ${c.note}` : ''}
                        </span>
                      ) : null}
                      {allowed && st === 'open' ? (
                        <Btn
                          size="sm"
                          kind="quiet"
                          onClick={() => {
                            setSkipping(s.id);
                            setReason('');
                          }}
                        >
                          Not applicable
                        </Btn>
                      ) : null}
                      {allowed && st === 'skipped' ? (
                        <Btn
                          size="sm"
                          kind="quiet"
                          onClick={() => void run((db, a) => setCheck(db, i.id, s.id, 'open', '', a))}
                        >
                          Reopen
                        </Btn>
                      ) : null}
                    </div>
                    {s.why ? <p className="step-why">{s.why}</p> : null}
                    {skipping === s.id ? (
                      <form
                        className="step-skip"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const r = await run((db, a) => setCheck(db, i.id, s.id, 'skipped', reason, a));
                          if (r) setSkipping(null);
                        }}
                      >
                        <label htmlFor={`skip-${s.id}`}>Why does this step not apply?</label>
                        <input
                          id={`skip-${s.id}`}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          autoFocus
                        />
                        <Btn type="submit" size="sm" kind="primary">
                          Record
                        </Btn>
                        <Btn size="sm" onClick={() => setSkipping(null)}>
                          Cancel
                        </Btn>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
