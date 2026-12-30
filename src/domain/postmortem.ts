/**
 * Blameless postmortems. The draft is filled from the timeline so nobody retypes what the scribe
 * already wrote; people then add the analysis (what went well, contributing factors, five whys).
 */
import { EVENT_INFO, siteNames, STATUS_INFO, TYPES } from './catalog';
import { ackResult, resolveResult, SEVERITY_LEVELS, sevLabel } from './severity';
import { compareEvents } from './sync';
import { addDays, formatDuration, formatStamp, localDate, minutesBetween, type DateString } from './time';
import type { ActionItem, EventKind, Incident, Person, Postmortem, TimelineEvent } from './types';

/** Kinds that belong in a postmortem timeline. Notes, role changes and runbook ticks are left out. */
export const KEY_KINDS: readonly EventKind[] = [
  'detected',
  'declared',
  'severity',
  'status',
  'decision',
  'action',
  'event',
  'breach',
];

export interface KeyEvent {
  at: string;
  kind: EventKind;
  label: string;
  text: string;
  /** Minutes after detection, so the shape of the response is visible. */
  offsetMin: number;
}

export function keyTimeline(incident: Incident, events: TimelineEvent[]): KeyEvent[] {
  const mine = events.filter((e) => e.incidentId === incident.id).sort(compareEvents);
  const firstUpdate = mine.find((e) => e.kind === 'update');
  return mine
    .filter((e) => KEY_KINDS.includes(e.kind) || e === firstUpdate)
    .map((e) => ({
      at: e.at,
      kind: e.kind,
      label: e === firstUpdate ? 'First update' : EVENT_INFO[e.kind].label,
      text: e.text,
      offsetMin: Math.round(minutesBetween(incident.detectedAt, e.at)),
    }));
}

export interface DraftContext {
  incident: Incident;
  events: TimelineEvent[];
  name: (id: string) => string;
  breachSummary?: string | null;
  runbook?: { done: number; total: number } | null;
  now: number;
}

export type DraftFields = Pick<Postmortem, 'summary' | 'impact' | 'detection' | 'response'>;

