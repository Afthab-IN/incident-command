/**
 * Repository: every write the app makes, as one IndexedDB transaction each. Each operation checks the
 * actor's incident role, applies field-level stamps, writes, and returns exactly what changed so the
 * caller can tell the other tabs.
 */
import type { Table } from 'dexie';
import { transition as transitionAction, validateAction, type NewActionInput } from '../domain/actions';
import { annualHhsDue, coveredEntityDiscovery, determine, totalAffected } from '../domain/breach';
import { ROLE_INFO } from '../domain/catalog';
import { can, changeStatus as lifecycleChange, whoCan, type Permission } from '../domain/lifecycle';
import { draftFields, newPostmortem, publishBlockers } from '../domain/postmortem';
import { checkId, progress, RUNBOOKS } from '../domain/runbooks';
import { classify, sevLabel } from '../domain/severity';
import { applyPatch, stampAll, type StampedTable } from '../domain/sync';
import { isDateString, localDate, type DateString } from '../domain/time';
import type {
  ActionItem,
  ActionStatus,
  Audience,
  BreachAssessment,
  EventKind,
  Incident,
  IncidentType,
  Meta,
  Postmortem,
  Role,
  RunbookCheck,
  Severity,
  SeverityInput,
  Stamped,
  Status,
  TimelineEvent,
} from '../domain/types';
import { ALL_TABLES, type IncidentDB } from './db';
import { PEOPLE } from './people';
import { buildSeed } from './seed';

export interface Snapshot {
  meta: Meta;
  incidents: Incident[];
  events: TimelineEvent[];
  actions: ActionItem[];
  postmortems: Postmortem[];
  checks: RunbookCheck[];
  assessments: BreachAssessment[];
}

/** Who is acting, in which incident role, with a clock for stamps. */
export interface Actor {
  role: Role;
  tick: () => string;
  now: Date;
}

export interface Changes {
  puts: { table: StampedTable; records: Stamped[] }[];
  events: TimelineEvent[];
}

export class PermissionError extends Error {}

const nameOf = (id: string) => PEOPLE.find((p) => p.id === id)?.name ?? id;

class Collector {
  readonly changes: Changes = { puts: [], events: [] };
  put(table: StampedTable, rec: Stamped) {
    const g = this.changes.puts.find((p) => p.table === table);
    if (g) g.records.push(rec);
    else this.changes.puts.push({ table, records: [rec] });
  }
}

function need(actor: Actor, p: Permission, what: string) {
  if (!can(actor.role, p)) {
    throw new PermissionError(
      `Only the ${whoCan(p)} can ${what}. You are acting as ${ROLE_INFO[actor.role].label}.`,
    );
  }
}

async function patchIn<T extends Stamped>(
  table: Table<T, string>,
  id: string,
  patch: NoInfer<Partial<T>>,
  stamp: string,
): Promise<T> {
  const cur = await table.get(id);
  if (!cur) throw new Error(`${id} not found.`);
  const next = applyPatch(cur, patch as Partial<Omit<T, 'id' | 'stamps'>>, stamp);
  await table.put(next);
  return next;
}

async function getIncident(db: IncidentDB, id: string): Promise<Incident> {
  const i = await db.incidents.get(id);
  if (!i) throw new Error(`Incident ${id} not found.`);
  return i;
}

async function logEventIn(
  db: IncidentDB,
  c: Collector,
  incident: Incident,
  actor: Actor,
  kind: EventKind,
  text: string,
  at?: Date,
  audience?: Audience,
): Promise<TimelineEvent> {
  const stamp = actor.tick();
  const e: TimelineEvent = {
    id: `${incident.id}-${stamp}`,
    incidentId: incident.id,
    at: (at ?? actor.now).toISOString(),
    loggedAt: actor.now.toISOString(),
    kind,
    text,
    by: incident[actor.role],
    role: actor.role,
    ...(audience ? { audience } : {}),
  };
  await db.events.add(e);
  c.changes.events.push(e);
  return e;
}

// Section: lifecycle of the database

export async function readMeta(db: IncidentDB): Promise<Meta | null> {
  const rows = await db.meta.toArray();
  if (!rows.length) return null;
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    seededAt: m.seededAt ?? '',
    startHereHidden: m.startHereHidden === 'true',
    nextIncident: Number(m.nextIncident ?? 0),
    nextAction: Number(m.nextAction ?? 0),
  };
}

