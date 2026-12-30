import type { Incident, IncidentType, Severity, SeverityInput, TimelineEvent } from './types';

export interface SeverityLevel {
  level: Severity;
  name: string;
  meaning: string;
  criteria: string[];
  /** Minutes from detection to a declared, owned incident. */
  ackTargetMin: number;
  /** Minutes between stakeholder updates while the incident is open. */
  updateEveryMin: number;
  /** Minutes from detection to resolution. */
  resolveTargetMin: number;
  page: string;
  postmortem: 'required' | 'recommended' | 'optional';
}

export const SEVERITY_LEVELS: Record<Severity, SeverityLevel> = {
  1: {
    level: 1,
    name: 'Critical',
    meaning:
      'Patient care stopped at more than one clinic, an active threat spreading, or a large PHI exposure.',
    criteria: [
      'Patient care stopped at two or more clinics',
      'Malware actively encrypting or spreading',
      'Spreading across sites',
      'Confirmed PHI exposure of 500 or more records',
    ],
    ackTargetMin: 15,
    updateEveryMin: 30,
    resolveTargetMin: 4 * 60,
    page: 'IT on-call, IT director, CEO, privacy officer, medical director',
    postmortem: 'required',
  },
  2: {
    level: 2,
    name: 'Major',
    meaning: 'One clinic cannot see patients normally, a core system is down, or PHI was exposed.',
    criteria: [
      'Patient care stopped at one clinic',
      'EHR, phones or scheduling down for a site',
      'Confirmed PHI exposure (under 500 records)',
      'Possible PHI exposure of 500 or more records',
    ],
    ackTargetMin: 30,
    updateEveryMin: 60,
    resolveTargetMin: 8 * 60,
    page: 'IT on-call, IT director, privacy officer',
    postmortem: 'required',
  },
  3: {
    level: 3,
    name: 'Minor',
    meaning: 'Work is slower but continues, or one device or account is affected.',
    criteria: [
      'Care degraded with a workaround',
      'Possible PHI exposure (under 500 records)',
      'One device or account affected',
    ],
    ackTargetMin: 4 * 60,
    updateEveryMin: 4 * 60,
    resolveTargetMin: 3 * 24 * 60,
    page: 'IT on-call',
    postmortem: 'recommended',
  },
  4: {
    level: 4,
    name: 'Low',
    meaning: 'No patient or PHI impact. Tracked so it does not get lost.',
    criteria: ['No impact on patient care or PHI'],
    ackTargetMin: 24 * 60,
    updateEveryMin: 24 * 60,
    resolveTargetMin: 10 * 24 * 60,
    page: 'IT queue',
    postmortem: 'optional',
  },
};

export interface Classification {
  level: Severity;
  /** Every criterion that matched, highest severity first. */
  reasons: { level: Severity; text: string }[];
}

/**
 * The severity matrix. Each rule that matches contributes a reason; the most severe match wins.
 * Rules are deliberately simple so anyone on the call can apply them in under a minute.
 */
export function classify(input: SeverityInput): Classification {
  const r: { level: Severity; text: string }[] = [];
  const add = (level: Severity, text: string) => r.push({ level, text });

  if (input.care === 'stopped-many') add(1, 'Patient care stopped at two or more clinics');
  if (input.activeThreat) add(1, 'Malware actively encrypting or spreading');
  if (input.spread === 'multi') add(1, 'Spreading across sites');
  if (input.phi === 'confirmed' && input.records >= 500)
    add(1, 'Confirmed PHI exposure of 500 or more records');

  if (input.care === 'stopped-one') add(2, 'Patient care stopped at one clinic');
  if (input.coreSystemDown) add(2, 'EHR, phones or scheduling down for a site');
  if (input.phi === 'confirmed' && input.records < 500) add(2, 'Confirmed PHI exposure (under 500 records)');
  if (input.phi === 'possible' && input.records >= 500)
    add(2, 'Possible PHI exposure of 500 or more records');

  if (input.care === 'degraded') add(3, 'Care degraded with a workaround');
  if (input.phi === 'possible' && input.records < 500) add(3, 'Possible PHI exposure (under 500 records)');
  if (input.spread === 'single' && r.length === 0) add(3, 'One device or account affected');

  if (r.length === 0) add(4, 'No impact on patient care or PHI');
  r.sort((a, b) => a.level - b.level);
  return { level: r[0]!.level, reasons: r };
}

export const EMPTY_MATRIX: SeverityInput = {
  care: 'none',
  phi: 'none',
  records: 0,
  spread: 'single',
  coreSystemDown: false,
  activeThreat: false,
};

/** Sensible starting answers when someone picks an incident type, so the form is fast under pressure. */
export function defaultMatrix(type: IncidentType): SeverityInput {
  switch (type) {
    case 'ransomware':
      return { ...EMPTY_MATRIX, care: 'stopped-one', phi: 'possible', spread: 'site', activeThreat: true };
    case 'ehr-outage':
      return { ...EMPTY_MATRIX, care: 'degraded', spread: 'site', coreSystemDown: true };
    case 'lost-device':
      return { ...EMPTY_MATRIX, phi: 'possible', spread: 'single' };
    case 'misdirected-phi':
      return { ...EMPTY_MATRIX, phi: 'confirmed', records: 1, spread: 'single' };
    case 'phishing':
      return { ...EMPTY_MATRIX, phi: 'possible', spread: 'single' };
  }
}

export function sevLabel(s: Severity): string {
  return `SEV${s}`;
}

export interface TargetResult {
  minutes: number | null;
  target: number;
  met: boolean | null;
}

/** Time to acknowledge: detection to declaration. */
export function ackResult(i: Pick<Incident, 'detectedAt' | 'declaredAt' | 'severity'>): TargetResult {
  const target = SEVERITY_LEVELS[i.severity].ackTargetMin;
  const minutes = (Date.parse(i.declaredAt) - Date.parse(i.detectedAt)) / 60_000;
  return { minutes, target, met: minutes <= target };
}

/** Time to resolve: detection to resolution, null while open. */
export function resolveResult(i: Pick<Incident, 'detectedAt' | 'resolvedAt' | 'severity'>): TargetResult {
  const target = SEVERITY_LEVELS[i.severity].resolveTargetMin;
  if (!i.resolvedAt) return { minutes: null, target, met: null };
  const minutes = (Date.parse(i.resolvedAt) - Date.parse(i.detectedAt)) / 60_000;
  return { minutes, target, met: minutes <= target };
}

export interface UpdateDue {
  /** Instant the next stakeholder update is due, or null when the incident no longer needs updates. */
  dueAt: number | null;
  lastAt: string | null;
  overdue: boolean;
  everyMin: number;
}

/**
 * Stakeholder update cadence. The clock starts at declaration and restarts with every update posted.
 * Resolved and closed incidents need no more updates.
 */
export function nextUpdateDue(
  incident: Pick<Incident, 'id' | 'severity' | 'status' | 'declaredAt'>,
  events: TimelineEvent[],
  now: number,
): UpdateDue {
  const everyMin = SEVERITY_LEVELS[incident.severity].updateEveryMin;
  const updates = events
    .filter((e) => e.incidentId === incident.id && e.kind === 'update')
    .map((e) => e.loggedAt)
    .sort();
  const lastAt = updates.length ? updates[updates.length - 1]! : null;
  if (incident.status === 'resolved' || incident.status === 'closed') {
    return { dueAt: null, lastAt, overdue: false, everyMin };
  }
  const dueAt = Date.parse(lastAt ?? incident.declaredAt) + everyMin * 60_000;
  return { dueAt, lastAt, overdue: now > dueAt, everyMin };
}
