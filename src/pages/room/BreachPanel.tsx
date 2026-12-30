import { useEffect, useState } from 'react';
import {
  allObligations,
  daysLeft,
  determine,
  EXCEPTIONS,
  FACTORS,
  NOT_LEGAL_ADVICE,
  NOTICE_ELEMENTS,
  obligations,
  type FactorKey,
  type Obligation,
} from '../../domain/breach';
import { STATES } from '../../domain/catalog';
import { can, whoCan } from '../../domain/lifecycle';
import { formatDate, formatStamp, localDate } from '../../domain/time';
import type {
  BreachAssessment,
  BreachException,
  FactorAnswer,
  Incident,
  Rating,
  YesNoUnknown,
} from '../../domain/types';
import {
  openAssessment,
  patchAssessment,
  recordNotice,
  signAssessment,
  type NoticeKey,
} from '../../data/repo';
import { useToday } from '../../app/hooks';
import { useStore } from '../../app/store';
import { Btn, Denied, Digits, Empty, Field, NotLegalAdvice, SavedText } from '../../ui/kit';

type Patch = Parameters<typeof patchAssessment>[2];

function useSave(i: Incident) {
  const { run } = useStore();
  return (patch: Patch) => run((db, a) => patchAssessment(db, i.id, patch, a));
}