/** Seeds an empty database. Safe to call from two tabs at once: the transaction makes one of them a no-op. */
export async function ensureSeeded(db: IncidentDB, now = new Date()): Promise<void> {
  await db.transaction('rw', [...ALL_TABLES], async () => {
    if ((await db.meta.get('seededAt')) !== undefined) return;
    const seed = buildSeed(now);
    await db.meta.bulkPut([
      { key: 'seededAt', value: new Date(Math.floor(now.getTime() / 60_000) * 60_000).toISOString() },
      { key: 'startHereHidden', value: 'false' },
    ]);
    await db.incidents.bulkPut(seed.incidents);
    await db.events.bulkPut(seed.events);
    await db.actions.bulkPut(seed.actions);
    await db.postmortems.bulkPut(seed.postmortems);
    await db.checks.bulkPut(seed.checks);
    await db.assessments.bulkPut(seed.assessments);
  });
}

export async function resetDemo(db: IncidentDB, now = new Date()): Promise<void> {
  await db.transaction('rw', [...ALL_TABLES], async () => {
    for (const t of ALL_TABLES) await db.table(t).clear();
  });
  await ensureSeeded(db, now);
}

export async function loadSnapshot(db: IncidentDB): Promise<Snapshot> {
  const [meta, incidents, events, actions, postmortems, checks, assessments] = await Promise.all([
    readMeta(db),
    db.incidents.toArray(),
    db.events.toArray(),
    db.actions.toArray(),
    db.postmortems.toArray(),
    db.checks.toArray(),
    db.assessments.toArray(),
  ]);
  if (!meta) throw new Error('The demo data is missing. Reload the page to seed it again.');
  events.sort(
    (a, b) => a.at.localeCompare(b.at) || a.loggedAt.localeCompare(b.loggedAt) || a.id.localeCompare(b.id),
  );
  return { meta, incidents, events, actions, postmortems, checks, assessments };
}

export async function hideStartHere(db: IncidentDB, hidden: boolean): Promise<void> {
  await db.meta.put({ key: 'startHereHidden', value: String(hidden) });
}

// Section: declaring

export interface DeclareInput {
  type: IncidentType;
  title: string;
  sites: string[];
  detectedAt: Date;
  howDetected: string;
  matrix: SeverityInput;
  severity: Severity;
  overrideReason: string;
  summary: string;
  workaround: string;
  roles: Record<Role, string>;
}

export function validateDeclare(input: DeclareInput, now: Date): string[] {
  const errs: string[] = [];
  if (input.title.trim().length < 6) errs.push('Give the incident a short, specific title.');
  if (!input.sites.length) errs.push('Pick at least one affected site.');
  if (Number.isNaN(input.detectedAt.getTime())) errs.push('Enter when it was detected.');
  else if (input.detectedAt.getTime() > now.getTime() + 60_000)
    errs.push('Detection time cannot be in the future.');
  if (input.howDetected.trim().length < 6) errs.push('Say how it was detected (the first signal).');
  if (input.severity !== classify(input.matrix).level && input.overrideReason.trim().length < 10) {
    errs.push('Explain why the severity differs from the matrix.');
  }
  for (const r of ['ic', 'comms', 'ops', 'scribe'] as Role[]) {
    if (!input.roles[r]) errs.push(`Assign the ${ROLE_INFO[r].label} role.`);
  }
  return errs;
}

