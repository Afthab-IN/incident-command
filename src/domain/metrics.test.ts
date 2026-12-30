import { describe, expect, it } from 'vitest';
import { incident } from './fixtures.test-helpers';
import { bySeverity, mean, median, monthly, summarize, within } from './metrics';

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 1, h, m)).toISOString();

describe('mean and median', () => {
  it('handle empty, odd and even lists', () => {
    expect(mean([])).toBeNull();
    expect(median([])).toBeNull();
    expect(mean([10, 20, 60])).toBe(30);
    expect(median([60, 10, 20])).toBe(20);
    expect(median([10, 20, 30, 100])).toBe(25);
  });
});

describe('MTTA and MTTR', () => {
  const list = [
    incident({ id: 'A', severity: 1, detectedAt: at(9), declaredAt: at(9, 10), resolvedAt: at(12) }),
    incident({ id: 'B', severity: 1, detectedAt: at(9), declaredAt: at(9, 30), resolvedAt: at(14) }),
    incident({
      id: 'C',
      severity: 2,
      detectedAt: at(9),
      declaredAt: at(9, 5),
      resolvedAt: null,
      status: 'mitigated',
    }),
  ];

  it('averages detection to declaration for every declared incident', () => {
    const s = summarize(list);
    expect(s.count).toBe(3);
    expect(s.mttaMin).toBe(15);
    expect(s.medianTtaMin).toBe(10);
  });

  it('averages detection to resolution over resolved incidents only', () => {
    const s = summarize(list);
    expect(s.resolved).toBe(2);
    expect(s.mttrMin).toBe(240); // (180 + 300) / 2
  });

  it('scores each incident against its own severity targets', () => {
    const s = summarize(list);
    // A: 10 min vs 15 met; B: 30 min vs 15 missed; C: 5 min vs 30 met
    expect(s.ackMetPct).toBe(67);
    // A: 180 vs 240 met; B: 300 vs 240 missed
    expect(s.resolveMetPct).toBe(50);
  });

  it('returns nulls, not zeros, when there is nothing to measure', () => {
    const s = summarize([]);
    expect(s).toMatchObject({ count: 0, mttaMin: null, mttrMin: null, ackMetPct: null, resolveMetPct: null });
  });

  it('ignores data-entry errors where declaration precedes detection', () => {
    const s = summarize([incident({ detectedAt: at(10), declaredAt: at(9) })]);
    expect(s.mttaMin).toBeNull();
  });

  it('splits by severity', () => {
    const b = bySeverity(list);
    expect(b[1].count).toBe(2);
    expect(b[2].mttrMin).toBeNull();
    expect(b[3].count).toBe(0);
  });
});

describe('windows and months', () => {
  const now = Date.UTC(2026, 11, 30, 12);

  it('keeps incidents detected within the window', () => {
    const list = [
      incident({ id: 'in', detectedAt: new Date(now - 5 * 86_400_000).toISOString() }),
      incident({ id: 'out', detectedAt: new Date(now - 100 * 86_400_000).toISOString() }),
      incident({ id: 'future', detectedAt: new Date(now + 86_400_000).toISOString() }),
    ];
    expect(within(list, 90, now).map((i) => i.id)).toEqual(['in']);
  });

  it('returns every month in range, including empty ones, oldest first', () => {
    const list = [
      incident({ id: 'dec', detectedAt: '2026-12-10T15:00:00.000Z', declaredAt: '2026-12-10T15:20:00.000Z' }),
      incident({ id: 'oct', detectedAt: '2026-10-10T15:00:00.000Z', declaredAt: '2026-10-10T15:04:00.000Z' }),
    ];
    const m = monthly(list, 3, now);
    expect(m.map((b) => b.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(m.map((b) => b.count)).toEqual([1, 0, 1]);
    expect(m[0]?.mttaMin).toBe(4);
    expect(m[1]?.mttaMin).toBeNull();
  });

  it('crosses a year boundary', () => {
    const m = monthly([], 3, Date.UTC(2027, 0, 15, 12));
    expect(m.map((b) => b.month)).toEqual(['2026-11', '2026-12', '2027-01']);
  });
});
