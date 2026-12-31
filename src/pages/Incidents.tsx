import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { determine } from '../domain/breach';
import { INCIDENT_TYPES, SITES, siteNames, STATUS_INFO, STATUS_ORDER, TYPES } from '../domain/catalog';
import { toCsv } from '../domain/csv';
import { ackResult, resolveResult, sevLabel } from '../domain/severity';
import { formatDuration, formatStamp } from '../domain/time';
import type { IncidentType, Severity, Status } from '../domain/types';
import { download, useTitle } from '../app/hooks';
import { useStore } from '../app/store';
import { Btn, Empty, PageHead, SevBadge } from '../ui/kit';

export default function Incidents() {
  useTitle('Incidents');
  const { data, name } = useStore();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'all';
  const type = params.get('type') ?? 'all';
  const sev = params.get('sev') ?? 'all';
  const q = params.get('q') ?? '';
  const [query, setQuery] = useState(q);
  useEffect(() => setQuery(q), [q]);
  useEffect(() => {
    if (query === q) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(params);
      if (query) next.set('q', query);
      else next.delete('q');
      setParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, q, params, setParams]);
  const site = params.get('site') ?? 'all';
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (query) next.set('q', query);
    else next.delete('q');
    if (!v || v === 'all') next.delete(k);
    else next.set(k, v);
    setParams(next, { replace: true });
  };

  const rows = useMemo(
    () =>
      data.incidents
        .filter(
          (i) =>
            (status === 'all' ||
              (status === 'open' ? i.status !== 'resolved' && i.status !== 'closed' : i.status === status)) &&
            (type === 'all' || i.type === type) &&
            (sev === 'all' || String(i.severity) === sev) &&
            (site === 'all' || i.sites.includes(site)) &&
            (!query || `${i.id} ${i.title}`.toLowerCase().includes(query.toLowerCase())),
        )
        .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt)),
    [data.incidents, status, type, sev, query, site],
  );

  const exportCsv = () => {
    const out = rows.map((i) => {
      const a = data.assessments.find((x) => x.incidentId === i.id);
      return [
        i.id,
        sevLabel(i.severity),
        TYPES[i.type].label,
        i.title,
        siteNames(i.sites),
        i.detectedAt,
        i.declaredAt,
        i.resolvedAt ?? '',
        Math.round(ackResult(i).minutes ?? 0),
        resolveResult(i).minutes === null ? '' : Math.round(resolveResult(i).minutes!),
        STATUS_INFO[i.status].label,
        name(i.ic),
        a ? determine(a).kind : '',
      ];
    });
    download(
      'cedarline-incidents.csv',
      'text/csv',
      toCsv([
        [
          'id',
          'severity',
          'type',
          'title',
          'sites',
          'detected_at',
          'declared_at',
          'resolved_at',
          'tta_min',
          'ttr_min',
          'status',
          'commander',
          'hipaa',
        ],
        ...out,
      ]),
    );
  };

  return (
    <div className="page">
      <PageHead
        title="Incidents"
        sub={`${data.incidents.length} incidents in the last year and a half, newest first.`}
        actions={
          <Btn size="sm" onClick={exportCsv}>
            Export CSV
          </Btn>
        }
      />
      <div className="filterbar">
        <label>
          Search
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={() => {
              if (query !== q) set('q', query);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                set('q', query);
                e.currentTarget.blur();
              }
            }}
            placeholder="Id or title"
          />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="all">All</option>
            <option value="open">Active</option>
            {STATUS_ORDER.map((s: Status) => (
              <option key={s} value={s}>
                {STATUS_INFO[s].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select value={type} onChange={(e) => set('type', e.target.value)}>
            <option value="all">All</option>
            {INCIDENT_TYPES.map((t: IncidentType) => (
              <option key={t} value={t}>
                {TYPES[t].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Severity
          <select value={sev} onChange={(e) => set('sev', e.target.value)}>
            <option value="all">All</option>
            {([1, 2, 3, 4] as Severity[]).map((s) => (
              <option key={s} value={s}>
                {sevLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Site
          <select value={site} onChange={(e) => set('site', e.target.value)}>
            <option value="all">All sites</option>
            {Object.entries(SITES).map(([code, s]) => (
              <option key={code} value={code}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <span className="filterbar-count" data-testid="incident-count">
          {rows.length} shown
        </span>
      </div>
      {rows.length ? (
        <>
          <div
            className="tablewrap rl-incidents-table"
            role="region"
            tabIndex={0}
            aria-label="Incident register table"
          >
            <table className="tbl tbl-incidents">
              <thead>
                <tr>
                  <th scope="col">Sev</th>
                  <th scope="col">Incident</th>
                  <th scope="col">Sites</th>
                  <th scope="col">Detected</th>
                  <th scope="col" className="num">
                    Acknowledge
                  </th>
                  <th scope="col" className="num">
                    Resolve
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">HIPAA</th>
                  <th scope="col">Postmortem</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => {
                  const ack = ackResult(i);
                  const res = resolveResult(i);
                  const a = data.assessments.find((x) => x.incidentId === i.id);
                  const d = a ? determine(a) : null;
                  const pm = data.postmortems.find((p) => p.incidentId === i.id);
                  return (
                    <tr key={i.id}>
                      <td>
                        <SevBadge sev={i.severity} size="sm" />
                      </td>
                      <td>
                        <Link to={`/incidents/${i.id}`} className="rowlink">
                          <span className="muted">{i.id}</span> {i.title}
                        </Link>
                        <span className="sub">{TYPES[i.type].label}</span>
                      </td>
                      <td>{siteNames(i.sites)}</td>
                      <td className="nowrap">{formatStamp(i.detectedAt)}</td>
                      <td className={`num ${ack.met ? '' : 'missed'}`}>{formatDuration(ack.minutes ?? 0)}</td>
                      <td className={`num ${res.met === false ? 'missed' : ''}`}>
                        {res.minutes === null ? 'Open' : formatDuration(res.minutes)}
                      </td>
                      <td>{STATUS_INFO[i.status].label}</td>
                      <td>
                        {d
                          ? d.reportable === true
                            ? d.kind === 'presumed-breach'
                              ? 'Presumed breach'
                              : 'Breach'
                            : d.reportable === false
                              ? 'No notice'
                              : 'Open'
                          : ''}
                      </td>
                      <td>{pm ? (pm.state === 'published' ? 'Published' : 'Draft') : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="rl-archive-list" aria-label="Incident register">
            {rows.map((i) => {
              const ack = ackResult(i);
              const res = resolveResult(i);
              const a = data.assessments.find((x) => x.incidentId === i.id);
              const d = a ? determine(a) : null;
              const pm = data.postmortems.find((p) => p.incidentId === i.id);
              return (
                <li key={i.id} className="rl-archive-entry">
                  <div className="rl-archive-meta">
                    <SevBadge sev={i.severity} size="sm" />
                    <span>{i.id}</span>
                    <span>{STATUS_INFO[i.status].label}</span>
                  </div>
                  <Link className="rl-archive-title" to={`/incidents/${i.id}`}>
                    {i.title}
                    <span aria-hidden="true">↗</span>
                  </Link>
                  <p>
                    {TYPES[i.type].label} · {siteNames(i.sites)}
                  </p>
                  <dl>
                    <div>
                      <dt>Detected</dt>
                      <dd>{formatStamp(i.detectedAt)}</dd>
                    </div>
                    <div>
                      <dt>HIPAA</dt>
                      <dd>
                        {d
                          ? d.reportable === true
                            ? d.kind === 'presumed-breach'
                              ? 'Presumed breach'
                              : 'Breach'
                            : d.reportable === false
                              ? 'No notice'
                              : 'Open'
                          : 'Not recorded'}
                      </dd>
                    </div>
                    <div>
                      <dt>Acknowledge</dt>
                      <dd className={ack.met ? '' : 'missed'}>{formatDuration(ack.minutes ?? 0)}</dd>
                    </div>
                    <div>
                      <dt>Resolve</dt>
                      <dd className={res.met === false ? 'missed' : ''}>
                        {res.minutes === null ? 'Open' : formatDuration(res.minutes)}
                      </dd>
                    </div>
                    <div>
                      <dt>Postmortem</dt>
                      <dd>{pm ? (pm.state === 'published' ? 'Published' : 'Draft') : 'Not recorded'}</dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <Empty title="No incidents match">
          <p>Clear a filter to see more.</p>
        </Empty>
      )}
    </div>
  );
}