/** Declares an incident. Anyone can declare; the person declaring hands command to the chosen IC. */
export async function declare(
  db: IncidentDB,
  input: DeclareInput,
  actor: Actor,
): Promise<{ id: string; changes: Changes }> {
  const errs = validateDeclare(input, actor.now);
  if (errs.length) throw new Error(errs.join(' '));
  const c = new Collector();
  let id = '';
  await db.transaction('rw', [db.incidents, db.events, db.assessments], async () => {
    const year = actor.now.getFullYear();
    const prefix = `INC-${year}-`;
    const keys = (await db.incidents.toCollection().primaryKeys()).filter((k) => k.startsWith(prefix));
    const n = keys.reduce((m, k) => Math.max(m, Number(k.slice(prefix.length)) || 0), 0) + 1;
    id = `${prefix}${String(n).padStart(3, '0')}`;
    const stamp = actor.tick();
    const matrixLevel = classify(input.matrix).level;
    const incident = stampAll<Incident>(
      {
        id,
        title: input.title.trim(),
        type: input.type,
        severity: input.severity,
        severityOverride: input.severity !== matrixLevel ? input.overrideReason.trim() : '',
        matrix: input.matrix,
        status: 'investigating',
        sites: input.sites,
        summary: input.summary.trim(),
        workaround: input.workaround.trim(),
        detectedAt: input.detectedAt.toISOString(),
        declaredAt: actor.now.toISOString(),
        mitigatedAt: null,
        resolvedAt: null,
        closedAt: null,
        ...input.roles,
      },
      stamp,
    );
    await db.incidents.add(incident);
    c.put('incidents', incident);
    const icActor = { ...actor, role: 'ic' as Role };
    await logEventIn(
      db,
      c,
      incident,
      { ...actor, role: 'ops' },
      'detected',
      input.howDetected.trim(),
      input.detectedAt,
    );
    await logEventIn(
      db,
      c,
      incident,
      icActor,
      'declared',
      `Declared ${sevLabel(input.severity)}: ${incident.title}`,
    );
    await logEventIn(
      db,
      c,
      incident,
      icActor,
      'role',
      `Roles: commander ${nameOf(input.roles.ic)}, comms ${nameOf(input.roles.comms)}, operations ${nameOf(input.roles.ops)}, scribe ${nameOf(input.roles.scribe)}`,
    );
    if (incident.severityOverride) {
      await logEventIn(
        db,
        c,
        incident,
        icActor,
        'severity',
        `${sevLabel(input.severity)} set over the matrix's ${sevLabel(matrixLevel)}: ${incident.severityOverride}`,
      );
    }
    if (input.matrix.phi !== 'none') {
      const a = blankAssessment(
        id,
        localDate(input.detectedAt),
        input.matrix.phi === 'confirmed' ? 'yes' : 'unknown',
      );
      const rec = stampAll<BreachAssessment>(a, stamp);
      await db.assessments.add(rec);
      c.put('assessments', rec);
      await logEventIn(
        db,
        c,
        incident,
        icActor,
        'breach',
        'Possible PHI involvement: HIPAA breach assessment opened, clock running from detection',
      );
    }
  });
  return { id, changes: c.changes };
}

export function blankAssessment(
  id: string,
  discoveredOn: DateString | null,
  phi: BreachAssessment['phi'],
): Omit<BreachAssessment, 'stamps'> {
  const blank = { rating: null, note: '' };
  return {
    id,
    incidentId: id,
    phi,
    secured: 'unknown',
    securedNote: '',
    exception: 'none',
    exceptionNote: '',
    fNature: blank,
    fRecipient: blank,
    fAcquired: blank,
    fMitigation: blank,
    origin: 'internal',
    discoveredOn,
    baName: '',
    baNotifiedOn: null,
    baAgent: false,
    residents: {},
    insufficientContact: 0,
    holdKind: 'none',
    holdStatedOn: null,
    holdUntil: null,
    sentIndividuals: null,
    sentHhs: null,
    sentMedia: {},
    signedBy: '',
    signedAt: null,
  };
}

// Section: incident room

export async function setSeverity(
  db: IncidentDB,
  id: string,
  level: Severity,
  reason: string,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'set-severity', 'change severity');
  if (reason.trim().length < 10)
    throw new Error('Give a reason for the severity change (at least 10 characters).');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events], async () => {
    const i = await getIncident(db, id);
    if (i.severity === level) throw new Error(`Already ${sevLabel(level)}.`);
    const matrixLevel = classify(i.matrix).level;
    const next = await patchIn(
      db.incidents,
      id,
      { severity: level, severityOverride: level === matrixLevel ? '' : reason.trim() },
      actor.tick(),
    );
    c.put('incidents', next);
    await logEventIn(
      db,
      c,
      next,
      actor,
      'severity',
      `Severity ${sevLabel(i.severity)} to ${sevLabel(level)}: ${reason.trim()}`,
    );
  });
  return c.changes;
}

export async function changeStatus(db: IncidentDB, id: string, to: Status, actor: Actor): Promise<Changes> {
  need(actor, 'change-status', 'change the incident status');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.postmortems], async () => {
    const i = await getIncident(db, id);
    const pm = await db.postmortems.get(id);
    const r = lifecycleChange(i, to, actor.now.toISOString(), {
      postmortemPublished: pm?.state === 'published',
    });
    if (!r.ok) throw new Error(r.error);
    const next = await patchIn(db.incidents, id, r.patch!, actor.tick());
    c.put('incidents', next);
    await logEventIn(db, c, next, actor, 'status', r.text!);
  });
  return c.changes;
}

