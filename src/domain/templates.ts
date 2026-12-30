import { siteNames, STATUS_INFO, TYPES } from './catalog';
import { SEVERITY_LEVELS, sevLabel } from './severity';
import { formatTime } from './time';
import type { Audience, Incident } from './types';

/**
 * Stakeholder update templates. Placeholders in {braces} are filled from the incident; anything the
 * incident does not know yet is left visible as [brackets] so it cannot be sent by accident.
 */
export const TEMPLATES: Record<Audience, { subject: string; body: string }> = {
  staff: {
    subject: '{sev} {status}: {short} at {sites}',
    body: [
      'What is happening: {summary}',
      'What to do now: {workaround}',
      'Status: {status}. {statusHelp}',
      'Next update by {next}. Questions go to {comms}, not the IT phone line, so Operations can keep working.',
    ].join('\n'),
  },
  leadership: {
    subject: '{sev} {id} {status}: {title}',
    body: [
      '{sev} ({sevName}) declared {declared}. Commander: {ic}.',
      'Impact: {summary} Sites: {sites}.',
      'Current status: {status}. {statusHelp}',
      'Patient care: {workaround}',
      'Decisions needed from leadership: [none, or list them].',
      'Next update by {next}.',
    ].join('\n'),
  },
  partners: {
    subject: 'Cedarline Health incident notice: {short}',
    body: [
      'Cedarline Health is responding to an incident affecting {sites}. {summary}',
      'Action requested from you: [describe, or "none at this time"].',
      'Contact for this incident: {comms}.',
      'We will update you by {next}.',
    ].join('\n'),
  },
};

export interface TemplateContext {
  incident: Incident;
  name: (id: string) => string;
  nextAt: number | null;
}

export function variables(ctx: TemplateContext): Record<string, string> {
  const i = ctx.incident;
  return {
    id: i.id,
    title: i.title,
    sev: sevLabel(i.severity),
    sevName: SEVERITY_LEVELS[i.severity].name.toLowerCase(),
    status: STATUS_INFO[i.status].label.toUpperCase(),
    statusHelp: STATUS_INFO[i.status].help,
    short: TYPES[i.type].label.toLowerCase(),
    sites: siteNames(i.sites),
    summary: i.summary,
    workaround: i.workaround,
    ic: ctx.name(i.ic),
    comms: ctx.name(i.comms),
    declared: formatTime(i.declaredAt),
    next: ctx.nextAt ? formatTime(ctx.nextAt) : '',
  };
}

export interface Rendered {
  subject: string;
  body: string;
  /** Placeholders with no value, shown as [name] in the text. */
  missing: string[];
}

export function fill(template: string, vars: Record<string, string>, missing: Set<string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = vars[key];
    if (v === undefined || v.trim() === '') {
      missing.add(key);
      return `[${key}]`;
    }
    return v.trim();
  });
}

export function render(audience: Audience, ctx: TemplateContext): Rendered {
  const vars = variables(ctx);
  const missing = new Set<string>();
  const t = TEMPLATES[audience];
  const subject = fill(t.subject, vars, missing);
  const body = fill(t.body, vars, missing);
  return { subject, body, missing: [...missing] };
}

/** An update cannot go out while it still has unfilled [placeholders]. */
export function unresolvedPlaceholders(text: string): string[] {
  return [...text.matchAll(/\[([^\]\n]{1,60})\]/g)].map((m) => m[1]!);
}
