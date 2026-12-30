import { describe, expect, it } from 'vitest';
import { incident } from './fixtures.test-helpers';
import { allowedNext, can, changeStatus, isActive, whoCan } from './lifecycle';

const AT = '2026-12-30T15:00:00.000Z';

describe('role permissions', () => {
  it('lets only the commander set severity, change status, sign the breach determination and publish', () => {
    for (const p of [
      'set-severity',
      'change-status',
      'sign-breach',
      'publish-postmortem',
      'assign-roles',
    ] as const) {
      expect(can('ic', p)).toBe(true);
      expect(can('comms', p)).toBe(false);
      expect(can('ops', p)).toBe(false);
      expect(can('scribe', p)).toBe(false);
    }
  });

  it('lets comms post updates but not ops or the scribe', () => {
    expect(can('comms', 'post-update')).toBe(true);
    expect(can('ops', 'post-update')).toBe(false);
    expect(can('scribe', 'post-update')).toBe(false);
  });

  it('lets everyone write on the timeline', () => {
    for (const r of ['ic', 'comms', 'ops', 'scribe'] as const) expect(can(r, 'add-timeline')).toBe(true);
  });

  it('names who holds a permission', () => {
    expect(whoCan('post-update')).toBe('Incident Commander or Communications');
  });
});

describe('status changes', () => {
  it('stamps mitigation and resolution times', () => {
    const m = changeStatus(incident(), 'mitigated', AT, { postmortemPublished: false });
    expect(m.patch).toEqual({ status: 'mitigated', mitigatedAt: AT });
    const r = changeStatus(
      incident({ status: 'mitigated', mitigatedAt: '2026-12-30T14:00:00.000Z' }),
      'resolved',
      AT,
      {
        postmortemPublished: false,
      },
    );
    expect(r.patch).toEqual({ status: 'resolved', resolvedAt: AT });
  });

  it('sets mitigation when jumping straight to resolved', () => {
    const r = changeStatus(incident(), 'resolved', AT, { postmortemPublished: false });
    expect(r.patch).toEqual({ status: 'resolved', mitigatedAt: AT, resolvedAt: AT });
  });

  it('clears times on a regression or reopen and says so', () => {
    const reg = changeStatus(incident({ status: 'mitigated', mitigatedAt: AT }), 'investigating', AT, {
      postmortemPublished: false,
    });
    expect(reg.patch).toEqual({ status: 'investigating', resolvedAt: null, mitigatedAt: null });
    expect(reg.text).toMatch(/regression/);
    const reopen = changeStatus(
      incident({ status: 'resolved', mitigatedAt: AT, resolvedAt: AT }),
      'investigating',
      AT,
      {
        postmortemPublished: false,
      },
    );
    expect(reopen.text).toMatch(/reopened/);
  });

  it('refuses moves that skip resolution or leave closed', () => {
    expect(changeStatus(incident(), 'closed', AT, { postmortemPublished: true }).ok).toBe(false);
    expect(allowedNext('closed')).toEqual([]);
  });

  it('requires a published postmortem to close SEV1 and SEV2, not SEV3 and SEV4', () => {
    const r2 = incident({ status: 'resolved', severity: 2 });
    expect(changeStatus(r2, 'closed', AT, { postmortemPublished: false }).error).toMatch(
      /published postmortem/,
    );
    expect(changeStatus(r2, 'closed', AT, { postmortemPublished: true }).ok).toBe(true);
    expect(
      changeStatus(incident({ status: 'resolved', severity: 3 }), 'closed', AT, {
        postmortemPublished: false,
      }).ok,
    ).toBe(true);
  });

  it('knows which incidents are active', () => {
    expect(isActive({ status: 'mitigated' })).toBe(true);
    expect(isActive({ status: 'resolved' })).toBe(false);
  });
});