export async function assignRole(
  db: IncidentDB,
  id: string,
  role: Role,
  personId: string,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'assign-roles', 'assign roles');
  if (!PEOPLE.some((p) => p.id === personId)) throw new Error('Unknown person.');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events], async () => {
    const i = await getIncident(db, id);
    if (i[role] === personId) return;
    const next = await patchIn(db.incidents, id, { [role]: personId } as Partial<Incident>, actor.tick());
    c.put('incidents', next);
    await logEventIn(
      db,
      c,
      next,
      actor,
      'role',
      `${ROLE_INFO[role].label}: ${nameOf(i[role])} hands over to ${nameOf(personId)}`,
    );
  });
  return c.changes;
}

export async function editIncident(
  db: IncidentDB,
  id: string,
  patch: Partial<Pick<Incident, 'summary' | 'workaround' | 'title'>>,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'add-timeline', 'edit the incident');
  const c = new Collector();
  await db.transaction('rw', [db.incidents], async () => {
    c.put('incidents', await patchIn(db.incidents, id, patch, actor.tick()));
  });
  return c.changes;
}

export async function logEvent(
  db: IncidentDB,
  id: string,
  entry: { kind: EventKind; text: string; at: Date },
  actor: Actor,
): Promise<Changes> {
  need(actor, 'add-timeline', 'write on the timeline');
  if (!['event', 'decision', 'action', 'note'].includes(entry.kind))
    throw new Error('That entry type is added by the system.');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events], async () => {
    const i = await getIncident(db, id);
    if (entry.at.getTime() < Date.parse(i.detectedAt) - 7 * 86_400_000)
      throw new Error('That time is long before detection.');
    await logEventIn(db, c, i, actor, entry.kind, entry.text.trim(), entry.at);
  });
  return c.changes;
}

export async function postUpdate(
  db: IncidentDB,
  id: string,
  audience: Audience,
  text: string,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'post-update', 'post stakeholder updates');
  if (text.trim().length < 20) throw new Error('The update is too short to be useful.');
  if (/\[[^\]\n]{1,60}\]/.test(text))
    throw new Error('Fill in or remove every [placeholder] before posting.');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events], async () => {
    const i = await getIncident(db, id);
    await logEventIn(db, c, i, actor, 'update', text.trim(), undefined, audience);
  });
  return c.changes;
}

export async function setCheck(
  db: IncidentDB,
  incidentId: string,
  stepId: string,
  state: RunbookCheck['state'],
  note: string,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'check-runbook', 'tick runbook steps');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.checks], async () => {
    const i = await getIncident(db, incidentId);
    const step = RUNBOOKS[i.type].steps.find((s) => s.id === stepId);
    if (!step) throw new Error('That step is not in this runbook.');
    if (state === 'skipped' && note.trim().length < 5) throw new Error('Say why the step does not apply.');
    const key = checkId(incidentId, stepId);
    const stamp = actor.tick();
    const cur = await db.checks.get(key);
    const values = { state, by: i[actor.role], at: actor.now.toISOString(), note: note.trim() };
    const next = cur
      ? applyPatch(cur, values, stamp)
      : stampAll<RunbookCheck>({ id: key, incidentId, stepId, ...values }, stamp);
    await db.checks.put(next);
    c.put('checks', next);
    const verb = state === 'done' ? 'Done' : state === 'skipped' ? 'Not applicable' : 'Reopened';
    await logEventIn(
      db,
      c,
      i,
      actor,
      'runbook',
      `${verb}: ${step.text}${state === 'skipped' ? ` (${note.trim()})` : ''}`,
    );
  });
  return c.changes;
}

// Section: breach assessment

export async function openAssessment(db: IncidentDB, incidentId: string, actor: Actor): Promise<Changes> {
  need(actor, 'edit-breach', 'open a breach assessment');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.assessments], async () => {
    const i = await getIncident(db, incidentId);
    if (await db.assessments.get(incidentId)) return;
    const rec = stampAll<BreachAssessment>(
      blankAssessment(incidentId, localDate(i.detectedAt), 'unknown'),
      actor.tick(),
    );
    await db.assessments.add(rec);
    c.put('assessments', rec);
    await logEventIn(db, c, i, actor, 'breach', 'HIPAA breach assessment opened');
  });
  return c.changes;
}

