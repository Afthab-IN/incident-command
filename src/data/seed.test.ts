import { describe, expect, it } from 'vitest';
import { determine, obligations } from '../domain/breach';
import { isActive } from '../domain/lifecycle';
import { publishBlockers } from '../domain/postmortem';
import { classify } from '../domain/severity';
import { localDate } from '../domain/time';
import { PEOPLE } from './people';
import { buildSeed, SEED_TITLES } from './seed';

const NOW = new Date(2026, 11, 30, 14, 5, 30);
const seed = buildSeed(NOW);
const byTitle = (t: string) => seed.incidents.find((i) => i.title === t)!;

describe('seed', () => {
  it('is deterministic for the same moment', () => {
    expect(JSON.stringify(buildSeed(NOW))).toBe(JSON.stringify(seed));
  });

  it('has three active incidents and a year of history', () => {
    const active = seed.incidents.filter(isActive).map((i) => i.title);
    expect(active.sort()).toEqual([SEED_TITLES.laptop, SEED_TITLES.ransomware].sort());
    expect(seed.incidents.length).toBeGreaterThanOrEqual(20);
    const oldest = Math.min(...seed.incidents.map((i) => Date.parse(i.detectedAt)));
    expect(NOW.getTime() - oldest).toBeGreaterThan(365 * 86_400_000);
  });

  it('numbers incidents per calendar year in detection order', () => {
    const ids = [...seed.incidents].sort((a, b) => a.detectedAt.localeCompare(b.detectedAt)).map((i) => i.id);
    expect(ids[0]).toBe('INC-2025-001');
    expect(new Set(ids).size).toBe(ids.length);
    expect(byTitle(SEED_TITLES.ransomware).id).toMatch(/^INC-2026-\d{3}$/);
  });

  it('puts every timestamp in the past and keeps declarations after detection', () => {
    for (const i of seed.incidents) {
      expect(Date.parse(i.declaredAt)).toBeGreaterThanOrEqual(Date.parse(i.detectedAt));
      for (const t of [i.mitigatedAt, i.resolvedAt, i.closedAt])
        if (t) expect(Date.parse(t)).toBeLessThan(NOW.getTime());
    }
    for (const e of seed.events) expect(Date.parse(e.at)).toBeLessThanOrEqual(NOW.getTime());
  });

  it('records a reason whenever severity differs from the matrix', () => {
    for (const i of seed.incidents) {
      if (i.severity !== classify(i.matrix).level) expect(i.severityOverride.length).toBeGreaterThan(10);
      else expect(i.severityOverride).toBe('');
    }
  });

  it('only uses known people and .example-free plain text', () => {
    const ids = new Set(PEOPLE.map((p) => p.id));
    for (const i of seed.incidents)
      for (const r of [i.ic, i.comms, i.ops, i.scribe]) expect(ids.has(r)).toBe(true);
    for (const a of seed.actions) expect(ids.has(a.owner)).toBe(true);
    expect(JSON.stringify(seed)).not.toMatch(/https?:\/\//);
  });

  it('has a running breach clock with HHS and media notice due', () => {
    const phish = byTitle(SEED_TITLES.phishBreach);
    const a = seed.assessments.find((x) => x.incidentId === phish.id)!;
    expect(determine(a).kind).toBe('breach');
    const o = obligations(a, localDate(NOW));
    expect(o.hhs?.route).toBe('immediate');
    expect(o.media.map((m) => m.key)).toEqual(['media:NC']);
    expect(o.individuals?.status).toBe('open');
    expect(o.substitute).toBe('web-or-media');
  });

  it('shows a presumed breach for the live ransomware and the safe harbor for the encrypted laptop', () => {
    const rw = seed.assessments.find((x) => x.incidentId === byTitle(SEED_TITLES.ransomware).id)!;
    expect(determine(rw).kind).toBe('presumed-breach');
    const lap = seed.assessments.find((x) => x.incidentId === byTitle(SEED_TITLES.laptop).id)!;
    expect(determine(lap).kind).toBe('secured');
  });

  it("logs this year's small breaches for the annual HHS report, and has last year's already filed", () => {
    const small = seed.assessments.filter((a) => {
      const o = obligations(a, localDate(NOW));
      return o.hhs?.route === 'annual';
    });
    const open = small.filter((a) => !a.sentHhs).map((a) => a.discoveredOn?.slice(0, 4));
    const filed = small.filter((a) => a.sentHhs);
    expect(open.length).toBeGreaterThanOrEqual(2);
    expect(filed.length).toBeGreaterThanOrEqual(1);
    for (const a of filed) expect(obligations(a, localDate(NOW)).hhs?.status).toBe('met');
  });

  it('includes a business associate breach notified within 60 days', () => {
    const ba = seed.assessments.find((a) => a.origin === 'business-associate')!;
    const o = obligations(ba, localDate(NOW));
    expect(o.baNotice?.status).toBe('met');
    expect(o.individuals?.status).toBe('met');
  });

  it('has publishable published postmortems and a draft still blocked', () => {
    for (const pm of seed.postmortems.filter((p) => p.state === 'published')) {
      expect(publishBlockers(pm, seed.actions, PEOPLE)).toEqual([]);
    }
    const draft = seed.postmortems.find((p) => p.state === 'draft')!;
    expect(publishBlockers(draft, seed.actions, PEOPLE).length).toBeGreaterThan(0);
  });

  it('closes SEV1 and SEV2 incidents only with a published postmortem', () => {
    for (const i of seed.incidents.filter((x) => x.status === 'closed' && x.severity <= 2)) {
      expect(seed.postmortems.find((p) => p.incidentId === i.id)?.state).toBe('published');
    }
  });

  it('has overdue, open and closed action items', () => {
    const today = localDate(NOW);
    expect(seed.actions.some((a) => a.status === 'open' && a.due < today)).toBe(true);
    expect(seed.actions.some((a) => a.status === 'done')).toBe(true);
    expect(seed.actions.some((a) => a.status === 'wont-do' && a.note.length > 10)).toBe(true);
  });
});
