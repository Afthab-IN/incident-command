import type {
  ActionCategory,
  Audience,
  EventKind,
  FactorCategory,
  IncidentType,
  Role,
  Status,
} from './types';

export const SITES: Record<string, { name: string; state: string }> = {
  AVL: { name: 'Asheville (HQ)', state: 'NC' },
  CLT: { name: 'Charlotte', state: 'NC' },
  DUR: { name: 'Durham', state: 'NC' },
  GVL: { name: 'Greenville', state: 'SC' },
  KNX: { name: 'Knoxville', state: 'TN' },
  ROA: { name: 'Roanoke', state: 'VA' },
  CHA: { name: 'Chattanooga', state: 'TN' },
  SPA: { name: 'Spartanburg', state: 'SC' },
  BOO: { name: 'Boone', state: 'NC' },
  RCM: { name: 'Remote revenue cycle', state: 'NC' },
};

export const SITE_CODES = Object.keys(SITES);

export function siteNames(codes: string[]): string {
  if (codes.length === SITE_CODES.length) return 'All sites';
  return codes.map((c) => SITES[c]?.name.replace(' (HQ)', '') ?? c).join(', ');
}

export const TYPES: Record<IncidentType, { label: string; noun: string; short: string; blurb: string }> = {
  ransomware: {
    label: 'Ransomware',
    noun: 'ransomware',
    short: 'RANSOMWARE',
    blurb: 'Files or systems encrypted, ransom note, EDR alert for mass encryption.',
  },
  'lost-device': {
    label: 'Lost or stolen device',
    noun: 'lost or stolen device',
    short: 'LOST DEVICE',
    blurb: 'Laptop, phone, tablet or drive that may hold PHI is missing.',
  },
  'ehr-outage': {
    label: 'EHR outage',
    noun: 'EHR outage',
    short: 'EHR OUTAGE',
    blurb: 'ChartWell EHR unavailable or unusable at one or more clinics.',
  },
  'misdirected-phi': {
    label: 'Misdirected email with PHI',
    noun: 'misdirected email with PHI',
    short: 'MISDIRECTED PHI',
    blurb: 'PHI emailed, faxed or mailed to the wrong person.',
  },
  phishing: {
    label: 'Phishing compromise',
    noun: 'phishing compromise',
    short: 'PHISHING',
    blurb: 'A staff account was taken over after a phishing email.',
  },
};

export const INCIDENT_TYPES = Object.keys(TYPES) as IncidentType[];

export const ROLE_INFO: Record<Role, { label: string; short: string; duty: string }> = {
  ic: {
    label: 'Incident Commander',
    short: 'IC',
    duty: 'Owns the incident. Sets severity, assigns roles, makes the calls, decides when it is over.',
  },
  comms: {
    label: 'Communications',
    short: 'COMMS',
    duty: 'Writes stakeholder updates on cadence and keeps clinics, leadership and partners informed.',
  },
  ops: {
    label: 'Operations',
    short: 'OPS',
    duty: 'Hands on keyboard. Works the runbook, contains, fixes and restores.',
  },
  scribe: {
    label: 'Scribe',
    short: 'SCRIBE',
    duty: 'Keeps the timeline: what happened, what was decided, who is doing what.',
  },
};

export const STATUS_INFO: Record<Status, { label: string; help: string }> = {
  investigating: { label: 'Investigating', help: 'Impact confirmed, cause not yet known.' },
  identified: { label: 'Identified', help: 'Cause known, working on the fix.' },
  mitigated: { label: 'Mitigated', help: 'Impact stopped or worked around, not fully fixed.' },
  resolved: { label: 'Resolved', help: 'Service restored and threat removed.' },
  closed: { label: 'Closed', help: 'Postmortem done and follow-up tracked.' },
};

export const STATUS_ORDER: Status[] = ['investigating', 'identified', 'mitigated', 'resolved', 'closed'];

export const EVENT_INFO: Record<EventKind, { label: string }> = {
  detected: { label: 'Detected' },
  declared: { label: 'Declared' },
  severity: { label: 'Severity' },
  status: { label: 'Status' },
  role: { label: 'Role' },
  event: { label: 'Event' },
  decision: { label: 'Decision' },
  action: { label: 'Action' },
  note: { label: 'Note' },
  update: { label: 'Update sent' },
  runbook: { label: 'Runbook' },
  breach: { label: 'Breach' },
};

export const AUDIENCES: Record<Audience, { label: string; who: string }> = {
  staff: { label: 'Clinic staff', who: 'Practice managers and front desk at affected sites' },
  leadership: { label: 'Leadership', who: 'CEO, medical director, COO, privacy officer' },
  partners: { label: 'Partners and vendors', who: 'Business associates and vendors involved' },
};

export const FACTOR_CATEGORIES: Record<FactorCategory, string> = {
  technology: 'Technology',
  process: 'Process',
  'people-load': 'Workload and staffing',
  vendor: 'Vendor',
  detection: 'Detection and alerting',
  environment: 'Environment',
};

export const ACTION_CATEGORIES: Record<ActionCategory, string> = {
  prevent: 'Prevent',
  detect: 'Detect',
  respond: 'Respond',
  process: 'Process',
};

export const STATES: Record<string, string> = {
  NC: 'North Carolina',
  SC: 'South Carolina',
  TN: 'Tennessee',
  VA: 'Virginia',
  GA: 'Georgia',
  FL: 'Florida',
  OH: 'Ohio',
  KY: 'Kentucky',
  WV: 'West Virginia',
  AL: 'Alabama',
  TX: 'Texas',
  NY: 'New York',
  PA: 'Pennsylvania',
  CA: 'California',
};