type AssessmentPatch = Partial<
  Omit<BreachAssessment, 'id' | 'stamps' | 'incidentId' | 'signedBy' | 'signedAt'>
>;

function validateAssessmentPatch(p: AssessmentPatch) {
  for (const k of [
    'discoveredOn',
    'baNotifiedOn',
    'holdStatedOn',
    'holdUntil',
    'sentIndividuals',
    'sentHhs',
  ] as const) {
    const v = p[k];
    if (v !== undefined && v !== null && !isDateString(v)) throw new Error('Use a valid date.');
  }
  if (p.residents) {
    for (const [state, n] of Object.entries(p.residents)) {
      if (!/^[A-Z]{2}$/.test(state) || !Number.isInteger(n) || n < 0)
        throw new Error('Counts must be whole numbers per two-letter state code.');
    }
  }
  if (
    p.insufficientContact !== undefined &&
    (!Number.isInteger(p.insufficientContact) || p.insufficientContact < 0)
  ) {
    throw new Error('Use a whole number.');
  }
}

/** Edits answers. Any edit to a signed assessment clears the signature, so the record always shows what was signed. */
export async function patchAssessment(
  db: IncidentDB,
  incidentId: string,
  patch: AssessmentPatch,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'edit-breach', 'edit the breach assessment');
  validateAssessmentPatch(patch);
  const c = new Collector();
  await db.transaction('rw', [db.assessments], async () => {
    const cur = await db.assessments.get(incidentId);
    if (!cur) throw new Error('No breach assessment for this incident.');
    const notices = Object.keys(patch).every((k) => k.startsWith('sent'));
    const extra = cur.signedAt && !notices ? { signedBy: '', signedAt: null } : {};
    c.put('assessments', await patchIn(db.assessments, incidentId, { ...patch, ...extra }, actor.tick()));
  });
  return c.changes;
}

export async function signAssessment(db: IncidentDB, incidentId: string, actor: Actor): Promise<Changes> {
  need(actor, 'sign-breach', 'sign the breach determination');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.assessments], async () => {
    const i = await getIncident(db, incidentId);
    const a = await db.assessments.get(incidentId);
    if (!a) throw new Error('No breach assessment for this incident.');
    const d = determine(a);
    if (d.kind === 'open') throw new Error(`Cannot sign yet: ${d.missing.join('; ')}.`);
    if (d.kind === 'presumed-breach')
      throw new Error(`Cannot sign a presumed breach: ${d.missing.join('; ')}.`);
    if (d.reportable && !coveredEntityDiscovery(a).on) throw new Error('Enter the discovery date first.');
    const next = await patchIn(
      db.assessments,
      incidentId,
      { signedBy: i.ic, signedAt: actor.now.toISOString() },
      actor.tick(),
    );
    c.put('assessments', next);
    await logEventIn(db, c, i, actor, 'breach', `Breach determination signed: ${d.summary}`);
  });
  return c.changes;
}

export type NoticeKey = 'individuals' | 'hhs' | `media:${string}`;

export async function recordNotice(
  db: IncidentDB,
  incidentId: string,
  key: NoticeKey,
  on: DateString | null,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'edit-breach', 'record notices');
  if (on !== null && !isDateString(on)) throw new Error('Use a valid date.');
  if (on !== null && on > localDate(actor.now)) throw new Error('A notice cannot be sent in the future.');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.assessments], async () => {
    const i = await getIncident(db, incidentId);
    const a = await db.assessments.get(incidentId);
    if (!a) throw new Error('No breach assessment for this incident.');
    if (!determine(a).reportable) throw new Error('No notices are owed for this determination.');
    let patch: Partial<BreachAssessment>;
    let label: string;
    if (key === 'individuals') {
      patch = { sentIndividuals: on };
      label = 'Notice to individuals';
    } else if (key === 'hhs') {
      patch = { sentHhs: on };
      label = 'Notice to HHS';
    } else {
      const state = key.slice(6);
      const media = { ...a.sentMedia };
      if (on) media[state] = on;
      else delete media[state];
      patch = { sentMedia: media };
      label = `Media notice for ${state}`;
    }
    c.put('assessments', await patchIn(db.assessments, incidentId, patch, actor.tick()));
    await logEventIn(db, c, i, actor, 'breach', on ? `${label} sent ${on}` : `${label}: sent date cleared`);
  });
  return c.changes;
}

