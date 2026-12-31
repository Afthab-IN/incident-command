import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  allObligations,
  annualHhsDue,
  coveredEntityDiscovery,
  daysLeft,
  determine,
  NOT_LEGAL_ADVICE,
  obligations,
  type Obligation,
  statusOf,
  totalAffected,
} from '../domain/breach';
import { toCsv } from '../domain/csv';
import { can, whoCan } from '../domain/lifecycle';
import { formatDate, localDate } from '../domain/time';
import { fileAnnualReport } from '../data/repo';
import { download, useTitle, useToday } from '../app/hooks';
import { useStore } from '../app/store';
import { Btn, Digits, Empty, Field, Modal, NotLegalAdvice, PageHead } from '../ui/kit';

const RULES = [
  {
    who: 'Individuals',
    when: 'Without unreasonable delay, no later than 60 calendar days after discovery',
    cite: '164.404',
  },
  {
    who: 'Media',
    when: 'More than 500 residents of one state: prominent media serving that state, same 60 days',
    cite: '164.406',
  },
  { who: 'HHS, 500 or more', when: 'At the same time as the notice to individuals', cite: '164.408(b)' },
  {
    who: 'HHS, fewer than 500',
    when: 'Log it. Report within 60 days after the end of the calendar year of discovery',
    cite: '164.408(c)',
  },
  {
    who: 'Business associate',
    when: 'Tell the covered entity without unreasonable delay, no later than 60 days after its discovery',
    cite: '164.410',
  },
];

