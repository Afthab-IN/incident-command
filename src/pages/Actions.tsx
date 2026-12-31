import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { daysOverdue, isOpen, isOverdue, stats, workOrder } from '../domain/actions';
import { ACTION_CATEGORIES } from '../domain/catalog';
import { toCsv } from '../domain/csv';
import { formatDate, localDate } from '../domain/time';
import type { ActionItem, ActionStatus } from '../domain/types';
import { PEOPLE } from '../data/people';
import { setActionStatus, updateAction } from '../data/repo';
import { download, useTitle, useToday } from '../app/hooks';
import { useStore } from '../app/store';
import { Btn, Empty, Field, Modal, PageHead, Stat } from '../ui/kit';

const VIEWS = [
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'closed', label: 'Closed' },
  { id: 'all', label: 'All' },
];

const STATUS_LABEL: Record<ActionStatus, string> = {
  open: 'Open',
  'in-progress': 'In progress',
  done: 'Done',
  'wont-do': "Won't do",
};

export default function Actions() {
  useTitle('Action items');
  const { data, run, name } = useStore();
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'open';
  const owner = params.get('owner') ?? 'all';
  const [wontDo, setWontDo] = useState<ActionItem | null>(null);
  const [reason, setReason] = useState('');
  const s = stats(data.actions, today);

  const rows = useMemo(
    () =>
      data.actions
        .filter(
          (a) =>
            (view === 'all' ||
              (view === 'open' ? isOpen(a) : view === 'overdue' ? isOverdue(a, today) : !isOpen(a))) &&
            (owner === 'all' || a.owner === owner),
        )
        .sort(workOrder(today)),
    [data.actions, view, owner, today],
  );
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next, { replace: true });
  };

  const changeStatus = (a: ActionItem, to: ActionStatus) => {
    if (to === 'wont-do') {
      setReason('');
      setWontDo(a);
      return;
    }
    void run(
      (db, ac) => setActionStatus(db, a.id, to, '', ac),
      `${a.id} is now ${STATUS_LABEL[to].toLowerCase()}.`,
    );
  };

  const exportCsv = () =>
    download(
      'cedarline-action-items.csv',
      'text/csv',
      toCsv([
        [
          'id',
          'incident',
          'title',
          'owner',
          'priority',
          'type',
          'due',
          'status',
          'created_at',
          'closed_at',
          'note',
        ],
        ...rows.map((a) => [
          a.id,
          a.incidentId,
          a.title,
          name(a.owner),
          a.priority,
          ACTION_CATEGORIES[a.category],
          a.due,
          a.status,
          a.createdAt,
          a.closedAt ?? '',
          a.note,
        ]),
      ]),
    );

  return (
    <div className="page">
      <PageHead
        title="Action items"
        sub="Follow-ups from postmortems, tracked to closure. An action without an owner and a date is a wish."
        actions={
          <Btn size="sm" onClick={exportCsv}>
            Export CSV
          </Btn>
        }
      />
      <div className="statrow">
        <Stat label="Open" value={s.open} testId="actions-open" />
        <Stat
          label="Overdue"
          value={s.overdue}
          tone={s.overdue ? 'alert' : undefined}
          testId="actions-overdue"
        />
        <Stat
          label="Closed on time"
          value={s.onTimePct === null ? 'n/a' : `${s.onTimePct}%`}
          sub={`of ${s.done} done`}
        />
        <Stat
          label="Mean days to close"
          value={s.meanDaysToClose === null ? 'n/a' : Math.round(s.meanDaysToClose)}
        />
      </div>
      <div className="filterbar">
        <div className="filters" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              className={view === v.id ? 'on' : ''}
              onClick={() => set('view', v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <label>
          Owner
          <select value={owner} onChange={(e) => set('owner', e.target.value)}>
            <option value="all">Everyone</option>
            {PEOPLE.filter((p) => data.actions.some((a) => a.owner === p.id)).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <span className="filterbar-count">{rows.length} shown</span>
      </div>
      {rows.length ? (
        <div className="tablewrap rl-record-wrap" role="region" tabIndex={0} aria-label="Action items table">
          <table className="tbl rl-record-table" role="table" data-testid="actions-table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  Action
                </th>
                <th scope="col" role="columnheader">
                  Incident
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
              {rows.map((a) => (
                <tr
                  role="row"
                  key={a.id}
                  className={isOverdue(a, today) ? 'is-overdue' : ''}
                  data-testid={`action-${a.id}`}
                >
                  <td role="cell" className="rl-record-primary">
                    <span className="muted">{a.id}</span> {a.title} <span className="tag">{a.priority}</span>{' '}
                    <span className="tag">{ACTION_CATEGORIES[a.category]}</span>
                    {a.note ? <span className="sub">{a.note}</span> : null}
                  </td>
                  <td role="cell" className="nowrap">
                    <span className="rl-record-label" aria-hidden="true">
                      Incident
                    </span>
                    <Link to={`/incidents/${a.incidentId}?tab=postmortem`}>{a.incidentId}</Link>
                  </td>
                  <td role="cell">
                    <span className="rl-record-label" aria-hidden="true">
                      Owner
                    </span>
                    {isOpen(a) ? (
                      <select
                        aria-label={`Owner of ${a.id}`}
                        value={a.owner}
                        onChange={(e) =>
                          void run(
                            (db, ac) => updateAction(db, a.id, { owner: e.target.value }, ac),
                            `${a.id} reassigned.`,
                          )
                        }
                      >
                        {PEOPLE.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      name(a.owner)
                    )}
                  </td>
                  <td role="cell" className="nowrap">
                    <span className="rl-record-label" aria-hidden="true">
                      Due
                    </span>
                    {formatDate(a.due)}
                    {isOverdue(a, today) ? (
                      <span className="overdue-tag">{daysOverdue(a, today)}d overdue</span>
                    ) : null}
                  </td>
                  <td role="cell">
                    <span className="rl-record-label" aria-hidden="true">
                      Status
                    </span>
                    {isOpen(a) ? (
                      <select
                        aria-label={`Status of ${a.id}`}
                        value={a.status}
                        onChange={(e) => changeStatus(a, e.target.value as ActionStatus)}
                      >
                        {(Object.keys(STATUS_LABEL) as ActionStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABEL[st]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span>
                        {STATUS_LABEL[a.status]} {a.closedAt ? formatDate(localDate(a.closedAt)) : ''}{' '}
                        <Btn size="sm" kind="quiet" onClick={() => changeStatus(a, 'open')}>
                          Reopen
                        </Btn>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={view === 'overdue' ? 'Nothing overdue' : 'No action items in this view'}>
          <p>Action items are created from an incident's postmortem tab.</p>
        </Empty>
      )}
      <Modal
        open={wontDo !== null}
        title={`Close ${wontDo?.id ?? ''} as won't do`}
        onClose={() => setWontDo(null)}
      >
        <p>{wontDo?.title}</p>
        <Field label="Reason (kept on the record)" htmlFor="wont-reason">
          <textarea id="wont-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="row-actions">
          <Btn
            kind="primary"
            onClick={async () => {
              if (!wontDo) return;
              const r = await run(
                (db, ac) => setActionStatus(db, wontDo.id, 'wont-do', reason, ac),
                `${wontDo.id} closed as won't do.`,
              );
              if (r) setWontDo(null);
            }}
          >
            Close as won't do
          </Btn>
          <Btn onClick={() => setWontDo(null)}>Cancel</Btn>
        </div>
      </Modal>
    </div>
  );
}