/** Files the annual HHS report: marks every under-500 breach discovered in `year` as reported. */
export async function fileAnnualReport(
  db: IncidentDB,
  year: number,
  on: DateString,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'sign-breach', 'file the annual HHS report');
  if (!isDateString(on) || on > localDate(actor.now))
    throw new Error('Use a valid date that is not in the future.');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.assessments], async () => {
    const all = await db.assessments.toArray();
    const due = all.filter((a) => {
      const d = coveredEntityDiscovery(a).on;
      return (
        determine(a).reportable &&
        d &&
        Number(d.slice(0, 4)) === year &&
        totalAffected(a) > 0 &&
        totalAffected(a) < 500 &&
        !a.sentHhs
      );
    });
    if (!due.length) throw new Error(`Nothing left to report for ${year}.`);
    const stamp = actor.tick();
    for (const a of due) {
      const next = applyPatch(a, { sentHhs: on }, stamp);
      await db.assessments.put(next);
      c.put('assessments', next);
      const i = await getIncident(db, a.incidentId);
      await logEventIn(
        db,
        c,
        i,
        actor,
        'breach',
        `Included in the ${year} annual HHS breach report filed ${on} (due ${annualHhsDue(`${year}-01-01`)})`,
      );
    }
  });
  return c.changes;
}

// Section: postmortem

function runbookCounts(i: Incident, checks: RunbookCheck[]) {
  const p = progress(i.type, i.id, checks);
  return { done: p.done + p.skipped, total: p.total };
}

export async function startPostmortem(db: IncidentDB, incidentId: string, actor: Actor): Promise<Changes> {
  need(actor, 'edit-postmortem', 'start the postmortem');
  const c = new Collector();
  await db.transaction(
    'rw',
    [db.incidents, db.events, db.postmortems, db.assessments, db.checks],
    async () => {
      const i = await getIncident(db, incidentId);
      if (await db.postmortems.get(incidentId)) return;
      const events = await db.events.where('incidentId').equals(incidentId).toArray();
      const a = await db.assessments.get(incidentId);
      const checks = await db.checks.where('incidentId').equals(incidentId).toArray();
      const pm = stampAll<Postmortem>(
        newPostmortem({
          incident: i,
          events,
          name: nameOf,
          breachSummary: a ? determine(a).summary : null,
          runbook: runbookCounts(i, checks),
          now: actor.now.getTime(),
        }),
        actor.tick(),
      );
      await db.postmortems.add(pm);
      c.put('postmortems', pm);
      await logEventIn(db, c, i, actor, 'note', 'Postmortem draft started, filled from the timeline');
    },
  );
  return c.changes;
}

/** Refills the summary, impact, detection and response sections from the current timeline. */
export async function refillPostmortem(db: IncidentDB, incidentId: string, actor: Actor): Promise<Changes> {
  need(actor, 'edit-postmortem', 'edit the postmortem');
  const c = new Collector();
  await db.transaction(
    'rw',
    [db.incidents, db.events, db.postmortems, db.assessments, db.checks],
    async () => {
      const i = await getIncident(db, incidentId);
      const pm = await db.postmortems.get(incidentId);
      if (!pm) throw new Error('Start the postmortem first.');
      if (pm.state === 'published')
        throw new Error('Published postmortems are locked. Reopen it as a draft first.');
      const events = await db.events.where('incidentId').equals(incidentId).toArray();
      const a = await db.assessments.get(incidentId);
      const checks = await db.checks.where('incidentId').equals(incidentId).toArray();
      const fields = draftFields({
        incident: i,
        events,
        name: nameOf,
        breachSummary: a ? determine(a).summary : null,
        runbook: runbookCounts(i, checks),
        now: actor.now.getTime(),
      });
      c.put('postmortems', await patchIn(db.postmortems, incidentId, fields, actor.tick()));
    },
  );
  return c.changes;
}

type PmPatch = Partial<
  Pick<
    Postmortem,
    | 'summary'
    | 'impact'
    | 'detection'
    | 'response'
    | 'wentWell'
    | 'wentPoorly'
    | 'factors'
    | 'problem'
    | 'whys'
    | 'lessons'
  >
>;

