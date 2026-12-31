import { useSearchParams } from 'react-router-dom';
import { INCIDENT_TYPES, TYPES } from '../domain/catalog';
import { bySeverity, byType, monthly, summarize, within, type MetricSummary } from '../domain/metrics';
import { SEVERITY_LEVELS, sevLabel } from '../domain/severity';
import { formatDuration, monthLabel } from '../domain/time';
import type { Severity } from '../domain/types';
import { useTitle } from '../app/hooks';
import { useStore } from '../app/store';
import { PageHead, SevBadge, Stat } from '../ui/kit';

const dur = (m: number | null) => (m === null ? 'n/a' : formatDuration(m));
const pct = (p: number | null) => (p === null ? 'n/a' : `${p}%`);

function Bars({
  title,
  data,
  format,
  unit,
}: {
  title: string;
  data: { label: string; value: number | null }[];
  format: (v: number) => string;
  unit: string;
}) {
  const W = 640;
  const H = 180;
  const pad = { l: 8, r: 8, t: 22, b: 26 };
  const max = Math.max(1, ...data.map((d) => d.value ?? 0));
  const bw = (W - pad.l - pad.r) / data.length;
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}: ${data.map((d) => `${d.label} ${d.value === null ? 'none' : format(d.value)}`).join(', ')}`}
      >
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} className="chart-axis" />
        {data.map((d, k) => {
          const h = d.value ? ((H - pad.t - pad.b) * d.value) / max : 0;
          const x = pad.l + k * bw + bw * 0.18;
          const w = bw * 0.64;
          return (
            <g key={d.label}>
              {d.value ? <rect x={x} y={H - pad.b - h} width={w} height={h} className="chart-bar" /> : null}
              <text x={x + w / 2} y={H - pad.b - h - 6} textAnchor="middle" className="chart-val">
                {d.value === null ? '' : format(d.value)}
              </text>
              <text x={x + w / 2} y={H - 8} textAnchor="middle" className="chart-lbl">
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      <ol className="rl-month-series" aria-label={title}>
        {data.map((d) => (
          <li key={d.label}>
            <span>{d.label}</span>
            <strong>{d.value === null ? 'None' : format(d.value)}</strong>
            <span className="rl-month-track" aria-hidden="true">
              <span style={{ width: `${((d.value ?? 0) / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ol>
      <p className="chart-unit">{unit}</p>
    </figure>
  );
}

function Row({
  label,
  s,
  target,
}: {
  label: React.ReactNode;
  s: MetricSummary;
  target?: { ack: number; res: number };
}) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className="num">{s.count}</td>
      <td className="num">{dur(s.mttaMin)}</td>
      {target ? <td className="num">{formatDuration(target.ack)}</td> : null}
      <td className="num">{pct(s.ackMetPct)}</td>
      <td className="num">{dur(s.mttrMin)}</td>
      {target ? <td className="num">{formatDuration(target.res)}</td> : null}
      <td className="num">{pct(s.resolveMetPct)}</td>
    </tr>
  );
}

/** Match the desktop comparison as a readable, stacked record on narrow screens. */
function MobileMetric({
  label,
  s,
  target,
}: {
  label: React.ReactNode;
  s: MetricSummary;
  target?: { ack: number; res: number };
}) {
  return (
    <li className="rl-mobile-metric">
      <div className="rl-mobile-metric-title">
        <h3>{label}</h3>
        <span>
          {s.count} {s.count === 1 ? 'incident' : 'incidents'}
        </span>
      </div>
      <dl>
        <div>
          <dt>Mean acknowledge</dt>
          <dd>{dur(s.mttaMin)}</dd>
          {target ? <dd className="rl-metric-target">Target {formatDuration(target.ack)}</dd> : null}
          <dd className="rl-metric-met">{pct(s.ackMetPct)} on target</dd>
        </div>
        <div>
          <dt>Mean resolve</dt>
          <dd>{dur(s.mttrMin)}</dd>
          {target ? <dd className="rl-metric-target">Target {formatDuration(target.res)}</dd> : null}
          <dd className="rl-metric-met">{pct(s.resolveMetPct)} on target</dd>
        </div>
      </dl>
    </li>
  );
}

