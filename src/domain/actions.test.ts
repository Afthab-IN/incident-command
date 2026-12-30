import { describe, expect, it } from 'vitest';
import { daysOverdue, isOverdue, stats, transition, validateAction, workOrder } from './actions';
import { action } from './fixtures.test-helpers';

const local = (y: number, mo: number, d: number, h = 12) => new Date(y, mo - 1, d, h).toISOString();

describe('overdue', () => {
  it('is overdue only after the due date has ended, and only while open', () => {
    const a = action({ due: '2027-01-15' });
    expect(isOverdue(a, '2027-01-15')).toBe(false);
    expect(isOverdue(a, '2027-01-16')).toBe(true);
    expect(isOverdue({ ...a, status: 'in-progress' }, '2027-01-16')).toBe(true);
    expect(isOverdue({ ...a, status: 'done' }, '2027-01-16')).toBe(false);
    expect(isOverdue({ ...a, status: 'wont-do' }, '2027-01-16')).toBe(false);
    expect(daysOverdue(a, '2027-01-20')).toBe(5);
    expect(daysOverdue(a, '2027-01-01')).toBe(0);
  });
});

describe('validation', () => {
  const ok = {
    title: 'Alert on certificate expiry',
    owner: 'P3',
    due: '2027-01-15',
    priority: 'P2' as const,
    category: 'detect' as const,
  };

  it('accepts a complete action', () => {
    expect(validateAction(ok, '2026-12-30')).toEqual([]);
  });

  it('needs a real title, one owner and a future due date', () => {
    expect(validateAction({ ...ok, title: 'fix' }, '2026-12-30')).toHaveLength(1);
    expect(validateAction({ ...ok, owner: '' }, '2026-12-30')).toEqual(['Every action needs one owner.']);
    expect(validateAction({ ...ok, due: '2027-02-30' }, '2026-12-30')).toEqual(['Set a due date.']);
    expect(validateAction({ ...ok, due: '2026-12-01' }, '2026-12-30')).toEqual([
      'The due date is in the past.',
    ]);
  });

  it('allows a past due date when editing an existing item', () => {
    expect(validateAction({ ...ok, due: '2026-12-01' }, '2026-12-30', false)).toEqual([]);
  });
});

describe('transitions', () => {
  it('stamps the close time on done and clears it on reopen', () => {
    const a = action();
    const done = transition(a, 'done', '2027-01-10T10:00:00.000Z');
    expect(done.patch).toMatchObject({ status: 'done', closedAt: '2027-01-10T10:00:00.000Z' });
    const reopened = transition({ ...a, ...done.patch }, 'open', '2027-01-11T10:00:00.000Z');
    expect(reopened.patch).toEqual({ status: 'open', closedAt: null });
  });

  it("needs a reason to close as won't do", () => {
    expect(transition(action(), 'wont-do', 'x', 'nah').ok).toBe(false);
    const r = transition(
      action(),
      'wont-do',
      '2027-01-10T10:00:00.000Z',
      'Vendor is replacing the interface engine in Q1.',
    );
    expect(r.patch).toMatchObject({
      status: 'wont-do',
      note: 'Vendor is replacing the interface engine in Q1.',
    });
  });

  it('refuses a no-op change', () => {
    expect(transition(action({ status: 'done' }), 'done', 'x').ok).toBe(false);
  });
});

describe('closure stats', () => {
  it('counts open, overdue, on-time closure and mean days to close', () => {
    const items = [
      action({ id: 'A', due: '2026-12-20', status: 'open' }),
      action({ id: 'B', due: '2027-01-20', status: 'in-progress' }),
      action({
        id: 'C',
        due: '2026-12-10',
        status: 'done',
        createdAt: local(2026, 12, 1),
        closedAt: local(2026, 12, 9),
      }),
      action({
        id: 'D',
        due: '2026-12-10',
        status: 'done',
        createdAt: local(2026, 12, 1),
        closedAt: local(2026, 12, 15),
      }),
      action({ id: 'E', status: 'wont-do', closedAt: local(2026, 12, 5), note: 'Replaced by ACT-009' }),
    ];
    const s = stats(items, '2026-12-30');
    expect(s).toMatchObject({ total: 5, open: 2, overdue: 1, done: 2, wontDo: 1, onTimePct: 50 });
    expect(s.meanDaysToClose).toBe(11); // (8 + 14) / 2
  });

  it('treats an item closed on its due date as on time', () => {
    const s = stats(
      [
        action({
          due: '2026-12-10',
          status: 'done',
          createdAt: local(2026, 12, 1),
          closedAt: local(2026, 12, 10, 23),
        }),
      ],
      '2026-12-30',
    );
    expect(s.onTimePct).toBe(100);
  });

  it('returns nulls with nothing closed', () => {
    expect(stats([], '2026-12-30')).toMatchObject({ onTimePct: null, meanDaysToClose: null });
  });
});

describe('work order', () => {
  it('puts overdue first, then by due date and priority, closed last', () => {
    const items = [
      action({ id: 'closed', status: 'done', due: '2026-01-01' }),
      action({ id: 'later', due: '2027-02-01' }),
      action({ id: 'soon-p2', due: '2027-01-05', priority: 'P2' }),
      action({ id: 'soon-p1', due: '2027-01-05', priority: 'P1' }),
      action({ id: 'overdue', due: '2026-12-20' }),
    ];
    expect(items.sort(workOrder('2026-12-30')).map((a) => a.id)).toEqual([
      'overdue',
      'soon-p1',
      'soon-p2',
      'later',
      'closed',
    ]);
  });
});
