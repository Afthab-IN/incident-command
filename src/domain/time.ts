/**
 * Time helpers. Two kinds of time are used on purpose:
 *  - instants (ISO strings with a time zone, e.g. "2026-12-30T14:05:00.000Z") for incident events;
 *  - calendar dates ("YYYY-MM-DD") for regulatory deadlines, which HIPAA counts in calendar days.
 * Calendar-date arithmetic is done in UTC so daylight saving changes can never shift a deadline.
 */

export type DateString = string; // YYYY-MM-DD

const DAY = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDateString(s: unknown): s is DateString {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

function toUtcMs(date: DateString): number {
  if (!isDateString(date)) throw new Error(`Not a calendar date: ${date}`);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): DateString {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Adds calendar days. `addDays('2026-12-31', 60)` is '2027-03-01'. */
export function addDays(date: DateString, days: number): DateString {
  return fromUtcMs(toUtcMs(date) + days * DAY);
}

/** Whole calendar days from `a` to `b` (positive when b is later). */
export function daysBetween(a: DateString, b: DateString): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY);
}

export function endOfYear(date: DateString): DateString {
  return `${date.slice(0, 4)}-12-31`;
}

export function yearOf(date: DateString): number {
  return Number(date.slice(0, 4));
}

export function maxDate(a: DateString, b: DateString): DateString {
  return a >= b ? a : b;
}

/** The local calendar date of an instant (the browser's time zone). */
export function localDate(at: Date | string | number): DateString {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The instant a calendar-day deadline ends: 23:59:59.999 local time on that date. */
export function endOfLocalDay(date: DateString): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

export function minutesBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 60_000;
}

/** "7 min", "2 h 05 min", "3 d 4 h". Negative input is treated as its absolute value. */
export function formatDuration(minutes: number): string {
  const m = Math.round(Math.abs(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h < 48) return rest ? `${h} h ${String(rest).padStart(2, '0')} min` : `${h} h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d} d ${rh} h` : `${d} d`;
}

export interface ClockParts {
  negative: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Splits a millisecond span into clock parts for big countdowns and stopwatches. */
export function clockParts(ms: number): ClockParts {
  const negative = ms < 0;
  let s = Math.floor(Math.abs(ms) / 1000);
  const days = Math.floor(s / 86_400);
  s -= days * 86_400;
  const hours = Math.floor(s / 3600);
  s -= hours * 3600;
  const minutes = Math.floor(s / 60);
  return { negative, days, hours, minutes, seconds: s - minutes * 60 };
}

/** "02:07:45", or "3d 02:07:45" past a day. */
export function formatClock(ms: number): string {
  const c = clockParts(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  const core = `${p(c.hours)}:${p(c.minutes)}:${p(c.seconds)}`;
  return `${c.negative ? '-' : ''}${c.days ? `${c.days}d ` : ''}${core}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "1 Mar 2027" from a calendar date, without any time zone conversion. */
export function formatDate(date: DateString | null | undefined): string {
  if (!date || !isDateString(date)) return '';
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "14:05" local time. */
export function formatTime(at: string | number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "30 Dec 14:05" local time. */
export function formatStamp(at: string | number | null | undefined): string {
  if (at === null || at === undefined || at === '') return '';
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${formatTime(at)}`;
}

export function monthKey(at: string | number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}
