import { describe, expect, it } from 'vitest';
import { action, event, incident, nameOf, PEOPLE, postmortem } from './fixtures.test-helpers';
import {
  addBusinessDays,
  blamelessLint,
  draftFields,
  postmortemDue,
  keyTimeline,
  newPostmortem,
  publishBlockers,
  rootCause,
  toMarkdown,
  whyDepth,
} from './postmortem';

const inc = incident({
  severity: 1,
  type: 'ransomware',
  sites: ['ROA', 'KNX'],
  detectedAt: '2026-12-01T14:00:00.000Z',
  declaredAt: '2026-12-01T14:12:00.000Z',
  mitigatedAt: '2026-12-01T16:00:00.000Z',
  resolvedAt: '2026-12-01T19:30:00.000Z',
  status: 'resolved',
  summary: 'File server encrypted.',
});

const timeline = [
  event({
    id: '1',
    kind: 'detected',
    at: '2026-12-01T14:00:00.000Z',
    text: 'EDR alert: mass file rename on ROA-FS01',
  }),
  event({ id: '2', kind: 'declared', at: '2026-12-01T14:12:00.000Z', text: 'Declared SEV1' }),
  event({ id: '3', kind: 'role', at: '2026-12-01T14:13:00.000Z', text: 'Ops assigned' }),
  event({ id: '4', kind: 'decision', at: '2026-12-01T14:20:00.000Z', text: 'Isolate Roanoke from the WAN' }),
  event({ id: '5', kind: 'note', at: '2026-12-01T14:25:00.000Z', text: 'Coffee arrived' }),
  event({
    id: '6',
    kind: 'update',
    at: '2026-12-01T14:40:00.000Z',
    loggedAt: '2026-12-01T14:40:00.000Z',
    text: 'Clinics told',
  }),
  event({
    id: '7',
    kind: 'update',
    at: '2026-12-01T15:10:00.000Z',
    loggedAt: '2026-12-01T15:10:00.000Z',
    text: 'Second update',
  }),
  event({ id: '8', kind: 'runbook', at: '2026-12-01T15:15:00.000Z', text: 'Step done' }),
  event({ id: '9', kind: 'status', at: '2026-12-01T19:30:00.000Z', text: 'Status Mitigated to Resolved' }),
  event({
    id: 'x',
    incidentId: 'OTHER',
    kind: 'decision',
    at: '2026-12-01T14:21:00.000Z',
    text: 'Other incident',
  }),
];

describe('key timeline', () => {
  it('keeps decisions, status, detection and the first update, drops notes, role changes and runbook ticks', () => {
    const k = keyTimeline(inc, timeline);
    expect(k.map((e) => e.text)).toEqual([
      'EDR alert: mass file rename on ROA-FS01',
      'Declared SEV1',
      'Isolate Roanoke from the WAN',
      'Clinics told',
      'Status Mitigated to Resolved',
    ]);
    expect(k[3]?.label).toBe('First update');
  });

  it('gives each entry its minutes after detection', () => {
    expect(keyTimeline(inc, timeline).map((e) => e.offsetMin)).toEqual([0, 12, 20, 40, 330]);
  });

  it('sorts entries that were logged out of order', () => {
    const k = keyTimeline(inc, [timeline[3]!, timeline[0]!]);
    expect(k.map((e) => e.offsetMin)).toEqual([0, 20]);
  });
});

describe('auto-filled draft', () => {
  const ctx = { incident: inc, events: timeline, name: nameOf, now: Date.parse('2026-12-02T09:00:00Z') };

  it('summarises severity, type and sites', () => {
    const d = draftFields(ctx);
    expect(d.summary).toMatch(/^SEV1 ransomware affecting Roanoke, Knoxville\./);
    expect(d.summary).toContain('File server encrypted.');
  });

  it('computes impact duration from detection to resolution', () => {
    expect(draftFields(ctx).impact).toContain('Duration from detection: 5 h 30 min.');
  });

  it('measures detection against the severity target', () => {
    const d = draftFields(ctx).detection;
    expect(d).toContain('First signal: EDR alert: mass file rename on ROA-FS01');
    expect(d).toContain('12 min against a 15 min target (met)');
  });

  it('names roles and counts decisions and updates', () => {
    const r = draftFields({ ...ctx, runbook: { done: 9, total: 15 } }).response;
    expect(r).toContain('Commander Teresa Okonkwo');
    expect(r).toContain('1 decision and 2 stakeholder updates');
    expect(r).toContain('Runbook: 9 of 15');
    expect(r).toContain('5 h 30 min against a 4 h target (missed)');
  });

  it('reports open incidents as still running', () => {
    const open = { ...inc, status: 'mitigated' as const, resolvedAt: null };
    const d = draftFields({ ...ctx, incident: open });
    expect(d.impact).toMatch(/so far/);
    expect(d.summary).toContain('Still mitigated.');
  });

  it('includes the breach determination when there is one', () => {
    expect(draftFields({ ...ctx, breachSummary: 'Presumed breach.' }).impact).toContain(
      'HIPAA breach assessment: Presumed breach.',
    );
  });

  it('starts a new postmortem as a draft with five empty whys', () => {
    const pm = newPostmortem(ctx);
    expect(pm.state).toBe('draft');
    expect(pm.whys).toEqual(['', '', '', '', '']);
    expect(pm.problem).toBe(inc.title);
  });
});

