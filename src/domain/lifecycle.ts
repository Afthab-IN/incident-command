import { ROLE_INFO, STATUS_INFO, STATUS_ORDER } from './catalog';
import { SEVERITY_LEVELS } from './severity';
import type { Incident, Role, Status } from './types';

export type Permission =
  | 'set-severity'
  | 'assign-roles'
  | 'change-status'
  | 'post-update'
  | 'add-timeline'
  | 'check-runbook'
  | 'edit-breach'
  | 'sign-breach'
  | 'edit-postmortem'
  | 'publish-postmortem'
  | 'manage-actions';

const GRANTS: Record<Role, readonly Permission[]> = {
  ic: [
    'set-severity',
    'assign-roles',
    'change-status',
    'post-update',
    'add-timeline',
    'check-runbook',
    'edit-breach',
    'sign-breach',
    'edit-postmortem',
    'publish-postmortem',
    'manage-actions',
  ],
  comms: ['post-update', 'add-timeline', 'edit-breach', 'edit-postmortem', 'manage-actions'],
  ops: ['add-timeline', 'check-runbook', 'edit-postmortem', 'manage-actions'],
  scribe: ['add-timeline', 'check-runbook', 'edit-breach', 'edit-postmortem', 'manage-actions'],
};

export function can(role: Role, p: Permission): boolean {
  return GRANTS[role].includes(p);
}

/** The roles that hold a permission, for "ask the Incident Commander" messages. */
export function whoCan(p: Permission): string {
  const roles = (Object.keys(GRANTS) as Role[]).filter((r) => GRANTS[r].includes(p));
  return roles.map((r) => ROLE_INFO[r].label).join(' or ');
}

/**
 * Allowed status moves. Forward moves may skip steps. Going back is allowed for a regression
 * (mitigated to investigating) or a reopen (resolved to investigating). Closed is final.
 */
export function allowedNext(from: Status): Status[] {
  switch (from) {
    case 'investigating':
      return ['identified', 'mitigated', 'resolved'];
    case 'identified':
      return ['investigating', 'mitigated', 'resolved'];
    case 'mitigated':
      return ['investigating', 'resolved'];
    case 'resolved':
      return ['investigating', 'closed'];
    case 'closed':
      return [];
  }
}

export interface StatusChange {
  ok: boolean;
  error?: string;
  patch?: Partial<Incident>;
  text?: string;
}

export interface CloseContext {
  postmortemPublished: boolean;
}

export function changeStatus(i: Incident, to: Status, at: string, ctx: CloseContext): StatusChange {
  if (!allowedNext(i.status).includes(to)) {
    return {
      ok: false,
      error: `Cannot move from ${STATUS_INFO[i.status].label} to ${STATUS_INFO[to].label}.`,
    };
  }
  if (to === 'closed' && SEVERITY_LEVELS[i.severity].postmortem === 'required' && !ctx.postmortemPublished) {
    return {
      ok: false,
      error: `SEV${i.severity} incidents need a published postmortem before they can be closed.`,
    };
  }
  const patch: Partial<Incident> = { status: to };
  const back = STATUS_ORDER.indexOf(to) < STATUS_ORDER.indexOf(i.status);
  if (to === 'mitigated' || (to === 'resolved' && !i.mitigatedAt)) patch.mitigatedAt = at;
  if (to === 'resolved') patch.resolvedAt = at;
  if (to === 'closed') patch.closedAt = at;
  if (back) {
    patch.resolvedAt = null;
    if (to === 'investigating') patch.mitigatedAt = null;
  }
  const text = back
    ? `Status back to ${STATUS_INFO[to].label} (${i.status === 'resolved' ? 'reopened' : 'regression'})`
    : `Status ${STATUS_INFO[i.status].label} to ${STATUS_INFO[to].label}`;
  return { ok: true, patch, text };
}

export function isActive(i: Pick<Incident, 'status'>): boolean {
  return i.status !== 'resolved' && i.status !== 'closed';
}
