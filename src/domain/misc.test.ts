import { describe, expect, it } from 'vitest';
import { INCIDENT_TYPES } from './catalog';
import { csvCell, toCsv } from './csv';
import { incident, nameOf } from './fixtures.test-helpers';
import { checkId, findStep, progress, RUNBOOKS } from './runbooks';
import { render, unresolvedPlaceholders } from './templates';
import {
  addDays,
  clockParts,
  daysBetween,
  endOfLocalDay,
  formatClock,
  formatDate,
  formatDuration,
  isDateString,
  localDate,
} from './time';
import type { RunbookCheck } from './types';

describe('calendar dates', () => {
  it('validates real dates only', () => {
    expect(isDateString('2028-02-29')).toBe(true);
    expect(isDateString('2027-02-29')).toBe(false);
    expect(isDateString('2026-13-01')).toBe(false);
    expect(isDateString('2026-1-01')).toBe(false);
  });

  it('adds and diffs days across DST changes and years', () => {
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09'); // US DST starts 8 March 2026
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
    expect(daysBetween('2026-12-31', '2027-03-01')).toBe(60);
  });

  it('formats dates and durations', () => {
    expect(formatDate('2027-03-01')).toBe('1 Mar 2027');
    expect(formatDate(null)).toBe('');
    expect(formatDuration(7)).toBe('7 min');
    expect(formatDuration(125)).toBe('2 h 05 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(60 * 50)).toBe('2 d 2 h');
    expect(formatDuration(-30)).toBe('30 min');
  });

  it('splits clocks for stopwatches and countdowns', () => {
    expect(clockParts(90_061_000)).toEqual({ negative: false, days: 1, hours: 1, minutes: 1, seconds: 1 });
    expect(formatClock(7_265_000)).toBe('02:01:05');
    expect(formatClock(-65_000)).toBe('-00:01:05');
    expect(formatClock(90_061_000)).toBe('1d 01:01:01');
  });

  it('ends a deadline at the last millisecond of the local day', () => {
    const end = new Date(endOfLocalDay('2027-03-01'));
    expect(localDate(end)).toBe('2027-03-01');
    expect(localDate(end.getTime() + 1)).toBe('2027-03-02');
  });
});

describe('runbooks', () => {
  it('has a runbook for every incident type, with unique step ids', () => {
    const ids = new Set<string>();
    for (const t of INCIDENT_TYPES) {
      expect(RUNBOOKS[t].steps.length).toBeGreaterThanOrEqual(7);
      for (const st of RUNBOOKS[t].steps) {
        expect(ids.has(st.id)).toBe(false);
        ids.add(st.id);
      }
      expect(RUNBOOKS[t].steps.some((st) => st.hipaa)).toBe(true);
    }
    expect(findStep('rw-isolate')?.phase).toBe('contain');
  });

  it('counts done and not-applicable steps as closed, per phase', () => {
    const c = (stepId: string, state: RunbookCheck['state'], incidentId = 'INC-1'): RunbookCheck => ({
      id: checkId(incidentId, stepId),
      stamps: {},
      incidentId,
      stepId,
      state,
      by: 'P1',
      at: '',
      note: '',
    });
    const p = progress('lost-device', 'INC-1', [
      c('ld-lock', 'done'),
      c('ld-police', 'skipped'),
      c('ld-session', 'open'),
      c('ld-wipe', 'done', 'INC-2'),
    ]);
    expect(p).toMatchObject({ total: 8, done: 1, skipped: 1, open: 6, pct: 25 });
    expect(p.byPhase.contain).toEqual({ total: 3, closed: 1 });
    expect(p.hipaaOpen).toBe(3);
  });
});

describe('status update templates', () => {
  const ctx = {
    incident: incident({ summary: 'Clinicians cannot open charts.' }),
    name: nameOf,
    nextAt: new Date(2026, 11, 1, 15, 30).getTime(),
  };

  it('fills placeholders from the incident', () => {
    const r = render('leadership', ctx);
    expect(r.subject).toBe('SEV2 INC-2026-001 INVESTIGATING: ChartWell EHR unavailable at Durham');
    expect(r.body).toContain('Commander: Teresa Okonkwo.');
    expect(r.body).toContain('Next update by 15:30.');
    expect(r.missing).toEqual([]);
  });

  it('leaves unknown values visible so they cannot be sent by accident', () => {
    const r = render('staff', { ...ctx, incident: incident({ workaround: '' }), nextAt: null });
    expect(r.missing).toEqual(['workaround', 'next']);
    expect(r.body).toContain('What to do now: [workaround]');
    expect(unresolvedPlaceholders(r.body)).toEqual(['workaround', 'next']);
  });

  it('finds the manual placeholders a template asks the writer to fill', () => {
    expect(unresolvedPlaceholders(render('partners', ctx).body)).toEqual([
      'describe, or "none at this time"',
    ]);
  });
});

describe('csv', () => {
  it('quotes and neutralises formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(null)).toBe('');
    expect(
      toCsv([
        ['id', 'n'],
        ['A', 1],
      ]),
    ).toBe('id,n\r\nA,1\r\n');
  });
});