describe('blameless language', () => {
  it('flags judgement words and hindsight', () => {
    const f = blamelessLint(
      postmortem({
        wentPoorly: 'The tech was careless and should have checked the backups.',
        factors: [],
        whys: [],
        lessons: '',
      }),
      PEOPLE,
    );
    expect(f.map((x) => x.match.toLowerCase())).toEqual(['careless', 'should have']);
  });

  it('flags staff names in contributing factors, not in the timeline', () => {
    const f = blamelessLint(
      postmortem({
        factors: [{ category: 'process', text: 'Rafael did not check the queue.' }],
        wentPoorly: '',
        lessons: '',
        whys: [],
      }),
      PEOPLE,
    );
    expect(f).toEqual([
      {
        field: 'Contributing factor 1',
        match: 'Rafael',
        suggestion: 'Refer to the role or the system, not the person.',
      },
    ]);
  });

  it('passes system-focused writing', () => {
    expect(blamelessLint(postmortem(), PEOPLE)).toEqual([]);
  });

  it('finds "human error" in a why', () => {
    const f = blamelessLint(postmortem({ whys: ['Human error during the change.'] }), PEOPLE);
    expect(f[0]?.field).toBe('Why 1');
  });
});

describe('five whys', () => {
  it('counts consecutive answers and stops at the first gap', () => {
    expect(whyDepth(['a reason', 'another one', '', 'orphan answer', ''])).toBe(2);
    expect(rootCause(['a reason', 'the real cause', ''])).toBe('the real cause');
    expect(rootCause(['', ''])).toBeNull();
  });
});

describe('publish blockers', () => {
  it('passes a complete, blameless postmortem with a tracked action', () => {
    expect(publishBlockers(postmortem(), [action()], PEOPLE)).toEqual([]);
  });

  it('lists everything missing', () => {
    const b = publishBlockers(
      postmortem({ wentWell: '', factors: [], whys: ['one reason', '', '', '', ''] }),
      [],
      PEOPLE,
    );
    expect(b).toEqual([
      'Record what went well.',
      'Add at least one contributing factor.',
      'Answer at least three of the five whys.',
      'Add at least one action item.',
    ]);
  });

  it('only counts action items for this incident', () => {
    expect(publishBlockers(postmortem(), [action({ incidentId: 'OTHER' })], PEOPLE)).toContain(
      'Add at least one action item.',
    );
  });

  it('blocks on blame', () => {
    expect(publishBlockers(postmortem({ lessons: 'It was human error.' }), [action()], PEOPLE)).toEqual([
      'Fix 1 blameless-language finding.',
    ]);
  });
});

describe('markdown export', () => {
  it('includes the timeline table, whys and action items', () => {
    const md = toMarkdown(postmortem(), inc, keyTimeline(inc, timeline), [action()], nameOf);
    expect(md).toContain('# Postmortem: ChartWell EHR unavailable at Durham (INC-2026-001)');
    expect(md).toContain('| 20 | Decision | Isolate Roanoke from the WAN |');
    expect(md).toContain('3. Renewal was a manual calendar reminder');
    expect(md).toContain(
      '| ACT-001 | Add a second internet circuit at Durham | Rafael Dominguez | 2027-01-15 | open |',
    );
  });
});

describe('postmortem due date', () => {
  it('counts five business days, skipping weekends', () => {
    expect(addBusinessDays('2026-12-30', 5)).toBe('2027-01-06'); // Wed to the next Wed
    expect(addBusinessDays('2026-12-25', 1)).toBe('2026-12-28'); // Fri to Mon
    expect(addBusinessDays('2026-12-26', 5)).toBe('2027-01-01'); // Sat start counts from Mon
  });

  it('starts from the local date of resolution', () => {
    expect(postmortemDue(new Date(2026, 11, 30, 23, 30).toISOString())).toBe('2027-01-06');
  });
});
