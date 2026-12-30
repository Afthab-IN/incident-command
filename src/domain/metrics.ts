import { ackResult, resolveResult } from './severity';
import { monthKey } from './time';
import type { Incident, IncidentType, Severity } from './types';

/**
 * MTTA: mean time to acknowledge, from detection (first alert or report) to a declared incident with
 * a commander. MTTR: mean time to resolve, from detection to resolution. Open incidents count toward
 * MTTA once declared but never toward MTTR.
 */
export interface MetricSummary {
  count: number;
  resolved: number;
  mttaMin: number | null;
  mttrMin: number | null;
  medianTtaMin: number | null;
  medianTtrMin: number | null;
  ackMetPct: number | null;
  resolveMetPct: number | null;
}

export function mean(xs: number[]): number | null {
  if (!xs.length) return null;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);

export function summarize(incidents: Incident[]): MetricSummary {
  const tta: number[] = [];
  const ttr: number[] = [];
  let ackMet = 0;
  let resolveMet = 0;
  for (const i of incidents) {
    const a = ackResult(i);
    if (a.minutes !== null && a.minutes >= 0) {
      tta.push(a.minutes);
      if (a.met) ackMet++;
    }
    const r = resolveResult(i);
    if (r.minutes !== null && r.minutes >= 0) {
      ttr.push(r.minutes);
      if (r.met) resolveMet++;
    }
  }
  return {
    count: incidents.length,
    resolved: ttr.length,
    mttaMin: mean(tta),
    mttrMin: mean(ttr),
    medianTtaMin: median(tta),
    medianTtrMin: median(ttr),
    ackMetPct: pct(ackMet, tta.length),
    resolveMetPct: pct(resolveMet, ttr.length),
  };
}

export function bySeverity(incidents: Incident[]): Record<Severity, MetricSummary> {
  return {
    1: summarize(incidents.filter((i) => i.severity === 1)),
    2: summarize(incidents.filter((i) => i.severity === 2)),
    3: summarize(incidents.filter((i) => i.severity === 3)),
    4: summarize(incidents.filter((i) => i.severity === 4)),
  };
}

export function byType(incidents: Incident[]): Record<IncidentType, MetricSummary> {
  const types: IncidentType[] = ['ransomware', 'lost-device', 'ehr-outage', 'misdirected-phi', 'phishing'];
  return Object.fromEntries(types.map((t) => [t, summarize(incidents.filter((i) => i.type === t))])) as Record<
    IncidentType,
    MetricSummary
  >;
}

/** Incidents detected within the last `days` days before `now`. */
export function within(incidents: Incident[], days: number, now: number): Incident[] {
  const from = now - days * 86_400_000;
  return incidents.filter((i) => {
    const t = Date.parse(i.detectedAt);
    return t >= from && t <= now;
  });
}

export interface MonthBucket extends MetricSummary {
  month: string;
}

/** The last `months` calendar months ending with the month of `now`, oldest first, empty months included. */
export function monthly(incidents: Incident[], months: number, now: number): MonthBucket[] {
  const d = new Date(now);
  const keys: string[] = [];
  for (let k = months - 1; k >= 0; k--) {
    keys.push(monthKey(new Date(d.getFullYear(), d.getMonth() - k, 1).getTime()));
  }
  return keys.map((month) => ({
    month,
    ...summarize(incidents.filter((i) => monthKey(i.detectedAt) === month)),
  }));
}
