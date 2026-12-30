/**
 * The scribe's quick-add line. Plain text logs an event at the current time. Optional prefixes:
 *
 *   d: Rolled back the firewall change       a decision
 *   a: Rafael pulling Roanoke switch uplinks  an action
 *   n: Vendor case number 88123              a note
 *   e: EDR shows 4 more hosts                an event (the default)
 *   14:05 EDR alert fired                    backdated to 14:05 today (yesterday if that is still ahead)
 *   -15m First call from the front desk      backdated 15 minutes (also -2h)
 *
 * Prefixes can be combined in either order: "d: 14:05 Shut down the file share".
 */
import type { EventKind } from './types';

export type QuickKind = Extract<EventKind, 'event' | 'decision' | 'action' | 'note'>;

export const QUICK_PREFIX: Record<string, QuickKind> = { e: 'event', d: 'decision', a: 'action', n: 'note' };

export type QuickAddResult =
  { ok: true; kind: QuickKind; text: string; at: Date } | { ok: false; error: string };

const KIND_RE = /^([edan]):\s*/i;
const CLOCK_RE = /^([01]?\d|2[0-3]):([0-5]\d)\s+/;
const REL_RE = /^-(\d{1,4})([mh])\s+/i;

export function parseQuickAdd(raw: string, now: Date, defaultKind: QuickKind = 'event'): QuickAddResult {
  let s = raw.trim();
  let kind: QuickKind = defaultKind;
  let at = new Date(now);
  let timeSet = false;
  let kindSet = false;

  for (let pass = 0; pass < 2; pass++) {
    const k = KIND_RE.exec(s);
    if (k && !kindSet) {
      kind = QUICK_PREFIX[k[1]!.toLowerCase()]!;
      kindSet = true;
      s = s.slice(k[0].length);
      continue;
    }
    if (timeSet) break;
    const c = CLOCK_RE.exec(s);
    if (c) {
      const d = new Date(now);
      d.setHours(Number(c[1]), Number(c[2]), 0, 0);
      if (d.getTime() > now.getTime()) d.setDate(d.getDate() - 1);
      at = d;
      timeSet = true;
      s = s.slice(c[0].length);
      continue;
    }
    const r = REL_RE.exec(s);
    if (r) {
      const n = Number(r[1]);
      const ms = r[2]!.toLowerCase() === 'h' ? n * 3_600_000 : n * 60_000;
      if (ms > 7 * 86_400_000) return { ok: false, error: 'Backdating is limited to 7 days.' };
      at = new Date(now.getTime() - ms);
      timeSet = true;
      s = s.slice(r[0].length);
      continue;
    }
  }

  const text = s.trim();
  if (!text) return { ok: false, error: 'Type what happened.' };
  if (text.length > 500) return { ok: false, error: 'Keep a timeline entry under 500 characters.' };
  return { ok: true, kind, text, at };
}
