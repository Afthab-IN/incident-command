import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { determine, obligations } from '../domain/breach';
import { defaultMatrix } from '../domain/severity';
import { HybridClock, mergeEvents, mergeInto } from '../domain/sync';
import { localDate } from '../domain/time';
import type { Role } from '../domain/types';
import { IncidentDB } from './db';
import { DEFAULT_ROLES } from './people';
import * as repo from './repo';
import { SEED_TITLES } from './seed';

let db: IncidentDB;
let n = 0;
const NOW = new Date(2026, 11, 30, 14, 5);
const clock = new HybridClock('test', () => NOW.getTime());
const as = (role: Role, now = NOW): repo.Actor => ({ role, tick: () => clock.tick(), now });

beforeEach(async () => {
  db = new IncidentDB(`test-${n++}`);
  await repo.ensureSeeded(db, NOW);
});

const idOf = async (title: string) => (await db.incidents.toArray()).find((i) => i.title === title)!.id;

const declareInput = (over: Partial<repo.DeclareInput> = {}): repo.DeclareInput => ({
  type: 'misdirected-phi',
  title: 'Visit summary emailed to the wrong address',
  sites: ['AVL'],
  detectedAt: new Date(NOW.getTime() - 20 * 60_000),
  howDetected: 'Patient called to say they never got their summary',
  matrix: defaultMatrix('misdirected-phi'),
  severity: 2,
  overrideReason: '',
  summary: 'A visit summary went to a mistyped address.',
  workaround: 'Summary re-sent.',
  roles: DEFAULT_ROLES,
  ...over,
});