export function draftFields(ctx: DraftContext): DraftFields {
  const { incident: i, events, name } = ctx;
  const sev = SEVERITY_LEVELS[i.severity];
  const mine = events.filter((e) => e.incidentId === i.id).sort(compareEvents);
  const detected = mine.find((e) => e.kind === 'detected');
  const ack = ackResult(i);
  const res = resolveResult(i);
  const endAt = i.resolvedAt ?? new Date(ctx.now).toISOString();
  const updates = mine.filter((e) => e.kind === 'update');
  const decisions = mine.filter((e) => e.kind === 'decision');

  const summary = [
    `${sevLabel(i.severity)} ${TYPES[i.type].noun} affecting ${siteNames(i.sites)}. `,
    `Detected ${formatStamp(i.detectedAt)}, declared ${formatStamp(i.declaredAt)}`,
    i.mitigatedAt ? `, mitigated ${formatStamp(i.mitigatedAt)}` : '',
    i.resolvedAt
      ? ` and resolved ${formatStamp(i.resolvedAt)}.`
      : `. Still ${STATUS_INFO[i.status].label.toLowerCase()}.`,
    i.summary ? ` ${i.summary}` : '',
  ].join('');

  const impactLines = [
    `Duration from detection: ${formatDuration(minutesBetween(i.detectedAt, endAt))}${i.resolvedAt ? '' : ' so far'}.`,
    `Sites: ${siteNames(i.sites)}.`,
    i.workaround ? `Workaround in place: ${i.workaround}` : '',
    ctx.breachSummary ? `HIPAA breach assessment: ${ctx.breachSummary}` : '',
  ].filter(Boolean);

  const detection = [
    detected ? `First signal: ${detected.text}` : 'First signal not recorded on the timeline.',
    `Time to acknowledge: ${formatDuration(ack.minutes ?? 0)} against a ${formatDuration(sev.ackTargetMin)} target (${ack.met ? 'met' : 'missed'}).`,
  ].join(' ');

  const response = [
    `Commander ${name(i.ic)}, comms ${name(i.comms)}, operations ${name(i.ops)}, scribe ${name(i.scribe)}.`,
    `${decisions.length} ${decisions.length === 1 ? 'decision' : 'decisions'} and ${updates.length} stakeholder ${updates.length === 1 ? 'update' : 'updates'} recorded.`,
    ctx.runbook ? `Runbook: ${ctx.runbook.done} of ${ctx.runbook.total} steps completed or ruled out.` : '',
    res.minutes !== null
      ? `Time to resolve: ${formatDuration(res.minutes)} against a ${formatDuration(sev.resolveTargetMin)} target (${res.met ? 'met' : 'missed'}).`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  return { summary, impact: impactLines.join(' '), detection, response };
}

/** Postmortems for SEV1 and SEV2 are due 5 business days after resolution. */
export const POSTMORTEM_BUSINESS_DAYS = 5;

export function addBusinessDays(date: DateString, n: number): DateString {
  let d = date;
  let left = n;
  while (left > 0) {
    d = addDays(d, 1);
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return d;
}

export function postmortemDue(resolvedAt: string): DateString {
  return addBusinessDays(localDate(resolvedAt), POSTMORTEM_BUSINESS_DAYS);
}

/** A fresh postmortem with the auto-filled sections in place. */
export function newPostmortem(ctx: DraftContext): Omit<Postmortem, 'stamps'> {
  return {
    id: ctx.incident.id,
    incidentId: ctx.incident.id,
    state: 'draft',
    ...draftFields(ctx),
    wentWell: '',
    wentPoorly: '',
    factors: [],
    problem: ctx.incident.title,
    whys: ['', '', '', '', ''],
    lessons: '',
    publishedAt: null,
    publishedBy: '',
  };
}

export interface LintFinding {
  field: string;
  match: string;
  suggestion: string;
}

const BLAME: { re: RegExp; suggestion: string }[] = [
  {
    re: /\b(blame[sd]?|at fault|fault of)\b/i,
    suggestion: 'Describe the conditions that allowed it, not who is at fault.',
  },
  {
    re: /\b(careless(ly|ness)?|negligen(t|ce)|reckless(ly)?|lazy|stupid|incompetent|sloppy)\b/i,
    suggestion: 'Replace judgement words with what happened and why it made sense at the time.',
  },
  {
    re: /\bshould have\b/i,
    suggestion: 'Hindsight. Ask what information or tooling was missing at that moment.',
  },
  {
    re: /\bhuman error\b/i,
    suggestion: '"Human error" is where analysis starts, not where it ends. What made the error easy?',
  },
  {
    re: /\bfailed to\b/i,
    suggestion: 'Say what the system or process did not catch, rather than what a person failed to do.',
  },
];

/**
 * Blameless language check. Flags judgement words, and any staff name in the analysis sections
 * (names belong on the timeline, not in the causes).
 */
export function blamelessLint(
  pm: Pick<Postmortem, 'wentPoorly' | 'factors' | 'whys' | 'lessons'>,
  people: Person[],
): LintFinding[] {
  const sections: [string, string][] = [
    ['What went poorly', pm.wentPoorly],
    ...pm.factors.map((f, k): [string, string] => [`Contributing factor ${k + 1}`, f.text]),
    ...pm.whys.map((w, k): [string, string] => [`Why ${k + 1}`, w]),
    ['Lessons', pm.lessons],
  ];
  const out: LintFinding[] = [];
  for (const [field, text] of sections) {
    if (!text) continue;
    for (const { re, suggestion } of BLAME) {
      const m = re.exec(text);
      if (m) out.push({ field, match: m[0], suggestion });
    }
    for (const p of people) {
      const [first, ...rest] = p.name.split(' ');
      const last = rest[rest.length - 1];
      const hits = [
        p.name,
        last && last.length > 3 ? last : null,
        first && first.length > 3 ? first : null,
      ].filter((x): x is string => !!x);
      const hit = hits.find((n) =>
        new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text),
      );
      if (hit) {
        out.push({ field, match: hit, suggestion: 'Refer to the role or the system, not the person.' });
        break;
      }
    }
  }
  return out;
}

/** How deep the five whys go: consecutive answers from the first. */
export function whyDepth(whys: string[]): number {
  let n = 0;
  for (const w of whys) {
    if (w.trim().length < 5) break;
    n++;
  }
  return n;
}

export function rootCause(whys: string[]): string | null {
  const d = whyDepth(whys);
  return d ? whys[d - 1]!.trim() : null;
}

/**
 * What still stops a postmortem from being published. Publishing needs the analysis, at least three
 * whys, a tracked follow-up with an owner and due date, and blameless language.
 */
export function publishBlockers(pm: Postmortem, actions: ActionItem[], people: Person[]): string[] {
  const out: string[] = [];
  if (pm.summary.trim().length < 20) out.push('Write a summary.');
  if (pm.wentWell.trim().length < 10) out.push('Record what went well.');
  if (pm.wentPoorly.trim().length < 10) out.push('Record what went poorly.');
  if (pm.factors.filter((f) => f.text.trim().length >= 10).length === 0)
    out.push('Add at least one contributing factor.');
  if (whyDepth(pm.whys) < 3) out.push('Answer at least three of the five whys.');
  const mine = actions.filter((a) => a.incidentId === pm.incidentId);
  if (!mine.length) out.push('Add at least one action item.');
  if (mine.some((a) => !a.owner || !a.due)) out.push('Every action item needs an owner and a due date.');
  const lint = blamelessLint(pm, people);
  if (lint.length)
    out.push(`Fix ${lint.length} blameless-language ${lint.length === 1 ? 'finding' : 'findings'}.`);
  return out;
}

/** A postmortem as Markdown, for pasting into a wiki or ticket. */
export function toMarkdown(
  pm: Postmortem,
  incident: Incident,
  timeline: KeyEvent[],
  actions: ActionItem[],
  name: (id: string) => string,
): string {
  const lines: string[] = [
    `# Postmortem: ${incident.title} (${incident.id})`,
    '',
    `${sevLabel(incident.severity)} | ${TYPES[incident.type].label} | ${siteNames(incident.sites)} | ${pm.state === 'published' ? `Published ${formatStamp(pm.publishedAt)} by ${name(pm.publishedBy)}` : 'Draft'}`,
    '',
    'This is a blameless review. It describes systems and decisions, not individual fault.',
    '',
    '## Summary',
    pm.summary,
    '',
    '## Impact',
    pm.impact,
    '',
    '## Detection',
    pm.detection,
    '',
    '## Response',
    pm.response,
    '',
    '## Timeline',
    '',
    '| Time | +min | Type | What happened |',
    '| --- | ---: | --- | --- |',
    ...timeline.map(
      (e) => `| ${formatStamp(e.at)} | ${e.offsetMin} | ${e.label} | ${e.text.replace(/\|/g, '/')} |`,
    ),
    '',
    '## What went well',
    pm.wentWell,
    '',
    '## What went poorly',
    pm.wentPoorly,
    '',
    '## Contributing factors',
    ...pm.factors.map((f) => `- **${f.category}**: ${f.text}`),
    '',
    '## Five whys',
    `Problem: ${pm.problem}`,
    ...pm.whys.filter((w) => w.trim()).map((w, k) => `${k + 1}. ${w}`),
    '',
    '## Action items',
    '',
    '| Id | Action | Owner | Due | Status |',
    '| --- | --- | --- | --- | --- |',
    ...actions.map((a) => `| ${a.id} | ${a.title} | ${name(a.owner)} | ${a.due} | ${a.status} |`),
    '',
    '## Lessons',
    pm.lessons,
    '',
  ];
  return lines.join('\n');
}
