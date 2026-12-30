import { EMPTY_MATRIX } from './severity';
import type { ActionItem, Incident, Person, Postmortem, TimelineEvent } from './types';

export function incident(over: Partial<Incident> = {}): Incident {
  return {
    id: 'INC-2026-001',
    stamps: {},
    title: 'ChartWell EHR unavailable at Durham',
    type: 'ehr-outage',
    severity: 2,
    severityOverride: '',
    matrix: EMPTY_MATRIX,
    status: 'investigating',
    sites: ['DUR'],
    summary: 'Clinicians cannot open charts.',
    workaround: 'Paper downtime packets.',
    detectedAt: '2026-12-01T14:00:00.000Z',
    declaredAt: '2026-12-01T14:10:00.000Z',
    mitigatedAt: null,
    resolvedAt: null,
    closedAt: null,
    ic: 'P1',
    comms: 'P2',
    ops: 'P3',
    scribe: 'P4',
    ...over,
  };
}

export function event(over: Partial<TimelineEvent> = {}): TimelineEvent {
  return {
    id: `E-${Math.random().toString(36).slice(2)}`,
    incidentId: 'INC-2026-001',
    at: '2026-12-01T14:00:00.000Z',
    loggedAt: '2026-12-01T14:00:00.000Z',
    kind: 'note',
    text: 'note',
    by: 'P4',
    role: 'scribe',
    ...over,
  };
}

export function action(over: Partial<ActionItem> = {}): ActionItem {
  return {
    id: 'ACT-001',
    stamps: {},
    incidentId: 'INC-2026-001',
    title: 'Add a second internet circuit at Durham',
    owner: 'P3',
    due: '2027-01-15',
    priority: 'P2',
    category: 'prevent',
    status: 'open',
    createdAt: '2026-12-02T10:00:00.000Z',
    closedAt: null,
    note: '',
    ...over,
  };
}

export function postmortem(over: Partial<Postmortem> = {}): Postmortem {
  return {
    id: 'INC-2026-001',
    stamps: {},
    incidentId: 'INC-2026-001',
    state: 'draft',
    summary: 'SEV2 EHR outage at Durham for two hours.',
    impact: 'Durham saw patients on paper for two hours.',
    detection: 'Front desk call.',
    response: 'Vendor case opened.',
    wentWell: 'Downtime packets were current and used within minutes.',
    wentPoorly: 'The interface engine certificate expired without an alert.',
    factors: [{ category: 'detection', text: 'No monitoring on certificate expiry dates.' }],
    problem: 'Durham could not open charts',
    whys: [
      'The interface engine rejected connections.',
      'Its TLS certificate had expired.',
      'Renewal was a manual calendar reminder that went to a shared mailbox nobody watched.',
      '',
      '',
    ],
    lessons: 'Automate certificate renewal and alert 30 days before expiry.',
    publishedAt: null,
    publishedBy: '',
    ...over,
  };
}

export const PEOPLE: Person[] = [
  { id: 'P1', name: 'Teresa Okonkwo', title: 'IT Director', dept: 'IT', site: 'AVL', phone: 'x2101' },
  {
    id: 'P2',
    name: 'Gwen Halvorsen',
    title: 'Privacy Officer',
    dept: 'Leadership',
    site: 'AVL',
    phone: 'x2140',
  },
  {
    id: 'P3',
    name: 'Rafael Dominguez',
    title: 'Systems Administrator',
    dept: 'IT',
    site: 'AVL',
    phone: 'x2102',
  },
  { id: 'P4', name: 'Imani Brooks', title: 'IT Support Specialist', dept: 'IT', site: 'CLT', phone: 'x3110' },
];

export const nameOf = (id: string) => PEOPLE.find((p) => p.id === id)?.name ?? id;