describe('repository (IndexedDB)', () => {
  it('seeds once, even when two tabs race to seed', async () => {
    const before = await repo.loadSnapshot(db);
    await Promise.all([repo.ensureSeeded(db, NOW), repo.ensureSeeded(db, new Date(NOW.getTime() + 60_000))]);
    const after = await repo.loadSnapshot(db);
    expect(after.incidents.length).toBe(before.incidents.length);
    expect(after.meta.seededAt).toBe(before.meta.seededAt);
  });

  it('declares an incident with the next number, a timeline and an open breach assessment', async () => {
    const { id, changes } = await repo.declare(db, declareInput(), as('ic'));
    const existing = (await db.incidents.toArray()).filter((i) => i.id.startsWith('INC-2026-')).length;
    expect(id).toBe(`INC-2026-${String(existing).padStart(3, '0')}`);
    const kinds = changes.events.map((e) => e.kind);
    expect(kinds).toEqual(['detected', 'declared', 'role', 'breach']);
    expect(changes.events[0]?.at).toBe(new Date(NOW.getTime() - 20 * 60_000).toISOString());
    const a = await db.assessments.get(id);
    expect(a?.phi).toBe('yes');
    expect(a?.discoveredOn).toBe(localDate(NOW));
    expect(determine(a!).kind).toBe('presumed-breach');
  });

  it('refuses an override without a reason and records one with it', async () => {
    await expect(repo.declare(db, declareInput({ severity: 3 }), as('ic'))).rejects.toThrow(
      /differs from the matrix/,
    );
    const { id, changes } = await repo.declare(
      db,
      declareInput({ severity: 3, overrideReason: 'Recipient is our own billing partner under a BAA.' }),
      as('ic'),
    );
    expect((await db.incidents.get(id))?.severityOverride).toMatch(/billing partner/);
    expect(changes.events.map((e) => e.kind)).toContain('severity');
  });

  it('enforces incident roles', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    await expect(repo.changeStatus(db, id, 'mitigated', as('scribe'))).rejects.toThrow(
      /Only the Incident Commander/,
    );
    await expect(
      repo.postUpdate(db, id, 'staff', 'Roanoke remains on downtime procedures until 15:00.', as('ops')),
    ).rejects.toThrow(/Incident Commander or Communications/);
    const c = await repo.postUpdate(
      db,
      id,
      'staff',
      'Roanoke remains on downtime procedures until 15:00.',
      as('comms'),
    );
    expect(c.events[0]?.by).toBe((await db.incidents.get(id))?.comms);
  });

  it('will not post an update with unfilled placeholders', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    await expect(
      repo.postUpdate(db, id, 'partners', 'Action requested from you: [describe].', as('comms')),
    ).rejects.toThrow(/placeholder/);
  });

  it('logs a backdated quick-add entry under the acting role', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    const at = new Date(NOW.getTime() - 15 * 60_000);
    const c = await repo.logEvent(
      db,
      id,
      { kind: 'decision', text: 'Keep Roanoke isolated overnight', at },
      as('scribe'),
    );
    const e = c.events[0]!;
    expect(e).toMatchObject({
      kind: 'decision',
      role: 'scribe',
      at: at.toISOString(),
      loggedAt: NOW.toISOString(),
    });
    await expect(repo.logEvent(db, id, { kind: 'status', text: 'x', at }, as('ic'))).rejects.toThrow(
      /added by the system/,
    );
  });

  it('moves through the lifecycle and refuses to close a SEV1 without a published postmortem', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    await repo.changeStatus(db, id, 'resolved', as('ic'));
    const i = await db.incidents.get(id);
    expect(i?.resolvedAt).toBe(NOW.toISOString());
    expect(i?.mitigatedAt).toBe(NOW.toISOString());
    await expect(repo.changeStatus(db, id, 'closed', as('ic'))).rejects.toThrow(/published postmortem/);
  });

  it('ticks runbook steps, needs a reason for not applicable, and logs both', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    await expect(repo.setCheck(db, id, 'rw-fbi', 'skipped', '', as('ops'))).rejects.toThrow(/does not apply/);
    const c = await repo.setCheck(db, id, 'rw-evidence', 'done', '', as('scribe'));
    expect(c.puts[0]?.records[0]).toMatchObject({ state: 'done', by: (await db.incidents.get(id))?.scribe });
    expect(c.events[0]?.text).toMatch(/^Done: Preserve evidence/);
    await expect(repo.setCheck(db, id, 'ld-lock', 'done', '', as('ops'))).rejects.toThrow(
      /not in this runbook/,
    );
  });

  it('runs the breach assessment through to a signed determination and notices', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    await expect(repo.signAssessment(db, id, as('ic'))).rejects.toThrow(/presumed breach/);
    await repo.patchAssessment(
      db,
      id,
      {
        fNature: { rating: 'high', note: 'Scanned intake forms: names, DOB, insurance cards, some SSNs.' },
        residents: { VA: 612, NC: 40 },
      },
      as('comms'),
    );
    const a1 = (await db.assessments.get(id))!;
    expect(determine(a1).kind).toBe('breach');
    const o = obligations(a1, localDate(NOW));
    expect(o.media.map((m) => m.key)).toEqual(['media:VA']);
    expect(o.hhs?.route).toBe('immediate');

    await expect(repo.signAssessment(db, id, as('comms'))).rejects.toThrow(/Only the Incident Commander/);
    await repo.signAssessment(db, id, as('ic'));
    expect((await db.assessments.get(id))?.signedAt).toBe(NOW.toISOString());

    // Recording a notice keeps the signature; changing an answer clears it.
    await repo.recordNotice(db, id, 'media:VA', localDate(NOW), as('comms'));
    expect((await db.assessments.get(id))?.signedAt).not.toBeNull();
    expect((await db.assessments.get(id))?.sentMedia).toEqual({ VA: localDate(NOW) });
    await repo.patchAssessment(db, id, { insufficientContact: 3 }, as('comms'));
    expect((await db.assessments.get(id))?.signedAt).toBeNull();
  });

  it('rejects bad assessment input and future notice dates', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    await expect(repo.patchAssessment(db, id, { residents: { Virginia: 5 } }, as('comms'))).rejects.toThrow(
      /two-letter/,
    );
    await expect(repo.patchAssessment(db, id, { discoveredOn: '2026-02-30' }, as('comms'))).rejects.toThrow(
      /valid date/,
    );
    await expect(repo.recordNotice(db, id, 'individuals', '2027-06-01', as('comms'))).rejects.toThrow(
      /future/,
    );
  });

  it('refuses notices for a determination that owes none', async () => {
    const id = await idOf(SEED_TITLES.laptop);
    await expect(repo.recordNotice(db, id, 'individuals', localDate(NOW), as('ic'))).rejects.toThrow(
      /No notices are owed/,
    );
  });

  it('files the annual HHS report for every open small breach in that year', async () => {
    const c = await repo.fileAnnualReport(db, 2026, localDate(NOW), as('ic'));
    const filed = c.puts[0]!.records.length;
    expect(filed).toBeGreaterThanOrEqual(2);
    await expect(repo.fileAnnualReport(db, 2026, localDate(NOW), as('ic'))).rejects.toThrow(/Nothing left/);
  });

  it('auto-fills a postmortem from the timeline and blocks publishing until it is complete', async () => {
    const id = await idOf(SEED_TITLES.greenville);
    await repo.startPostmortem(db, id, as('scribe'));
    const pm = (await db.postmortems.get(id))!;
    expect(pm.summary).toMatch(/^SEV2 EHR outage affecting Greenville\./);
    expect(pm.detection).toContain('First signal: Network monitor: GVL edge router unreachable');
    await expect(repo.publishPostmortem(db, id, true, as('ic'))).rejects.toThrow(/Record what went well/);

    await repo.patchPostmortem(
      db,
      id,
      {
        wentWell: 'LTE backup restored charting within 70 minutes.',
        wentPoorly: 'Phones were down until calls were forwarded.',
        factors: [{ category: 'technology', text: 'Single carrier circuit with no diverse path.' }],
        whys: [
          'The carrier fiber was cut.',
          'Greenville has one circuit.',
          'Budget for a second circuit was deferred.',
          '',
          '',
        ],
      },
      as('scribe'),
    );
    await expect(repo.publishPostmortem(db, id, true, as('scribe'))).rejects.toThrow(
      /Only the Incident Commander/,
    );
    await repo.publishPostmortem(db, id, true, as('ic'));
    expect((await db.postmortems.get(id))?.state).toBe('published');
    await expect(repo.patchPostmortem(db, id, { lessons: 'x' }, as('ic'))).rejects.toThrow(/locked/);
    await repo.changeStatus(db, id, 'closed', as('ic'));
    expect((await db.incidents.get(id))?.status).toBe('closed');
  });

  it('tracks an action item from creation to closure', async () => {
    const id = await idOf(SEED_TITLES.greenville);
    await expect(
      repo.addAction(
        db,
        id,
        { title: 'fix', owner: '', due: '2026-01-01', priority: 'P1', category: 'prevent' },
        as('ops'),
      ),
    ).rejects.toThrow(/owner/);
    const { id: aid } = await repo.addAction(
      db,
      id,
      {
        title: 'Second carrier circuit at Greenville',
        owner: 'P01',
        due: '2027-02-15',
        priority: 'P1',
        category: 'prevent',
      },
      as('ops'),
    );
    expect(aid).toMatch(/^ACT-\d{3}$/);
    await expect(repo.setActionStatus(db, aid, 'wont-do', 'no', as('ops'))).rejects.toThrow(/reason/);
    await repo.setActionStatus(db, aid, 'done', '', as('ops'));
    expect(await db.actions.get(aid)).toMatchObject({ status: 'done', closedAt: NOW.toISOString() });
  });

  it('keeps both edits when two tabs change different fields of the same incident', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    const tabA = new HybridClock('tab-a', () => NOW.getTime());
    const tabB = new HybridClock('tab-b', () => NOW.getTime());
    const a: repo.Actor = { role: 'ic', tick: () => tabA.tick(), now: NOW };
    const b: repo.Actor = { role: 'comms', tick: () => tabB.tick(), now: NOW };
    const [ca, cb] = await Promise.all([
      repo.editIncident(db, id, { workaround: 'Paper intake; scans via Asheville.' }, a),
      repo.editIncident(db, id, { summary: 'Encryption stopped at ROA-FS01.' }, b),
    ]);
    const stored = await db.incidents.get(id);
    expect(stored).toMatchObject({
      workaround: 'Paper intake; scans via Asheville.',
      summary: 'Encryption stopped at ROA-FS01.',
    });
    // A third tab hearing both broadcasts, in either order, ends up with the same record.
    const snap = await repo.loadSnapshot(db);
    const viaAB = mergeInto(
      mergeInto(snap.incidents, ca.puts[0]!.records as never),
      cb.puts[0]!.records as never,
    );
    const viaBA = mergeInto(
      mergeInto(snap.incidents, cb.puts[0]!.records as never),
      ca.puts[0]!.records as never,
    );
    expect(viaAB.find((i) => i.id === id)).toEqual(viaBA.find((i) => i.id === id));
    expect(viaAB.find((i) => i.id === id)).toEqual(stored);
  });

  it('merges timeline entries written by two tabs at once', async () => {
    const id = await idOf(SEED_TITLES.ransomware);
    const tabA = new HybridClock('tab-a', () => NOW.getTime());
    const tabB = new HybridClock('tab-b', () => NOW.getTime());
    const [ca, cb] = await Promise.all([
      repo.logEvent(
        db,
        id,
        { kind: 'note', text: 'From tab A', at: NOW },
        { role: 'scribe', tick: () => tabA.tick(), now: NOW },
      ),
      repo.logEvent(
        db,
        id,
        { kind: 'note', text: 'From tab B', at: NOW },
        { role: 'ic', tick: () => tabB.tick(), now: NOW },
      ),
    ]);
    const merged = mergeEvents(mergeEvents([], ca.events), cb.events);
    expect(merged.map((e) => e.text).sort()).toEqual(['From tab A', 'From tab B']);
    const stored = (await db.events.where('incidentId').equals(id).toArray()).filter((e) =>
      e.text.startsWith('From tab'),
    );
    expect(stored).toHaveLength(2);
  });

  it('resets to the seeded state', async () => {
    const before = await repo.loadSnapshot(db);
    await repo.declare(db, declareInput(), as('ic'));
    await repo.resetDemo(db, NOW);
    const after = await repo.loadSnapshot(db);
    expect(after.incidents.length).toBe(before.incidents.length);
    expect(after.events.length).toBe(before.events.length);
  });
});
