import { daysBetween, isDateString, localDate, type DateString } from './time';
import type { ActionItem, ActionStatus } from './types';

export const OPEN_STATES: readonly ActionStatus[] = ['open', 'in-progress'];

export function isOpen(a: Pick<ActionItem, 'status'>): boolean {
  return OPEN_STATES.includes(a.status);
}

/** Overdue: still open after the end of its due date. */
export function isOverdue(a: Pick<ActionItem, 'status' | 'due'>, today: DateString): boolean {
  return isOpen(a) && today > a.due;
}

export interface NewActionInput {
  title: string;
  owner: string;
  due: string;
  priority: ActionItem['priority'];
  category: ActionItem['category'];
}

/** Validation for a new or edited action item. Returns a list of problems, empty when valid. */
export function validateAction(input: NewActionInput, today: DateString, isNew = true): string[] {
  const errs: string[] = [];
  if (input.title.trim().length < 8) errs.push('Describe the action in at least 8 characters.');
  if (!input.owner) errs.push('Every action needs one owner.');
  if (!isDateString(input.due)) errs.push('Set a due date.');
  else if (isNew && input.due < today) errs.push('The due date is in the past.');
  return errs;
}

export interface TransitionResult {
  ok: boolean;
  error?: string;
  patch?: Partial<ActionItem>;
}

/**
 * Status changes. Closing as "won't do" needs a reason, so the postmortem record shows why a fix
 * was dropped. Reopening clears the close time.
 */
export function transition(a: ActionItem, to: ActionStatus, at: string, note = ''): TransitionResult {
  if (a.status === to) return { ok: false, error: `Already ${to}.` };
  if (to === 'wont-do' && note.trim().length < 10) {
    return { ok: false, error: "Give a reason of at least 10 characters for closing as won't do." };
  }
  if (to === 'done' || to === 'wont-do') {
    return { ok: true, patch: { status: to, closedAt: at, note: note.trim() || a.note } };
  }
  return { ok: true, patch: { status: to, closedAt: null } };
}

export interface ActionStats {
  total: number;
  open: number;
  overdue: number;
  done: number;
  wontDo: number;
  /** Of items closed as done, the share closed on or before their due date. */
  onTimePct: number | null;
  /** Mean days from creation to done. */
  meanDaysToClose: number | null;
}

export function stats(items: ActionItem[], today: DateString): ActionStats {
  const done = items.filter((a) => a.status === 'done' && a.closedAt);
  const onTime = done.filter((a) => localDate(a.closedAt!) <= a.due).length;
  const days = done.map((a) => daysBetween(localDate(a.createdAt), localDate(a.closedAt!)));
  return {
    total: items.length,
    open: items.filter(isOpen).length,
    overdue: items.filter((a) => isOverdue(a, today)).length,
    done: done.length,
    wontDo: items.filter((a) => a.status === 'wont-do').length,
    onTimePct: done.length ? Math.round((onTime / done.length) * 100) : null,
    meanDaysToClose: days.length ? days.reduce((s, d) => s + d, 0) / days.length : null,
  };
}

/** Sort for work queues: overdue first, then by due date, then priority. */
export function workOrder(today: DateString) {
  return (a: ActionItem, b: ActionItem): number => {
    const ao = isOpen(a) ? 0 : 1;
    const bo = isOpen(b) ? 0 : 1;
    if (ao !== bo) return ao - bo;
    const ad = isOverdue(a, today) ? 0 : 1;
    const bd = isOverdue(b, today) ? 0 : 1;
    if (ad !== bd) return ad - bd;
    return a.due.localeCompare(b.due) || a.priority.localeCompare(b.priority) || a.id.localeCompare(b.id);
  };
}

export function daysOverdue(a: ActionItem, today: DateString): number {
  return Math.max(0, daysBetween(a.due, today));
}