export async function patchPostmortem(
  db: IncidentDB,
  incidentId: string,
  patch: PmPatch,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'edit-postmortem', 'edit the postmortem');
  const c = new Collector();
  await db.transaction('rw', [db.postmortems], async () => {
    const pm = await db.postmortems.get(incidentId);
    if (!pm) throw new Error('Start the postmortem first.');
    if (pm.state === 'published')
      throw new Error('Published postmortems are locked. Reopen it as a draft first.');
    c.put('postmortems', await patchIn(db.postmortems, incidentId, patch, actor.tick()));
  });
  return c.changes;
}

export async function publishPostmortem(
  db: IncidentDB,
  incidentId: string,
  publish: boolean,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'publish-postmortem', publish ? 'publish the postmortem' : 'reopen the postmortem');
  const c = new Collector();
  await db.transaction('rw', [db.incidents, db.events, db.postmortems, db.actions], async () => {
    const i = await getIncident(db, incidentId);
    const pm = await db.postmortems.get(incidentId);
    if (!pm) throw new Error('Start the postmortem first.');
    if (publish) {
      if (i.status !== 'resolved' && i.status !== 'closed')
        throw new Error('Resolve the incident before publishing its postmortem.');
      const actions = await db.actions.where('incidentId').equals(incidentId).toArray();
      const blockers = publishBlockers(pm, actions, PEOPLE);
      if (blockers.length) throw new Error(`Not ready to publish: ${blockers.join(' ')}`);
    }
    const next = await patchIn(
      db.postmortems,
      incidentId,
      publish
        ? { state: 'published', publishedAt: actor.now.toISOString(), publishedBy: i.ic }
        : { state: 'draft', publishedAt: null, publishedBy: '' },
      actor.tick(),
    );
    c.put('postmortems', next);
    await logEventIn(
      db,
      c,
      i,
      actor,
      'note',
      publish ? 'Postmortem published' : 'Postmortem reopened as a draft',
    );
  });
  return c.changes;
}

// Section: action items

export async function addAction(
  db: IncidentDB,
  incidentId: string,
  input: NewActionInput,
  actor: Actor,
): Promise<{ id: string; changes: Changes }> {
  need(actor, 'manage-actions', 'add action items');
  const errs = validateAction(input, localDate(actor.now));
  if (errs.length) throw new Error(errs.join(' '));
  const c = new Collector();
  let id = '';
  await db.transaction('rw', [db.incidents, db.events, db.actions], async () => {
    const i = await getIncident(db, incidentId);
    const keys = await db.actions.toCollection().primaryKeys();
    const n = keys.reduce((m, k) => Math.max(m, Number(k.slice(4)) || 0), 0) + 1;
    id = `ACT-${String(n).padStart(3, '0')}`;
    const rec = stampAll<ActionItem>(
      {
        id,
        incidentId,
        title: input.title.trim(),
        owner: input.owner,
        due: input.due,
        priority: input.priority,
        category: input.category,
        status: 'open',
        createdAt: actor.now.toISOString(),
        closedAt: null,
        note: '',
      },
      actor.tick(),
    );
    await db.actions.add(rec);
    c.put('actions', rec);
    await logEventIn(
      db,
      c,
      i,
      actor,
      'note',
      `Action item ${id} for ${nameOf(input.owner)}, due ${input.due}: ${rec.title}`,
    );
  });
  return { id, changes: c.changes };
}

export async function updateAction(
  db: IncidentDB,
  id: string,
  patch: Partial<Pick<ActionItem, 'title' | 'owner' | 'due' | 'priority'>>,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'manage-actions', 'edit action items');
  const c = new Collector();
  await db.transaction('rw', [db.actions], async () => {
    const cur = await db.actions.get(id);
    if (!cur) throw new Error(`${id} not found.`);
    const merged = { ...cur, ...patch };
    const errs = validateAction(merged, localDate(actor.now), false);
    if (errs.length) throw new Error(errs.join(' '));
    c.put('actions', await patchIn(db.actions, id, patch, actor.tick()));
  });
  return c.changes;
}

export async function setActionStatus(
  db: IncidentDB,
  id: string,
  to: ActionStatus,
  note: string,
  actor: Actor,
): Promise<Changes> {
  need(actor, 'manage-actions', 'change action items');
  const c = new Collector();
  await db.transaction('rw', [db.actions], async () => {
    const cur = await db.actions.get(id);
    if (!cur) throw new Error(`${id} not found.`);
    const r = transitionAction(cur, to, actor.now.toISOString(), note);
    if (!r.ok) throw new Error(r.error);
    c.put('actions', await patchIn(db.actions, id, r.patch!, actor.tick()));
  });
  return c.changes;
}