export default function Breach() {
  useTitle('Breach clock');
  const { data, role, run, name } = useStore();
  const today = useToday();
  const [filing, setFiling] = useState<number | null>(null);
  const [filedOn, setFiledOn] = useState(today);

  const rows = data.assessments
    .map((a) => {
      const inc = data.incidents.find((i) => i.id === a.incidentId)!;
      return { a, inc, d: determine(a), o: obligations(a, today) };
    })
    .filter((r) => r.inc)
    .sort((x, y) => y.inc.detectedAt.localeCompare(x.inc.detectedAt));

  // One card per notice owed. Annual HHS reports are a single filing per year, so those share a card.
  const cards = new Map<string, { ob: Obligation; incs: string[]; link: string }>();
  for (const r of rows) {
    for (const ob of allObligations(r.o)) {
      if (ob.status !== 'open' && ob.status !== 'overdue') continue;
      const annual = ob.key === 'hhs' && r.o.hhs?.route === 'annual';
      const key = annual ? `annual-${ob.due}` : `${r.inc.id}-${ob.key}`;
      const card = cards.get(key);
      if (card) card.incs.push(r.inc.id);
      else
        cards.set(key, {
          ob,
          incs: [r.inc.id],
          link: annual ? '#annual-h' : `/incidents/${r.inc.id}?tab=breach`,
        });
    }
  }
  const running = [...cards.entries()].sort((x, y) => x[1].ob.due.localeCompare(y[1].ob.due));

  // Under-500 breaches grouped by the calendar year Cedarline discovered them.
  const years = new Map<number, typeof rows>();
  for (const r of rows) {
    if (r.o.hhs?.route !== 'annual' || !r.o.discoveredOn) continue;
    const y = Number(r.o.discoveredOn.slice(0, 4));
    years.set(y, [...(years.get(y) ?? []), r]);
  }
  const yearList = [...years.entries()].sort((a, b) => b[0] - a[0]);

  const exportCsv = () => {
    download(
      'cedarline-breach-register.csv',
      'text/csv',
      toCsv([
        [
          'incident',
          'title',
          'discovered_on',
          'determination',
          'individuals',
          'hhs_route',
          'individuals_due',
          'individuals_sent',
          'hhs_due',
          'hhs_sent',
          'signed_by',
          'signed_at',
        ],
        ...rows.map((r) => [
          r.inc.id,
          r.inc.title,
          coveredEntityDiscovery(r.a).on ?? '',
          r.d.kind,
          totalAffected(r.a),
          r.o.hhs?.route ?? '',
          r.o.individuals?.due ?? '',
          r.a.sentIndividuals ?? '',
          r.o.hhs?.due ?? '',
          r.a.sentHhs ?? '',
          name(r.a.signedBy),
          r.a.signedAt ?? '',
        ]),
      ]),
    );
  };

  return (
    <div className="page breachpage">
      <PageHead
        title="HIPAA breach clock"
        sub="Every breach assessment, every notice owed, and the annual report to HHS. Deadlines count calendar days, weekends included."
        actions={
          <Btn size="sm" onClick={exportCsv}>
            Export register CSV
          </Btn>
        }
      />
      <section aria-labelledby="run-h">
        <h2 id="run-h">Clocks running</h2>
        {running.length ? (
          <ul className="bigclocks">
            {running.map(([key, { ob, incs, link }]) => {
              const left = daysLeft(ob.due, today);
              const body = (
                <>
                  <span className="bigclocks-n">
                    <Digits text={String(Math.abs(left))} />
                  </span>
                  <span className="bigclocks-unit">
                    {left < 0 ? 'days overdue' : left === 1 ? 'day left' : 'days left'}
                  </span>
                  <span className="bigclocks-what">{ob.label}</span>
                  <span className="bigclocks-inc">
                    {incs.join(', ')} | due {formatDate(ob.due)} | {ob.cite}
                  </span>
                </>
              );
              return (
                <li
                  key={key}
                  className={ob.status === 'overdue' ? 'is-overdue' : left <= 14 ? 'is-soon' : ''}
                >
                  {link.startsWith('#') ? <a href={link}>{body}</a> : <Link to={link}>{body}</Link>}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title="No clocks running">
            <p>Every notice owed has been sent.</p>
          </Empty>
        )}
      </section>

      <details className="rl-notice-rules">
        <summary>Notification rules and deadlines</summary>
        <section className="rules" aria-labelledby="rules-h">
          <h2 id="rules-h" className="sr-only">
            Notice rules
          </h2>
          <ul>
            {RULES.map((r) => (
              <li key={r.cite}>
                <strong>{r.who}</strong>
                <span>{r.when}</span>
                <span className="muted">45 CFR {r.cite}</span>
              </li>
            ))}
          </ul>
        </section>
      </details>

      <section aria-labelledby="annual-h">
        <h2 id="annual-h">Annual HHS log (breaches under 500)</h2>
        {yearList.length ? (
          yearList.map(([year, list]) => {
            const due = annualHhsDue(`${year}-01-01`);
            const open = list.filter((r) => !r.a.sentHhs);
            const st = open.length ? statusOf(due, null, today) : 'met';
            const left = daysLeft(due, today);
            return (
              <div key={year} className={`annual annual-${st}`} data-testid={`annual-${year}`}>
                <div className="annual-head">
                  <h3>{year} breaches</h3>
                  <p>
                    Due {formatDate(due)}.{' '}
                    {open.length ? (
                      <strong>
                        {left >= 0
                          ? `${left} days left, ${open.length} still to report.`
                          : `${-left} days overdue.`}
                      </strong>
                    ) : (
                      'Reported.'
                    )}
                  </p>
                  {open.length ? (
                    <Btn
                      size="sm"
                      kind="primary"
                      disabled={!can(role, 'sign-breach')}
                      title={can(role, 'sign-breach') ? '' : `Only the ${whoCan('sign-breach')} can file`}
                      onClick={() => {
                        setFiledOn(today);
                        setFiling(year);
                      }}
                    >
                      Record {year} report filed
                    </Btn>
                  ) : null}
                </div>
                <div
                  className="tablewrap rl-record-wrap"
                  role="region"
                  tabIndex={0}
                  aria-label={`Annual breach report records for ${year}`}
                >
                  <table className="tbl tbl-compact rl-record-table" role="table">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">
                          Incident
                        </th>
                        <th scope="col" role="columnheader">
                          Discovered
                        </th>
                        <th scope="col" role="columnheader" className="num">
                          Individuals
                        </th>
                        <th scope="col" role="columnheader">
                          Individuals notified
                        </th>
                        <th scope="col" role="columnheader">
                          Reported to HHS
                        </th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {list.map(({ inc, a, o }) => (
                        <tr role="row" key={inc.id}>
                          <td role="cell" className="rl-record-primary">
                            <Link to={`/incidents/${inc.id}?tab=breach`}>
                              <span>{inc.id}</span> {inc.title}
                            </Link>
                          </td>
                          <td role="cell" className="nowrap">
                            <span className="rl-record-label" aria-hidden="true">
                              Discovered
                            </span>
                            {formatDate(o.discoveredOn)}
                          </td>
                          <td role="cell" className="num">
                            <span className="rl-record-label" aria-hidden="true">
                              Individuals
                            </span>
                            {totalAffected(a)}
                          </td>
                          <td role="cell">
                            <span className="rl-record-label" aria-hidden="true">
                              Individuals notified
                            </span>
                            {a.sentIndividuals ? formatDate(a.sentIndividuals) : 'Not yet'}
                          </td>
                          <td role="cell">
                            <span className="rl-record-label" aria-hidden="true">
                              Reported to HHS
                            </span>
                            {a.sentHhs ? formatDate(a.sentHhs) : 'Not yet'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        ) : (
          <p className="muted">No breaches under 500 on record.</p>
        )}
      </section>

      <section aria-labelledby="reg-h">
        <h2 id="reg-h">All assessments</h2>
        <div
          className="tablewrap rl-record-wrap"
          role="region"
          tabIndex={0}
          aria-label="All breach assessments table"
        >
          <table className="tbl rl-record-table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  Incident
                </th>
                <th scope="col" role="columnheader">
                  Discovered
                </th>
                <th scope="col" role="columnheader">
                  Determination
                </th>
                <th scope="col" role="columnheader" className="num">
                  Individuals
                </th>
                <th scope="col" role="columnheader">
                  Signed
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map(({ inc, a, d, o }) => (
                <tr role="row" key={inc.id}>
                  <td role="cell" className="rl-record-primary">
                    <Link to={`/incidents/${inc.id}?tab=breach`}>
                      <span>{inc.id}</span> {inc.title}
                    </Link>
                  </td>
                  <td role="cell" className="nowrap">
                    <span className="rl-record-label" aria-hidden="true">
                      Discovered
                    </span>
                    {formatDate(o.discoveredOn)}
                  </td>
                  <td role="cell">
                    <span className="rl-record-label" aria-hidden="true">
                      Determination
                    </span>
                    <span
                      className={`det det-${d.reportable === true ? 'breach' : d.reportable === false ? 'clear' : 'open'}`}
                    >
                      {d.kind.replace('-', ' ')}
                    </span>
                  </td>
                  <td role="cell" className="num">
                    <span className="rl-record-label" aria-hidden="true">
                      Individuals
                    </span>
                    {totalAffected(a) || ''}
                  </td>
                  <td role="cell">
                    <span className="rl-record-label" aria-hidden="true">
                      Signed
                    </span>
                    {a.signedAt ? `${name(a.signedBy)}, ${formatDate(localDate(a.signedAt))}` : 'Not signed'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <NotLegalAdvice text={NOT_LEGAL_ADVICE} />

      <Modal
        open={filing !== null}
        title={`Record the ${filing ?? ''} annual report to HHS`}
        onClose={() => setFiling(null)}
      >
        <p>
          Marks every breach under 500 discovered in {filing} as reported to HHS through the breach portal on
          the date below, and logs it on each incident.
        </p>
        <Field label="Filed on" htmlFor="filed-on">
          <input
            id="filed-on"
            type="date"
            value={filedOn}
            max={today}
            onChange={(e) => setFiledOn(e.target.value)}
          />
        </Field>
        <div className="row-actions">
          <Btn
            kind="primary"
            onClick={async () => {
              if (filing === null) return;
              const r = await run(
                (db, a) => fileAnnualReport(db, filing, filedOn, a),
                `${filing} annual report recorded.`,
              );
              if (r) setFiling(null);
            }}
          >
            Record filing
          </Btn>
          <Btn onClick={() => setFiling(null)}>Cancel</Btn>
        </div>
      </Modal>
    </div>
  );
}
