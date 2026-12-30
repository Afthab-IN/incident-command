import Dexie, { type Table } from 'dexie';
import type {
  ActionItem,
  BreachAssessment,
  Incident,
  Postmortem,
  RunbookCheck,
  TimelineEvent,
} from '../domain/types';

export interface MetaRow {
  key: string;
  value: string;
}

/**
 * IndexedDB schema. Everything stays in this browser profile; nothing is sent to a server.
 * All tabs of the app share this database, and BroadcastChannel tells the other tabs what changed.
 */
export class IncidentDB extends Dexie {
  meta!: Table<MetaRow, string>;
  incidents!: Table<Incident, string>;
  events!: Table<TimelineEvent, string>;
  actions!: Table<ActionItem, string>;
  postmortems!: Table<Postmortem, string>;
  checks!: Table<RunbookCheck, string>;
  assessments!: Table<BreachAssessment, string>;

  constructor(name = 'incident-command') {
    super(name);
    this.version(1).stores({
      meta: 'key',
      incidents: 'id, status',
      events: 'id, incidentId',
      actions: 'id, incidentId, status',
      postmortems: 'id',
      checks: 'id, incidentId',
      assessments: 'id',
    });
  }
}

export const ALL_TABLES = [
  'meta',
  'incidents',
  'events',
  'actions',
  'postmortems',
  'checks',
  'assessments',
] as const;
