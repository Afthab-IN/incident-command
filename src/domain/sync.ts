/**
 * Cross-tab sync. Every open tab is a "node". Editable records carry a hybrid logical clock (HLC)
 * stamp per field, so two people editing different fields of the same incident never overwrite each
 * other, and two edits to the same field resolve the same way in every tab (last writer wins, ties
 * broken by node id). Timeline entries are append-only and merge as a set.
 *
 * The merge is commutative, associative and idempotent, so the order in which a tab hears about
 * changes does not matter.
 */
import type { Stamped, TimelineEvent } from './types';

const META_KEYS = new Set(['id', 'stamps']);

/** Stamps sort as strings: zero-padded base-36 wall time, counter, then node id. */
export function encodeStamp(ms: number, counter: number, node: string): string {
  return `${Math.max(0, Math.floor(ms)).toString(36).padStart(9, '0')}.${counter.toString(36).padStart(4, '0')}.${node}`;
}

export function decodeStamp(s: string): { ms: number; counter: number; node: string } {
  const [ms, counter, ...node] = s.split('.');
  return { ms: parseInt(ms ?? '0', 36), counter: parseInt(counter ?? '0', 36), node: node.join('.') };
}

export class HybridClock {
  private lastMs = 0;
  private counter = 0;
  readonly node: string;
  private readonly now: () => number;

  constructor(node: string, now: () => number = Date.now) {
    this.node = node;
    this.now = now;
  }

  /** A stamp strictly greater than every stamp this clock has issued or observed. */
  tick(): string {
    const wall = this.now();
    if (wall > this.lastMs) {
      this.lastMs = wall;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
    return encodeStamp(this.lastMs, this.counter, this.node);
  }

  /** Moves the clock past a stamp seen from another tab, so our next write sorts after it. */
  observe(stamp: string): void {
    const r = decodeStamp(stamp);
    if (r.ms > this.lastMs) {
      this.lastMs = r.ms;
      this.counter = r.counter;
    } else if (r.ms === this.lastMs && r.counter > this.counter) {
      this.counter = r.counter;
    }
  }
}

/** Creates a stamped record: every field carries the creation stamp. */
export function stampAll<T extends Stamped>(rec: Omit<T, 'stamps'>, stamp: string): T {
  const stamps: Record<string, string> = {};
  for (const k of Object.keys(rec)) if (!META_KEYS.has(k)) stamps[k] = stamp;
  return { ...rec, stamps } as T;
}

/**
 * Applies a local edit. A field is written only if this stamp is newer than the one already on the
 * field; an older edit (for example a delayed message) is ignored field by field.
 */
export function applyPatch<T extends Stamped>(
  rec: T,
  patch: Partial<Omit<T, 'id' | 'stamps'>>,
  stamp: string,
): T {
  const next = { ...rec, stamps: { ...rec.stamps } } as T & Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (META_KEYS.has(k) || v === undefined) continue;
    if ((rec.stamps[k] ?? '') < stamp) {
      (next as Record<string, unknown>)[k] = v;
      next.stamps[k] = stamp;
    }
  }
  return next;
}

/** Field-wise last-writer-wins merge of two copies of the same record. */
export function mergeRecords<T extends Stamped>(a: T | undefined, b: T): T {
  if (!a) return b;
  if (a.id !== b.id) throw new Error(`Cannot merge ${a.id} with ${b.id}`);
  const out = { id: a.id, stamps: {} as Record<string, string> } as Record<string, unknown> & Stamped;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (META_KEYS.has(k)) continue;
    const sa = a.stamps[k] ?? '';
    const sb = b.stamps[k] ?? '';
    const winner = sb > sa ? b : a;
    out[k] = (winner as unknown as Record<string, unknown>)[k];
    const s = sb > sa ? sb : sa;
    if (s) out.stamps[k] = s;
  }
  return out as unknown as T;
}

/** Merges incoming copies into a list by id. */
export function mergeInto<T extends Stamped>(list: T[], incoming: T[]): T[] {
  if (!incoming.length) return list;
  const map = new Map(list.map((r) => [r.id, r]));
  for (const r of incoming) map.set(r.id, mergeRecords(map.get(r.id), r));
  return [...map.values()];
}

export function compareEvents(a: TimelineEvent, b: TimelineEvent): number {
  return a.at.localeCompare(b.at) || a.loggedAt.localeCompare(b.loggedAt) || a.id.localeCompare(b.id);
}

/** Timeline entries are immutable, so merging is a set union by id, kept in time order. */
export function mergeEvents(list: TimelineEvent[], incoming: TimelineEvent[]): TimelineEvent[] {
  if (!incoming.length) return list;
  const map = new Map(list.map((e) => [e.id, e]));
  for (const e of incoming) if (!map.has(e.id)) map.set(e.id, e);
  return [...map.values()].sort(compareEvents);
}

/** The newest stamp on a record, so a tab can advance its clock past it. */
export function newestStamp(rec: Stamped): string {
  let max = '';
  for (const s of Object.values(rec.stamps)) if (s > max) max = s;
  return max;
}

export interface Presence {
  tab: string;
  personId: string;
  role: string;
  incidentId: string | null;
  seenAt: number;
}

export const PRESENCE_TTL_MS = 12_000;

/** Tabs that have announced themselves recently, excluding this one. */
export function livePeers(peers: Presence[], self: string, now: number): Presence[] {
  return peers
    .filter((p) => p.tab !== self && now - p.seenAt <= PRESENCE_TTL_MS)
    .sort((a, b) => a.tab.localeCompare(b.tab));
}

export function upsertPresence(peers: Presence[], p: Presence): Presence[] {
  return [...peers.filter((x) => x.tab !== p.tab), p];
}

export type SyncMessage =
  | { type: 'put'; from: string; table: StampedTable; records: Stamped[] }
  | { type: 'events'; from: string; events: TimelineEvent[] }
  | { type: 'presence'; from: string; presence: Presence }
  | { type: 'bye'; from: string }
  | { type: 'reset'; from: string };

export type StampedTable = 'incidents' | 'actions' | 'postmortems' | 'checks' | 'assessments';

const TABLES: readonly string[] = ['incidents', 'actions', 'postmortems', 'checks', 'assessments'];

/** Messages arrive from other tabs: validate the shape before trusting them. */
export function isSyncMessage(x: unknown): x is SyncMessage {
  if (!x || typeof x !== 'object') return false;
  const m = x as Record<string, unknown>;
  if (typeof m.from !== 'string') return false;
  switch (m.type) {
    case 'put':
      return typeof m.table === 'string' && TABLES.includes(m.table) && Array.isArray(m.records);
    case 'events':
      return Array.isArray(m.events);
    case 'presence':
      return !!m.presence && typeof m.presence === 'object';
    case 'bye':
    case 'reset':
      return true;
    default:
      return false;
  }
}
