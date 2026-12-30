import { describe, expect, it } from 'vitest';
import {
  applyPatch,
  decodeStamp,
  encodeStamp,
  HybridClock,
  isSyncMessage,
  livePeers,
  mergeEvents,
  mergeInto,
  mergeRecords,
  newestStamp,
  stampAll,
  upsertPresence,
  type Presence,
} from './sync';
import type { Stamped, TimelineEvent } from './types';

interface Rec extends Stamped {
  title: string;
  status: string;
  owner: string;
}

const base = (stamp: string): Rec =>
  stampAll<Rec>({ id: 'R1', title: 'Restore file server', status: 'open', owner: 'P1' }, stamp);

describe('hybrid logical clock', () => {
  it('round-trips a stamp', () => {
    expect(decodeStamp(encodeStamp(1767100000000, 7, 'tab-a'))).toEqual({
      ms: 1767100000000,
      counter: 7,
      node: 'tab-a',
    });
  });

  it('sorts by time, then counter, then node, as plain strings', () => {
    const a = encodeStamp(1000, 0, 'b');
    const b = encodeStamp(1000, 1, 'a');
    const c = encodeStamp(1001, 0, 'a');
    expect([c, b, a].sort()).toEqual([a, b, c]);
  });

  it('is strictly increasing even when the wall clock stalls or goes backwards', () => {
    let wall = 5000;
    const clock = new HybridClock('a', () => wall);
    const s1 = clock.tick();
    const s2 = clock.tick();
    wall = 4000;
    const s3 = clock.tick();
    expect(s1 < s2 && s2 < s3).toBe(true);
  });

  it('moves past a stamp observed from another tab', () => {
    const clock = new HybridClock('a', () => 1000);
    const remote = encodeStamp(9000, 3, 'b');
    clock.observe(remote);
    expect(clock.tick() > remote).toBe(true);
  });
});

describe('field-level last writer wins', () => {
  it('applies a newer edit and ignores a stale one', () => {
    const r = base(encodeStamp(100, 0, 'a'));
    const newer = applyPatch(r, { status: 'done' }, encodeStamp(200, 0, 'a'));
    expect(newer.status).toBe('done');
    const stale = applyPatch(newer, { status: 'open' }, encodeStamp(150, 0, 'b'));
    expect(stale.status).toBe('done');
  });

  it('keeps concurrent edits to different fields from two tabs', () => {
    const r = base(encodeStamp(100, 0, 'a'));
    const tabA = applyPatch(r, { status: 'in-progress' }, encodeStamp(200, 0, 'a'));
    const tabB = applyPatch(r, { owner: 'P2' }, encodeStamp(201, 0, 'b'));
    const merged = mergeRecords(tabA, tabB);
    expect(merged.status).toBe('in-progress');
    expect(merged.owner).toBe('P2');
    expect(merged.title).toBe('Restore file server');
  });

  it('resolves concurrent edits to the same field the same way in every tab', () => {
    const r = base(encodeStamp(100, 0, 'a'));
    const tabA = applyPatch(r, { owner: 'P3' }, encodeStamp(300, 0, 'a'));
    const tabB = applyPatch(r, { owner: 'P4' }, encodeStamp(300, 0, 'b'));
    expect(mergeRecords(tabA, tabB).owner).toBe('P4');
    expect(mergeRecords(tabB, tabA).owner).toBe('P4');
  });

  it('is commutative, associative and idempotent', () => {
    const r = base(encodeStamp(100, 0, 'a'));
    const x = applyPatch(r, { status: 'done' }, encodeStamp(210, 0, 'a'));
    const y = applyPatch(r, { owner: 'P2', status: 'open' }, encodeStamp(205, 0, 'b'));
    const z = applyPatch(r, { title: 'Restore and verify file server' }, encodeStamp(220, 0, 'c'));
    const strip = (q: Rec) => JSON.stringify(Object.entries(q).sort(([k1], [k2]) => k1.localeCompare(k2)));
    expect(strip(mergeRecords(x, y))).toBe(strip(mergeRecords(y, x)));
    expect(strip(mergeRecords(mergeRecords(x, y), z))).toBe(strip(mergeRecords(x, mergeRecords(y, z))));
    expect(strip(mergeRecords(x, x))).toBe(strip(x));
    expect(mergeRecords(mergeRecords(x, y), z)).toMatchObject({
      status: 'done',
      owner: 'P2',
      title: 'Restore and verify file server',
    });
  });

  it('refuses to merge different records', () => {
    expect(() => mergeRecords(base('1'), { ...base('1'), id: 'R2' })).toThrow(/Cannot merge/);
  });

  it('adds new records and merges known ones by id', () => {
    const r1 = base(encodeStamp(100, 0, 'a'));
    const r2 = stampAll<Rec>(
      { id: 'R2', title: 'Rotate keys', status: 'open', owner: 'P1' },
      encodeStamp(100, 0, 'a'),
    );
    const out = mergeInto([r1], [applyPatch(r1, { status: 'done' }, encodeStamp(150, 0, 'b')), r2]);
    expect(out.map((r) => [r.id, r.status])).toEqual([
      ['R1', 'done'],
      ['R2', 'open'],
    ]);
  });

  it('reports the newest stamp on a record', () => {
    const r = applyPatch(base(encodeStamp(100, 0, 'a')), { owner: 'P9' }, encodeStamp(500, 2, 'b'));
    expect(newestStamp(r)).toBe(encodeStamp(500, 2, 'b'));
  });
});

