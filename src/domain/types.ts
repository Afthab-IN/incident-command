import type { DateString } from './time';

export type IncidentType = 'ransomware' | 'lost-device' | 'ehr-outage' | 'misdirected-phi' | 'phishing';
export type Severity = 1 | 2 | 3 | 4;
export type Status = 'investigating' | 'identified' | 'mitigated' | 'resolved' | 'closed';
export type Role = 'ic' | 'comms' | 'ops' | 'scribe';

export const ROLES: readonly Role[] = ['ic', 'comms', 'ops', 'scribe'];

export interface Person {
  id: string;
  name: string;
  title: string;
  dept: string;
  site: string;
  phone: string;
}

/**
 * Records that two tabs may edit at the same time carry a stamp per field.
 * `stamps[field]` is the hybrid logical clock value of the write that set that field.
 */
export interface Stamped {
  id: string;
  stamps: Record<string, string>;
}

export type CareImpact = 'none' | 'degraded' | 'stopped-one' | 'stopped-many';
export type PhiExposure = 'none' | 'possible' | 'confirmed';
export type Spread = 'single' | 'site' | 'multi';

export interface SeverityInput {
  care: CareImpact;
  phi: PhiExposure;
  /** Patient records possibly involved. 0 when unknown or none. */
  records: number;
  spread: Spread;
  /** EHR, phones or scheduling unavailable for at least one site. */
  coreSystemDown: boolean;
  /** Malware actively encrypting or spreading. */
  activeThreat: boolean;
}

export interface Incident extends Stamped {
  title: string;
  type: IncidentType;
  severity: Severity;
  /** Set when the commander overrode the matrix. */
  severityOverride: string;
  matrix: SeverityInput;
  status: Status;
  sites: string[];
  summary: string;
  workaround: string;
  detectedAt: string;
  declaredAt: string;
  mitigatedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  ic: string;
  comms: string;
  ops: string;
  scribe: string;
}

export type EventKind =
  | 'detected'
  | 'declared'
  | 'severity'
  | 'status'
  | 'role'
  | 'event'
  | 'decision'
  | 'action'
  | 'note'
  | 'update'
  | 'runbook'
  | 'breach';

/** Timeline entries are append-only, so tabs merge them as a set. */
export interface TimelineEvent {
  id: string;
  incidentId: string;
  /** When it happened (may be backdated). */
  at: string;
  /** When it was written down. */
  loggedAt: string;
  kind: EventKind;
  text: string;
  by: string;
  role: Role | null;
  audience?: Audience;
}

export type Audience = 'staff' | 'leadership' | 'partners';

export type ActionStatus = 'open' | 'in-progress' | 'done' | 'wont-do';
export type Priority = 'P1' | 'P2' | 'P3';
export type ActionCategory = 'prevent' | 'detect' | 'respond' | 'process';

export interface ActionItem extends Stamped {
  incidentId: string;
  title: string;
  owner: string;
  due: DateString;
  priority: Priority;
  category: ActionCategory;
  status: ActionStatus;
  createdAt: string;
  closedAt: string | null;
  note: string;
}

export type FactorCategory =
  'technology' | 'process' | 'people-load' | 'vendor' | 'detection' | 'environment';

export interface ContributingFactor {
  category: FactorCategory;
  text: string;
}

export interface Postmortem extends Stamped {
  /** Same as the incident id. */
  incidentId: string;
  state: 'draft' | 'published';
  summary: string;
  impact: string;
  detection: string;
  response: string;
  wentWell: string;
  wentPoorly: string;
  factors: ContributingFactor[];
  problem: string;
  whys: string[];
  lessons: string;
  publishedAt: string | null;
  publishedBy: string;
}

export interface RunbookCheck extends Stamped {
  incidentId: string;
  stepId: string;
  state: 'open' | 'done' | 'skipped';
  by: string;
  at: string;
  note: string;
}

export type Rating = 'low' | 'medium' | 'high';
export interface FactorAnswer {
  rating: Rating | null;
  note: string;
}
export type BreachException = 'none' | 'workforce-good-faith' | 'authorized-person' | 'unable-to-retain';
export type YesNoUnknown = 'yes' | 'no' | 'unknown';

export interface BreachAssessment extends Stamped {
  /** Same as the incident id. */
  incidentId: string;
  phi: YesNoUnknown;
  secured: YesNoUnknown;
  securedNote: string;
  exception: BreachException;
  exceptionNote: string;
  fNature: FactorAnswer;
  fRecipient: FactorAnswer;
  fAcquired: FactorAnswer;
  fMitigation: FactorAnswer;
  origin: 'internal' | 'business-associate';
  /** Date the breach was discovered by Cedarline (or, for BA incidents, by the BA). */
  discoveredOn: DateString | null;
  baName: string;
  baNotifiedOn: DateString | null;
  /** The BA acts as Cedarline's agent, so its discovery date is imputed to Cedarline. */
  baAgent: boolean;
  /** Affected individuals by state of residence (USPS code). */
  residents: Record<string, number>;
  /** Individuals with insufficient or out-of-date contact information. */
  insufficientContact: number;
  holdKind: 'none' | 'written' | 'oral';
  holdStatedOn: DateString | null;
  holdUntil: DateString | null;
  sentIndividuals: DateString | null;
  sentHhs: DateString | null;
  sentMedia: Record<string, DateString>;
  signedBy: string;
  signedAt: string | null;
}

export interface Meta {
  seededAt: string;
  startHereHidden: boolean;
  nextIncident: number;
  nextAction: number;
}
