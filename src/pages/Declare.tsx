import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { INCIDENT_TYPES, ROLE_INFO, SITE_CODES, SITES, TYPES } from '../domain/catalog';
import { classify, defaultMatrix, SEVERITY_LEVELS, sevLabel } from '../domain/severity';
import { formatDuration } from '../domain/time';
import type {
  CareImpact,
  IncidentType,
  PhiExposure,
  Role,
  Severity,
  SeverityInput,
  Spread,
} from '../domain/types';
import { ROLES } from '../domain/types';
import { DEFAULT_ROLES, PEOPLE, RESPONDERS } from '../data/people';
import { declare, validateDeclare, type DeclareInput } from '../data/repo';
import { useTitle } from '../app/hooks';
import { useStore } from '../app/store';
import { Btn, Field, PageHead, SevBadge } from '../ui/kit';

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const TITLE_HINT: Record<IncidentType, string> = {
  ransomware: 'Ransomware on ',
  'lost-device': 'Laptop lost at ',
  'ehr-outage': 'ChartWell EHR down at ',
  'misdirected-phi': 'PHI emailed to the wrong recipient from ',
  phishing: 'Mailbox compromised after phishing at ',
};

function Choice<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
}: {
  name: string;
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="choice-opts">
        {options.map((o) => (
          <label key={o.value} className={value === o.value ? 'on' : ''}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function Declare() {
  useTitle('Declare incident');
  const { run } = useStore();
  const nav = useNavigate();
  const [type, setType] = useState<IncidentType>('ransomware');
  const [title, setTitle] = useState(TITLE_HINT.ransomware);
  const [titleTouched, setTitleTouched] = useState(false);
  const [sites, setSites] = useState<string[]>([]);
  const [detected, setDetected] = useState(() => toLocalInput(new Date()));
  const [how, setHow] = useState('');
  const [matrix, setMatrix] = useState<SeverityInput>(defaultMatrix('ransomware'));
  const [sevChoice, setSevChoice] = useState<Severity | 'matrix'>('matrix');
  const [overrideReason, setOverrideReason] = useState('');
  const [summary, setSummary] = useState('');
  const [workaround, setWorkaround] = useState('');
  const [roles, setRoles] = useState<Record<Role, string>>(DEFAULT_ROLES);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const cls = useMemo(() => classify(matrix), [matrix]);
  const severity: Severity = sevChoice === 'matrix' ? cls.level : sevChoice;
  const level = SEVERITY_LEVELS[severity];
  const m = (patch: Partial<SeverityInput>) => setMatrix((x) => ({ ...x, ...patch }));

  const pickType = (t: IncidentType) => {
    setType(t);
    setMatrix(defaultMatrix(t));
    if (!titleTouched) setTitle(TITLE_HINT[t]);
  };

  const input = (): DeclareInput => ({
    type,
    title,
    sites,
    detectedAt: new Date(detected),
    howDetected: how,
    matrix,
    severity,
    overrideReason,
    summary,
    workaround,
    roles,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateDeclare(input(), new Date());
    setErrors(errs);
    if (errs.length) {
      document.getElementById('declare-errors')?.focus();
      return;
    }
    setBusy(true);
    const r = await run(
      (db, actor) => declare(db, input(), actor),
      (x) => `${x.id} declared. Roles paged.`,
    );
    setBusy(false);
    if (r) nav(`/incidents/${r.id}`);
  };

  return (
    <div className="page declare">
      <PageHead
        title="Declare an incident"
        sub="Declare early. A declared incident gets an owner, a clock and a timeline. You can change the severity later."
      />
      <form onSubmit={submit} noValidate className="declare-grid">
        <div className="declare-form">
          <fieldset className="typepick">
            <legend>What kind of incident</legend>
            <div className="typepick-opts">
              {INCIDENT_TYPES.map((t) => (
                <label key={t} className={type === t ? 'on' : ''}>
                  <input
                    type="radio"
                    name="type"
                    value={t}
                    checked={type === t}
                    onChange={() => pickType(t)}
                  />
                  <span className="typepick-name">{TYPES[t].label}</span>
                  <span className="typepick-blurb">{TYPES[t].blurb}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field label="Title" htmlFor="d-title" hint="Short and specific: what and where.">
            <input
              id="d-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleTouched(true);
              }}
              maxLength={120}
            />
          </Field>

          <fieldset className="sitepick">
            <legend>Affected sites</legend>
            <div className="chips">
              {SITE_CODES.map((c) => (
                <label key={c} className={sites.includes(c) ? 'on' : ''}>
                  <input
                    type="checkbox"
                    checked={sites.includes(c)}
                    onChange={(e) =>
                      setSites((s) => (e.target.checked ? [...s, c] : s.filter((x) => x !== c)))
                    }
                  />
                  {SITES[c]!.name}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="two">
            <Field
              label="Detected at"
              htmlFor="d-detected"
              hint="When the first signal arrived. Starts the acknowledge clock."
            >
              <input
                id="d-detected"
                type="datetime-local"
                value={detected}
                onChange={(e) => setDetected(e.target.value)}
              />
            </Field>
            <Field label="First signal" htmlFor="d-how" hint="The alert, call or report that started this.">
              <input
                id="d-how"
                value={how}
                onChange={(e) => setHow(e.target.value)}
                placeholder="EDR alert on ROA-FS01"
                maxLength={200}
              />
            </Field>
          </div>

          <h2 className="formsection">Severity matrix</h2>
          <Choice<CareImpact>
            name="care"
            legend="Patient care"
            value={matrix.care}
            onChange={(v) => m({ care: v })}
            options={[
              { value: 'none', label: 'Not affected' },
              { value: 'degraded', label: 'Slower, workaround' },
              { value: 'stopped-one', label: 'Stopped at one clinic' },
              { value: 'stopped-many', label: 'Stopped at 2+ clinics' },
            ]}
          />
          <Choice<PhiExposure>
            name="phi"
            legend="Patient data (PHI)"
            value={matrix.phi}
            onChange={(v) => m({ phi: v })}
            options={[
              { value: 'none', label: 'Not involved' },
              { value: 'possible', label: 'Possibly exposed' },
              { value: 'confirmed', label: 'Confirmed exposed' },
            ]}
          />
          {matrix.phi !== 'none' ? (
            <Field
              label="Patient records possibly involved"
              htmlFor="d-records"
              hint="Best estimate. 500 or more changes the severity and the HIPAA route."
            >
              <input
                id="d-records"
                type="number"
                min={0}
                inputMode="numeric"
                value={matrix.records}
                onChange={(e) => m({ records: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
              />
            </Field>
          ) : null}
          <Choice<Spread>
            name="spread"
            legend="Spread"
            value={matrix.spread}
            onChange={(v) => m({ spread: v })}
            options={[
              { value: 'single', label: 'One device or account' },
              { value: 'site', label: 'One site or system' },
              { value: 'multi', label: 'Several sites' },
            ]}
          />
          <div className="checks">
            <label>
              <input
                type="checkbox"
                checked={matrix.coreSystemDown}
                onChange={(e) => m({ coreSystemDown: e.target.checked })}
              />
              EHR, phones or scheduling down for a site
            </label>
            <label>
              <input
                type="checkbox"
                checked={matrix.activeThreat}
                onChange={(e) => m({ activeThreat: e.target.checked })}
              />
              Malware actively encrypting or spreading
            </label>
          </div>

          <h2 className="formsection">Impact and roles</h2>
          <Field
            label="What is happening"
            htmlFor="d-summary"
            hint="One or two sentences anyone can understand. Used in updates."
          >
            <textarea
              id="d-summary"
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={400}
            />
          </Field>
          <Field
            label="Workaround for staff"
            htmlFor="d-work"
            hint="What clinics should do right now. Leave blank if none yet."
          >
            <textarea
              id="d-work"
              rows={2}
              value={workaround}
              onChange={(e) => setWorkaround(e.target.value)}
              maxLength={300}
            />
          </Field>
          <div className="rolepick">
            {ROLES.map((r) => (
              <Field key={r} label={ROLE_INFO[r].label} htmlFor={`d-role-${r}`}>
                <select
                  id={`d-role-${r}`}
                  value={roles[r]}
                  onChange={(e) => setRoles((x) => ({ ...x, [r]: e.target.value }))}
                >
                  {RESPONDERS.map((id) => {
                    const p = PEOPLE.find((x) => x.id === id)!;
                    return (
                      <option key={id} value={id}>
                        {p.name}, {p.title}
                      </option>
                    );
                  })}
                </select>
              </Field>
            ))}
          </div>
        </div>

        <aside className="declare-side" aria-label="Severity result">
          <div className="sevresult" aria-live="polite">
            <span className="sevresult-label">Matrix says</span>
            <SevBadge sev={cls.level} size="xl" />
            <span className="sevresult-name">{SEVERITY_LEVELS[cls.level].name}</span>
            <ul className="sevresult-reasons">
              {cls.reasons.map((r) => (
                <li key={r.text}>
                  <span className="muted">{sevLabel(r.level)}</span> {r.text}
                </li>
              ))}
            </ul>
          </div>
          <Field label="Declare as" htmlFor="d-sev">
            <select
              id="d-sev"
              value={sevChoice}
              onChange={(e) =>
                setSevChoice(e.target.value === 'matrix' ? 'matrix' : (Number(e.target.value) as Severity))
              }
            >
              <option value="matrix">Use the matrix ({sevLabel(cls.level)})</option>
              {([1, 2, 3, 4] as Severity[]).map((s) => (
                <option key={s} value={s}>
                  Override: {sevLabel(s)} {SEVERITY_LEVELS[s].name}
                </option>
              ))}
            </select>
          </Field>
          {severity !== cls.level ? (
            <Field label="Why override the matrix" htmlFor="d-override">
              <textarea
                id="d-override"
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
            </Field>
          ) : null}
          <dl className="targets">
            <dt>Acknowledge within</dt>
            <dd>{formatDuration(level.ackTargetMin)}</dd>
            <dt>Updates every</dt>
            <dd>{formatDuration(level.updateEveryMin)}</dd>
            <dt>Resolve within</dt>
            <dd>{formatDuration(level.resolveTargetMin)}</dd>
            <dt>Pages</dt>
            <dd>{level.page}</dd>
            <dt>Postmortem</dt>
            <dd>{level.postmortem}</dd>
          </dl>
          {errors.length ? (
            <div className="formerrors" id="declare-errors" tabIndex={-1} role="alert">
              <p>Fix these to declare:</p>
              <ul>
                {errors.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <Btn type="submit" kind="primary" size="lg" disabled={busy} className="declare-submit">
            Declare {sevLabel(severity)}
          </Btn>
        </aside>
      </form>
    </div>
  );
}