describe('timeline merge', () => {
  const ev = (id: string, at: string, loggedAt = at): TimelineEvent => ({
    id,
    incidentId: 'INC-1',
    at,
    loggedAt,
    kind: 'note',
    text: id,
    by: 'P1',
    role: 'scribe',
  });

  it('unions entries from two tabs without duplicates, in time order', () => {
    const local = [ev('a', '2026-12-30T09:00:00Z'), ev('c', '2026-12-30T09:10:00Z')];
    const incoming = [ev('b', '2026-12-30T09:05:00Z'), ev('c', '2026-12-30T09:10:00Z')];
    expect(mergeEvents(local, incoming).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('orders backdated entries by when they happened, then when logged', () => {
    const out = mergeEvents(
      [ev('late-log', '2026-12-30T09:00:00Z', '2026-12-30T09:30:00Z')],
      [ev('early-log', '2026-12-30T09:00:00Z', '2026-12-30T09:01:00Z')],
    );
    expect(out.map((e) => e.id)).toEqual(['early-log', 'late-log']);
  });
});

describe('presence', () => {
  const p = (tab: string, seenAt: number): Presence => ({
    tab,
    personId: 'P1',
    role: 'ic',
    incidentId: null,
    seenAt,
  });

  it('lists live peers but not this tab or stale tabs', () => {
    const peers = [p('self', 1000), p('b', 1000), p('stale', -20_000), p('a', 900)];
    expect(livePeers(peers, 'self', 5000).map((x) => x.tab)).toEqual(['a', 'b']);
  });

  it("replaces a tab's earlier announcement", () => {
    expect(upsertPresence([p('a', 1), p('b', 1)], p('a', 2))).toEqual([p('b', 1), p('a', 2)]);
  });
});

describe('message validation', () => {
  it('accepts well-formed messages and rejects junk', () => {
    expect(isSyncMessage({ type: 'put', from: 't', table: 'incidents', records: [] })).toBe(true);
    expect(isSyncMessage({ type: 'put', from: 't', table: 'people', records: [] })).toBe(false);
    expect(isSyncMessage({ type: 'events', from: 't', events: [] })).toBe(true);
    expect(isSyncMessage({ type: 'nope', from: 't' })).toBe(false);
    expect(isSyncMessage(null)).toBe(false);
    expect(isSyncMessage({ type: 'reset' })).toBe(false);
  });
});