function YesNo({
  name,
  legend,
  value,
  onChange,
  disabled,
  labels,
}: {
  name: string;
  legend: string;
  value: YesNoUnknown;
  onChange: (v: YesNoUnknown) => void;
  disabled: boolean;
  labels: [string, string, string];
}) {
  const opts: YesNoUnknown[] = ['yes', 'no', 'unknown'];
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="choice-opts">
        {opts.map((o, k) => (
          <label key={o} className={value === o ? 'on' : ''}>
            <input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} />
            {labels[k]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ObligationRow({
  i,
  o,
  a,
  editable,
}: {
  i: Incident;
  o: Obligation;
  a: BreachAssessment;
  editable: boolean;
}) {
  const { run } = useStore();
  const today = useToday();
  const [date, setDate] = useState(today);
  const left = daysLeft(o.due, today);
  const key = o.key as NoticeKey;
  const canRecord = editable && o.key !== 'ba' && !o.sentOn;
  return (
    <li className={`obl obl-${o.status}`} data-testid={`obligation-${o.key}`}>
      <div className="obl-count">
        {o.status === 'met' || o.status === 'late' ? (
          <span className="obl-done">{o.status === 'met' ? 'Met' : 'Late'}</span>
        ) : (
          <>
            <Digits text={String(Math.abs(left))} className="obl-days" />
            <span>{left < 0 ? 'days overdue' : left === 1 ? 'day left' : 'days left'}</span>
          </>
        )}
      </div>
      <div className="obl-body">
        <p className="obl-title">
          <strong>{o.label}</strong> <span className="muted">{o.cite}</span>
        </p>
        <p>
          Due {formatDate(o.due)}
          {o.sentOn ? `. Sent ${formatDate(o.sentOn)}.` : '.'}
        </p>
        <p className="muted">{o.detail}</p>
        {canRecord ? (
          <form
            className="obl-record"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                (db, ac) => recordNotice(db, i.id, key, date, ac),
                `${o.label}: sent ${formatDate(date)} recorded.`,
              );
            }}
          >
            <label htmlFor={`sent-${o.key}`}>Sent on</label>
            <input
              id={`sent-${o.key}`}
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
            />
            <Btn type="submit" size="sm">
              Record sent
            </Btn>
          </form>
        ) : null}
        {editable && o.sentOn && o.key !== 'ba' ? (
          <Btn
            size="sm"
            kind="quiet"
            onClick={() => void run((db, ac) => recordNotice(db, i.id, key, null, ac))}
          >
            Clear sent date
          </Btn>
        ) : null}
        {o.key === 'ba' && a.origin === 'business-associate' ? (
          <p className="muted">Recorded from the business associate's notice date below.</p>
        ) : null}
      </div>
    </li>
  );
}

function Residents({
  a,
  save,
  disabled,
}: {
  a: BreachAssessment;
  save: (p: Patch) => void;
  disabled: boolean;
}) {
  const [rows, setRows] = useState<[string, string][]>(() =>
    Object.entries(a.residents).map(([s, n]) => [s, String(n)]),
  );
  useEffect(() => setRows(Object.entries(a.residents).map(([s, n]) => [s, String(n)])), [a.residents]);
  const commit = (next: [string, string][]) => {
    const out: Record<string, number> = {};
    for (const [s, n] of next) {
      const v = Math.max(0, Math.floor(Number(n) || 0));
      if (s) out[s] = (out[s] ?? 0) + v;
    }
    save({ residents: out });
  };
  const used = new Set(rows.map((r) => r[0]));
  return (
    <fieldset className="residents" disabled={disabled}>
      <legend>Affected individuals by state of residence</legend>
      {rows.length ? (
        <table className="tbl tbl-compact">
          <thead>
            <tr>
              <th scope="col">State</th>
              <th scope="col">Individuals</th>
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([s, n], k) => (
              <tr key={s || k}>
                <td>{STATES[s] ? `${STATES[s]} (${s})` : s}</td>
                <td>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    aria-label={`Individuals in ${s}`}
                    value={n}
                    onChange={(e) => setRows((r) => r.map((x, j) => (j === k ? [x[0], e.target.value] : x)))}
                    onBlur={() => commit(rows)}
                  />
                </td>
                <td>
                  <Btn
                    size="sm"
                    kind="quiet"
                    onClick={() => {
                      const next = rows.filter((_, j) => j !== k);
                      setRows(next);
                      commit(next);
                    }}
                  >
                    Remove {s}
                  </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No counts yet. The HHS route and media notice depend on them.</p>
      )}
      <label className="inline">
        Add a state{' '}
        <select
          value=""
          onChange={(e) => {
            if (!e.target.value) return;
            setRows((r) => [...r, [e.target.value, '0']]);
          }}
        >
          <option value="">Choose</option>
          {Object.entries(STATES)
            .filter(([c]) => !used.has(c))
            .map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
        </select>
      </label>
    </fieldset>
  );
}

export default function BreachPanel({ i }: { i: Incident }) {
  const { data, role, run, name } = useStore();
  const today = useToday();
  const a = data.assessments.find((x) => x.incidentId === i.id);
  const save = useSave(i);
  const editable = can(role, 'edit-breach');

  if (!a) {
    return (
      <div className="breach">
        <Empty title="No HIPAA breach assessment">
          <p>
            Open one if patient information might have been seen, taken, sent or lost. The 60-day clock runs
            from discovery whether or not anyone has assessed it yet.
          </p>
          <Btn
            kind="primary"
            disabled={!editable}
            onClick={() => void run((db, ac) => openAssessment(db, i.id, ac), 'Breach assessment opened.')}
          >
            Open breach assessment
          </Btn>
          {!editable ? <Denied text={`Only the ${whoCan('edit-breach')} can open one.`} /> : null}
        </Empty>
        <NotLegalAdvice text={NOT_LEGAL_ADVICE} />
      </div>
    );
  }

  const d = determine(a);
  const o = obligations(a, today);
  const list = allObligations(o);
  const lockFactors = a.phi !== 'yes' || a.secured === 'yes' || a.exception !== 'none';

  const verdictClass =
    d.reportable === true ? 'verdict-breach' : d.reportable === false ? 'verdict-clear' : 'verdict-open';
  const verdictLabel: Record<typeof d.kind, string> = {
    'not-phi': 'Not PHI',
    open: 'Assessment open',
    secured: 'Secured PHI: no notice',
    exception: 'Exception: not a breach',
    'low-probability': 'Low probability: not a breach',
    'presumed-breach': 'Presumed breach',
    breach: 'Breach: notify',
  };

  return (
    <div className="breach">
      <section className={`verdict ${verdictClass}`} aria-live="polite" data-testid="verdict">
        <p className="verdict-label">{verdictLabel[d.kind]}</p>
        <p className="verdict-summary">{d.summary}</p>
        {'missing' in d && d.missing.length ? (
          <ul className="verdict-list">
            {d.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        ) : null}
        {d.kind === 'breach' ? (
          <ul className="verdict-list">
            {d.reasons.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        ) : null}
        <div className="verdict-sign">
          {a.signedAt ? (
            <p>
              Determination signed by {name(a.signedBy)}, {formatStamp(a.signedAt)}. Changing any answer
              removes the signature.
            </p>
          ) : (
            <p className="muted">Not signed. The commander signs the determination once it is complete.</p>
          )}
          {!a.signedAt ? (
            <Btn
              kind="primary"
              size="sm"
              disabled={!can(role, 'sign-breach') || d.kind === 'open' || d.kind === 'presumed-breach'}
              title={
                !can(role, 'sign-breach')
                  ? `Only the ${whoCan('sign-breach')} can sign`
                  : d.kind === 'open' || d.kind === 'presumed-breach'
                    ? 'Finish the assessment before signing'
                    : ''
              }
              onClick={() =>
                void run((db, ac) => signAssessment(db, i.id, ac), 'Determination signed and logged.')
              }
            >
              Sign determination
            </Btn>
          ) : null}
          <Btn size="sm" kind="quiet" onClick={() => window.print()}>
            Print record
          </Btn>
        </div>
      </section>

      {list.length || o.notes.length || o.stateChecks.length ? (
        <section className="clockpanel" aria-labelledby="clk-h">
          <h2 id="clk-h">Notification clock</h2>
          {o.discoveredOn ? (
            <p className="muted">
              Cedarline's discovery date: <strong>{formatDate(o.discoveredOn)}</strong>. {o.discoveryBasis}
            </p>
          ) : null}
          {list.length ? (
            <ul className="obls">
              {list.map((x) => (
                <ObligationRow key={x.key} i={i} o={x} a={a} editable={editable} />
              ))}
            </ul>
          ) : null}
          {o.notes.length ? (
            <ul className="notes">
              {o.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
          {o.stateChecks.length && d.reportable ? (
            <div className="statecheck">
              <h3>State law: check your state</h3>
              <p className="muted">
                State breach laws can require a shorter deadline, notice to the attorney general, or credit
                monitoring. Check each one with counsel.
              </p>
              <ul>
                {o.stateChecks.map((s) => (
                  <li key={s.state}>
                    <strong>{STATES[s.state] ?? s.state}</strong>: {s.count.toLocaleString('en-US')}{' '}
                    {s.count === 1 ? 'resident' : 'residents'}. Check {s.state} breach law and attorney
                    general notice.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {!editable ? <Denied text={`Only the ${whoCan('edit-breach')} can edit the assessment.`} /> : null}

      <section className="assess" aria-labelledby="as-h">
        <h2 id="as-h">Assessment (45 CFR 164.402)</h2>
        <ol className="assess-steps">
          <li>
            <YesNo
              name="phi"
              legend="1. Is protected health information involved?"
              value={a.phi}
              disabled={!editable}
              labels={['Yes', 'No', 'Not known yet']}
              onChange={(v) => void save({ phi: v })}
            />
          </li>
          {a.phi === 'yes' ? (
            <>
              <li>
                <YesNo
                  name="secured"
                  legend="2. Was it secured? Encrypted to HHS guidance with the key not compromised, or destroyed."
                  value={a.secured}
                  disabled={!editable}
                  labels={['Yes, secured', 'No, unsecured', 'Not known yet']}
                  onChange={(v) => void save({ secured: v })}
                />
                {a.secured === 'yes' ? (
                  <SavedText
                    id="secured-note"
                    label="How was it secured?"
                    value={a.securedNote}
                    disabled={!editable}
                    onSave={(v) => void save({ securedNote: v })}
                    hint="Name the encryption, how it was verified, and where the key was."
                  />
                ) : null}
              </li>
              <li>
                <Field label="3. Does an exception apply? (164.402(1))" htmlFor="exception">
                  <select
                    id="exception"
                    value={a.exception}
                    disabled={!editable}
                    onChange={(e) => void save({ exception: e.target.value as BreachException })}
                  >
                    <option value="none">No exception applies</option>
                    {(Object.keys(EXCEPTIONS) as Exclude<BreachException, 'none'>[]).map((k) => (
                      <option key={k} value={k}>
                        {EXCEPTIONS[k].cite}:{' '}
                        {k === 'workforce-good-faith'
                          ? 'workforce, good faith'
                          : k === 'authorized-person'
                            ? 'between authorized people'
                            : 'could not retain it'}
                      </option>
                    ))}
                  </select>
                </Field>
                {a.exception !== 'none' ? (
                  <>
                    <p className="muted">{EXCEPTIONS[a.exception].text}</p>
                    <SavedText
                      id="exception-note"
                      label="Why it applies"
                      value={a.exceptionNote}
                      disabled={!editable}
                      onSave={(v) => void save({ exceptionNote: v })}
                    />
                  </>
                ) : null}
              </li>
              <li className={lockFactors ? 'is-dim' : ''}>
                <p className="assess-q">
                  4. Four-factor risk assessment. A breach is presumed unless all four show a low probability
                  of compromise.
                </p>
                {lockFactors ? (
                  <p className="muted">Not needed while the PHI is secured or an exception applies.</p>
                ) : null}
                <div className="factors">
                  {FACTORS.map((f, k) => {
                    const ans = a[f.key as FactorKey] as FactorAnswer;
                    return (
                      <fieldset
                        key={f.key}
                        className={`factor factor-${ans.rating ?? 'none'}`}
                        disabled={!editable || lockFactors}
                      >
                        <legend>
                          Factor {k + 1}: {f.title} <span className="muted">{f.cite}</span>
                        </legend>
                        <p>{f.question}</p>
                        <ul className="factor-prompts">
                          {f.prompts.map((p) => (
                            <li key={p}>{p}</li>
                          ))}
                        </ul>
                        <div className="choice-opts">
                          {(['low', 'medium', 'high'] as Rating[]).map((r) => (
                            <label key={r} className={ans.rating === r ? 'on' : ''}>
                              <input
                                type="radio"
                                name={f.key}
                                checked={ans.rating === r}
                                onChange={() => void save({ [f.key]: { ...ans, rating: r } } as Patch)}
                              />
                              {r === 'low' ? 'Low risk' : r === 'medium' ? 'Medium risk' : 'High risk'}
                            </label>
                          ))}
                        </div>
                        <SavedText
                          id={`note-${f.key}`}
                          label="Evidence and reasoning"
                          value={ans.note}
                          disabled={!editable || lockFactors}
                          onSave={(v) => void save({ [f.key]: { ...ans, note: v } } as Patch)}
                          hint="A low rating needs at least 20 characters of justification."
                        />
                      </fieldset>
                    );
                  })}
                </div>
              </li>
            </>
          ) : null}
          <li>
            <fieldset className="choice" disabled={!editable}>
              <legend>5. Where did it happen?</legend>
              <div className="choice-opts">
                <label className={a.origin === 'internal' ? 'on' : ''}>
                  <input
                    type="radio"
                    name="origin"
                    checked={a.origin === 'internal'}
                    onChange={() => void save({ origin: 'internal' })}
                  />
                  At Cedarline
                </label>
                <label className={a.origin === 'business-associate' ? 'on' : ''}>
                  <input
                    type="radio"
                    name="origin"
                    checked={a.origin === 'business-associate'}
                    onChange={() => void save({ origin: 'business-associate' })}
                  />
                  At a business associate
                </label>
              </div>
            </fieldset>
            <div className="two">
              <Field
                label={a.origin === 'internal' ? 'Discovered on' : 'Business associate discovered it on'}
                htmlFor="disc"
                hint="First day it was known, or should have been known with reasonable diligence."
              >
                <input
                  id="disc"
                  type="date"
                  value={a.discoveredOn ?? ''}
                  max={today}
                  disabled={!editable}
                  onChange={(e) => e.target.value && void save({ discoveredOn: e.target.value })}
                />
              </Field>
              {a.origin === 'business-associate' ? (
                <Field label="Business associate notified Cedarline on" htmlFor="banot">
                  <input
                    id="banot"
                    type="date"
                    value={a.baNotifiedOn ?? ''}
                    max={today}
                    disabled={!editable}
                    onChange={(e) => void save({ baNotifiedOn: e.target.value || null })}
                  />
                </Field>
              ) : null}
            </div>
            {a.origin === 'business-associate' ? (
              <div className="two">
                <SavedText
                  id="baname"
                  label="Business associate"
                  value={a.baName}
                  rows={1}
                  disabled={!editable}
                  onSave={(v) => void save({ baName: v })}
                />
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={a.baAgent}
                    disabled={!editable}
                    onChange={(e) => void save({ baAgent: e.target.checked })}
                  />
                  Acts as Cedarline's agent (its discovery date counts as Cedarline's)
                </label>
              </div>
            ) : null}
          </li>
          {a.phi !== 'no' ? (
            <li>
              <Residents a={a} save={(p) => void save(p)} disabled={!editable} />
              <div className="two">
                <Field
                  label="People with out-of-date contact details"
                  htmlFor="insuff"
                  hint="10 or more triggers substitute notice (website or media, plus a toll-free line)."
                >
                  <input
                    id="insuff"
                    type="number"
                    min={0}
                    value={a.insufficientContact}
                    disabled={!editable}
                    onChange={(e) =>
                      void save({ insufficientContact: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                    }
                  />
                </Field>
                <Field label="Law enforcement delay (164.412)" htmlFor="hold">
                  <select
                    id="hold"
                    value={a.holdKind}
                    disabled={!editable}
                    onChange={(e) => void save({ holdKind: e.target.value as BreachAssessment['holdKind'] })}
                  >
                    <option value="none">None</option>
                    <option value="written">Written statement with an end date</option>
                    <option value="oral">Oral statement (30 days at most)</option>
                  </select>
                </Field>
              </div>
              {a.holdKind === 'written' ? (
                <Field label="Delay until" htmlFor="holduntil">
                  <input
                    id="holduntil"
                    type="date"
                    value={a.holdUntil ?? ''}
                    disabled={!editable}
                    onChange={(e) => void save({ holdUntil: e.target.value || null })}
                  />
                </Field>
              ) : null}
              {a.holdKind === 'oral' ? (
                <Field label="Oral statement made on" htmlFor="holdon">
                  <input
                    id="holdon"
                    type="date"
                    value={a.holdStatedOn ?? ''}
                    max={localDate(Date.now())}
                    disabled={!editable}
                    onChange={(e) => void save({ holdStatedOn: e.target.value || null })}
                  />
                </Field>
              ) : null}
            </li>
          ) : null}
        </ol>
      </section>

      {d.reportable ? (
        <section className="noticecontent" aria-labelledby="nc-h">
          <h2 id="nc-h">What the letter to individuals must say (164.404(c))</h2>
          <ul>
            {NOTICE_ELEMENTS.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <p className="muted">
            Plain language. First-class mail, or email if the person agreed to electronic notice. Phone as
            well when misuse may be imminent.
          </p>
        </section>
      ) : null}
      <NotLegalAdvice text={NOT_LEGAL_ADVICE} />
    </div>
  );
}
