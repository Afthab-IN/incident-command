import { describe, expect, it } from 'vitest';
import {
  ackResult,
  classify,
  defaultMatrix,
  EMPTY_MATRIX,
  nextUpdateDue,
  resolveResult,
  SEVERITY_LEVELS,
} from './severity';
import type { Incident, SeverityInput, TimelineEvent } from './types';

const m = (over: Partial<SeverityInput>): SeverityInput => ({ ...EMPTY_MATRIX, ...over });

describe('severity matrix', () => {
  it('is SEV1 when care stops at more than one clinic', () => {
    expect(classify(m({ care: 'stopped-many' })).level).toBe(1);
  });

  it('is SEV1 for an active threat even before care is affected', () => {
    expect(classify(m({ activeThreat: true })).level).toBe(1);
    expect(classify(m({ spread: 'multi' })).level).toBe(1);
  });

  it('uses 500 records as the line between SEV1 and SEV2 for confirmed PHI exposure', () => {
    expect(classify(m({ phi: 'confirmed', records: 500 })).level).toBe(1);
    expect(classify(m({ phi: 'confirmed', records: 499 })).level).toBe(2);
  });

  it('treats a large possible exposure as SEV2 and a small one as SEV3', () => {
    expect(classify(m({ phi: 'possible', records: 1200 })).level).toBe(2);
    expect(classify(m({ phi: 'possible', records: 3 })).level).toBe(3);
  });

  it('is SEV2 when one clinic stops or a core system is down', () => {
    expect(classify(m({ care: 'stopped-one' })).level).toBe(2);
    expect(classify(m({ coreSystemDown: true, spread: 'site' })).level).toBe(2);
  });

  it('is SEV3 for degraded care or a single affected account', () => {
    expect(classify(m({ care: 'degraded', spread: 'site' })).level).toBe(3);
    expect(classify(m({ spread: 'single' })).level).toBe(3);
  });

  it('is SEV4 when nothing touches care or PHI', () => {
    const c = classify(m({ spread: 'site' }));
    expect(c.level).toBe(4);
    expect(c.reasons).toEqual([{ level: 4, text: 'No impact on patient care or PHI' }]);
  });

  it('keeps every matching reason, most severe first', () => {
    const c = classify(m({ care: 'stopped-one', phi: 'confirmed', records: 900, coreSystemDown: true }));
    expect(c.level).toBe(1);
    expect(c.reasons.map((r) => r.level)).toEqual([1, 2, 2]);
  });

  it('does not add "one device" once a stronger reason exists', () => {
    const c = classify(m({ spread: 'single', phi: 'possible', records: 2 }));
    expect(c.reasons.map((r) => r.text)).toEqual(['Possible PHI exposure (under 500 records)']);
  });

  it('suggests a starting severity per incident type', () => {
    expect(classify(defaultMatrix('ransomware')).level).toBe(1);
    expect(classify(defaultMatrix('ehr-outage')).level).toBe(2);
    expect(classify(defaultMatrix('misdirected-phi')).level).toBe(2);
    expect(classify(defaultMatrix('lost-device')).level).toBe(3);
  });

  it('has tighter targets at higher severity', () => {
    for (const k of [1, 2, 3] as const) {
      const a = SEVERITY_LEVELS[k];
      const b = SEVERITY_LEVELS[(k + 1) as 2 | 3 | 4];
      expect(a.ackTargetMin).toBeLessThan(b.ackTargetMin);
      expect(a.updateEveryMin).toBeLessThanOrEqual(b.updateEveryMin);
      expect(a.resolveTargetMin).toBeLessThan(b.resolveTargetMin);
    }
  });
});

describe('response targets', () => {
  const inc = {
    severity: 1 as const,
    detectedAt: '2026-12-30T09:00:00Z',
    declaredAt: '2026-12-30T09:15:00Z',
  };

  it('meets the acknowledge target exactly on the line', () => {
    expect(ackResult(inc)).toEqual({ minutes: 15, target: 15, met: true });
    expect(ackResult({ ...inc, declaredAt: '2026-12-30T09:16:00Z' }).met).toBe(false);
  });

  it('has no resolve time while open', () => {
    expect(resolveResult({ ...inc, resolvedAt: null })).toEqual({ minutes: null, target: 240, met: null });
    expect(resolveResult({ ...inc, resolvedAt: '2026-12-30T13:01:00Z' }).met).toBe(false);
  });
});

describe('stakeholder update cadence', () => {
  const incident = {
    id: 'INC-9',
    severity: 2 as const,
    status: 'investigating' as const,
    declaredAt: '2026-12-30T09:00:00Z',
  } satisfies Pick<Incident, 'id' | 'severity' | 'status' | 'declaredAt'>;
  const upd = (loggedAt: string, incidentId = 'INC-9'): TimelineEvent => ({
    id: loggedAt,
    incidentId,
    at: loggedAt,
    loggedAt,
    kind: 'update',
    text: 'x',
    by: 'P1',
    role: 'comms',
  });

  it('starts the clock at declaration', () => {
    const r = nextUpdateDue(incident, [], Date.parse('2026-12-30T09:30:00Z'));
    expect(new Date(r.dueAt!).toISOString()).toBe('2026-12-30T10:00:00.000Z');
    expect(r.overdue).toBe(false);
  });

  it('restarts with the latest update from this incident only', () => {
    const events = [
      upd('2026-12-30T09:40:00Z'),
      upd('2026-12-30T09:20:00Z'),
      upd('2026-12-30T11:00:00Z', 'INC-8'),
    ];
    const r = nextUpdateDue(incident, events, Date.parse('2026-12-30T10:30:00Z'));
    expect(r.lastAt).toBe('2026-12-30T09:40:00Z');
    expect(new Date(r.dueAt!).toISOString()).toBe('2026-12-30T10:40:00.000Z');
  });

  it('goes overdue after the cadence passes', () => {
    expect(nextUpdateDue(incident, [], Date.parse('2026-12-30T10:00:01Z')).overdue).toBe(true);
  });

  it('stops once resolved', () => {
    const r = nextUpdateDue({ ...incident, status: 'resolved' }, [], Date.parse('2026-12-31T00:00:00Z'));
    expect(r.dueAt).toBeNull();
    expect(r.overdue).toBe(false);
  });
});