export default function Metrics() {
  useTitle('Metrics');
  const { data } = useStore();
  const [params, setParams] = useSearchParams();
  const win = params.get('window') === '90' ? 90 : 365;
  const now = Date.now();
  const list = within(data.incidents, win, now);
  const s = summarize(list);
  const sev = bySeverity(list);
  const types = byType(list);
  const months = monthly(data.incidents, 12, now);

  return (
    <div className="page metrics">
      <PageHead
        title="Response metrics"
        sub="MTTA: detection to a declared incident with a commander. MTTR: detection to resolution. Each incident is scored against the targets for its own severity."
        actions={
          <div className="filters" role="group" aria-label="Time window">
            <button
              type="button"
              aria-pressed={win === 90}
              className={win === 90 ? 'on' : ''}
              onClick={() => setParams({ window: '90' }, { replace: true })}
            >
              Last 90 days
            </button>
            <button
              type="button"
              aria-pressed={win === 365}
              className={win === 365 ? 'on' : ''}
              onClick={() => setParams({}, { replace: true })}
            >
              Last 12 months
            </button>
          </div>
        }
      />
      <div className="statrow statrow-big">
        <Stat label="Incidents" value={s.count} sub={`${s.resolved} resolved`} />
        <Stat label="MTTA" value={dur(s.mttaMin)} sub={`median ${dur(s.medianTtaMin)}`} testId="mtta" />
        <Stat label="MTTR" value={dur(s.mttrMin)} sub={`median ${dur(s.medianTtrMin)}`} testId="mttr" />
        <Stat label="Acknowledged on target" value={pct(s.ackMetPct)} />
        <Stat label="Resolved on target" value={pct(s.resolveMetPct)} />
      </div>
      <p className="muted">
        Means are pulled up by long, low-severity incidents; the medians and the per-severity rows below are
        the fairer read.
      </p>

      <div className="charts">
        <Bars
          title="Incidents per month"
          data={months.map((m) => ({ label: monthLabel(m.month), value: m.count || null }))}
          format={(v) => String(v)}
          unit="Count of incidents detected that month"
        />
        <Bars
          title="Median time to acknowledge per month"
          data={months.map((m) => ({ label: monthLabel(m.month), value: m.medianTtaMin }))}
          format={(v) => (v >= 60 ? `${Math.round(v / 60)}h` : `${Math.round(v)}m`)}
          unit="Minutes from detection to declaration (h = hours)"
        />
      </div>

      <section aria-labelledby="sev-h">
        <h2 id="sev-h">By severity, against targets</h2>
        <div
          className="tablewrap rl-metric-table"
          role="region"
          tabIndex={0}
          aria-label="Severity comparison table"
        >
          <table className="tbl tbl-metrics">
            <thead>
              <tr>
                <th scope="col">Severity</th>
                <th scope="col" className="num">
                  Count
                </th>
                <th scope="col" className="num">
                  MTTA
                </th>
                <th scope="col" className="num">
                  Target
                </th>
                <th scope="col" className="num">
                  Met
                </th>
                <th scope="col" className="num">
                  MTTR
                </th>
                <th scope="col" className="num">
                  Target
                </th>
                <th scope="col" className="num">
                  Met
                </th>
              </tr>
            </thead>
            <tbody>
              {([1, 2, 3, 4] as Severity[]).map((k) => (
                <Row
                  key={k}
                  label={
                    <>
                      <SevBadge sev={k} size="sm" /> {SEVERITY_LEVELS[k].name}
                    </>
                  }
                  s={sev[k]}
                  target={{ ack: SEVERITY_LEVELS[k].ackTargetMin, res: SEVERITY_LEVELS[k].resolveTargetMin }}
                />
              ))}
            </tbody>
          </table>
        </div>
        <ul className="rl-mobile-metrics" aria-label="Severity metrics">
          {([1, 2, 3, 4] as Severity[]).map((k) => (
            <MobileMetric
              key={k}
              label={
                <>
                  <SevBadge sev={k} size="sm" /> {SEVERITY_LEVELS[k].name}
                </>
              }
              s={sev[k]}
              target={{ ack: SEVERITY_LEVELS[k].ackTargetMin, res: SEVERITY_LEVELS[k].resolveTargetMin }}
            />
          ))}
        </ul>
      </section>
      <section aria-labelledby="type-h">
        <h2 id="type-h">By type</h2>
        <div
          className="tablewrap rl-metric-table"
          role="region"
          tabIndex={0}
          aria-label="Incident type comparison table"
        >
          <table className="tbl tbl-metrics">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col" className="num">
                  Count
                </th>
                <th scope="col" className="num">
                  MTTA
                </th>
                <th scope="col" className="num">
                  Ack met
                </th>
                <th scope="col" className="num">
                  MTTR
                </th>
                <th scope="col" className="num">
                  Resolve met
                </th>
              </tr>
            </thead>
            <tbody>
              {INCIDENT_TYPES.map((t) => (
                <Row key={t} label={TYPES[t].label} s={types[t]} />
              ))}
            </tbody>
          </table>
        </div>
        <ul className="rl-mobile-metrics" aria-label="Incident type metrics">
          {INCIDENT_TYPES.map((t) => (
            <MobileMetric key={t} label={TYPES[t].label} s={types[t]} />
          ))}
        </ul>
        <p className="muted">
          Targets:{' '}
          {([1, 2, 3, 4] as Severity[])
            .map((k) => `${sevLabel(k)} acknowledge ${formatDuration(SEVERITY_LEVELS[k].ackTargetMin)}`)
            .join(', ')}
          .
        </p>
      </section>
    </div>
  );
}
