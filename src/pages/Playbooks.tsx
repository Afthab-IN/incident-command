import { useSearchParams } from 'react-router-dom';
import { INCIDENT_TYPES, ROLE_INFO, TYPES } from '../domain/catalog';
import { PHASES, RUNBOOKS, type Phase } from '../domain/runbooks';
import { SEVERITY_LEVELS } from '../domain/severity';
import { formatDuration } from '../domain/time';
import type { IncidentType, Severity } from '../domain/types';
import { ROLES } from '../domain/types';
import { useTitle } from '../app/hooks';
import { PageHead, SevBadge } from '../ui/kit';

export default function Playbooks() {
  useTitle('Playbooks');
  const [params, setParams] = useSearchParams();
  const type = (INCIDENT_TYPES.find((t) => t === params.get('type')) ?? 'ransomware') as IncidentType;
  const rb = RUNBOOKS[type];
  return (
    <div className="page playbooks">
      <PageHead
        title="Playbooks"
        sub="The severity matrix, the four roles, and the runbook for each incident type. Every incident room uses these."
      />

      <section aria-labelledby="matrix-h">
        <h2 id="matrix-h">Severity matrix</h2>
        <div className="matrix">
          {([1, 2, 3, 4] as Severity[]).map((k) => {
            const s = SEVERITY_LEVELS[k];
            return (
              <article key={k} className={`matrix-col matrix-${k}`}>
                <header>
                  <SevBadge sev={k} size="lg" />
                  <h3>{s.name}</h3>
                </header>
                <p>{s.meaning}</p>
                <h4>Any of</h4>
                <ul>
                  {s.criteria.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
                <dl>
                  <dt>Acknowledge</dt>
                  <dd>{formatDuration(s.ackTargetMin)}</dd>
                  <dt>Updates</dt>
                  <dd>every {formatDuration(s.updateEveryMin)}</dd>
                  <dt>Resolve</dt>
                  <dd>{formatDuration(s.resolveTargetMin)}</dd>
                  <dt>Page</dt>
                  <dd>{s.page}</dd>
                  <dt>Postmortem</dt>
                  <dd>{s.postmortem}</dd>
                </dl>
              </article>
            );
          })}
        </div>
        <p className="muted">
          The most severe matching criterion wins. The commander can override the matrix with a written
          reason, which is logged.
        </p>
      </section>

      <section aria-labelledby="roles-h">
        <h2 id="roles-h">Roles</h2>
        <dl className="roledefs">
          {ROLES.map((r) => (
            <div key={r}>
              <dt>{ROLE_INFO[r].label}</dt>
              <dd>{ROLE_INFO[r].duty}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="rb-h">
        <h2 id="rb-h">Runbooks</h2>
        <div className="filters" role="group" aria-label="Incident type">
          {INCIDENT_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              className={type === t ? 'on' : ''}
              onClick={() => setParams({ type: t }, { replace: true })}
            >
              {TYPES[t].label}
            </button>
          ))}
        </div>
        <div className="rbview">
          {(Object.keys(PHASES) as Phase[]).map((ph) => {
            const steps = rb.steps.filter((s) => s.phase === ph);
            if (!steps.length) return null;
            return (
              <div key={ph} className="rbview-phase">
                <h3>{PHASES[ph]}</h3>
                <ol>
                  {steps.map((s) => (
                    <li key={s.id}>
                      <span>{s.text}</span>
                      <span className="tag">{ROLE_INFO[s.role].short}</span>
                      {s.hipaa ? <span className="tag tag-hipaa">HIPAA record</span> : null}
                      {s.why ? <span className="sub">{s.why}</span> : null}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
