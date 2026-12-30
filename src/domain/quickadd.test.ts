import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickadd';

const now = new Date(2026, 11, 30, 14, 30, 15); // local time

describe('quick-add parsing', () => {
  it('logs plain text as an event now', () => {
    const r = parseQuickAdd('  EDR shows 4 more hosts  ', now);
    expect(r).toEqual({ ok: true, kind: 'event', text: 'EDR shows 4 more hosts', at: now });
  });

  it('reads kind prefixes, case-insensitively', () => {
    const kinds = ['d: x', 'A: x', 'n: x', 'e: x'].map((s) => {
      const r = parseQuickAdd(s, now);
      return r.ok ? r.kind : r.error;
    });
    expect(kinds).toEqual(['decision', 'action', 'note', 'event']);
  });

  it('uses the chosen default kind when there is no prefix', () => {
    const r = parseQuickAdd('Isolate the VLAN', now, 'decision');
    expect(r.ok && r.kind).toBe('decision');
  });

  it('backdates to a clock time today', () => {
    const r = parseQuickAdd('14:05 First call from Roanoke front desk', now);
    expect(r.ok && r.at).toEqual(new Date(2026, 11, 30, 14, 5, 0, 0));
    expect(r.ok && r.text).toBe('First call from Roanoke front desk');
  });

  it('treats a clock time still ahead as yesterday', () => {
    const r = parseQuickAdd('23:50 Backup job failed', now);
    expect(r.ok && r.at).toEqual(new Date(2026, 11, 29, 23, 50, 0, 0));
  });

  it('backdates by minutes or hours', () => {
    const m = parseQuickAdd('-15m Call from vendor', now);
    expect(m.ok && m.at.getTime()).toBe(now.getTime() - 15 * 60_000);
    const h = parseQuickAdd('-2H Last good backup', now);
    expect(h.ok && h.at.getTime()).toBe(now.getTime() - 2 * 3_600_000);
  });

  it('accepts kind and time in either order', () => {
    const a = parseQuickAdd('d: 14:05 Shut down the file share', now);
    const b = parseQuickAdd('14:05 d: Shut down the file share', now);
    for (const r of [a, b]) {
      expect(r.ok && r.kind).toBe('decision');
      expect(r.ok && r.text).toBe('Shut down the file share');
      expect(r.ok && r.at.getMinutes()).toBe(5);
    }
  });

  it('does not treat numbers inside the text as times', () => {
    const r = parseQuickAdd('Vendor ETA 15:30 per case 88123', now);
    expect(r.ok && r.at).toEqual(now);
    expect(r.ok && r.text).toBe('Vendor ETA 15:30 per case 88123');
  });

  it('ignores impossible clock times', () => {
    const r = parseQuickAdd('25:61 weird', now);
    expect(r.ok && r.text).toBe('25:61 weird');
  });

  it('rejects empty entries and long backdating', () => {
    expect(parseQuickAdd('d:   ', now)).toEqual({ ok: false, error: 'Type what happened.' });
    expect(parseQuickAdd('', now).ok).toBe(false);
    expect(parseQuickAdd('-200h too far', now)).toEqual({
      ok: false,
      error: 'Backdating is limited to 7 days.',
    });
    expect(parseQuickAdd('x'.repeat(501), now).ok).toBe(false);
  });
});
