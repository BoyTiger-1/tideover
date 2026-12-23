/** Puts the forecast and the kit on one clock. */
import { survivalAt } from './model';
import type { County, Warn } from './features';

export interface Decision {
  /** hours from now until the equipment stops */
  runway: number;
  /** hours from now until the last moment to set off and arrive with the reserve intact */
  leaveIn: number;
  /** chance the power is back before that moment */
  backBefore: number;
  /** chance it is still out when the equipment stops, as seen from now */
  darkAtEnd: number;
  /** the same chance, if it is still out at the leave-by moment */
  darkIfWait: number;
  level: 'go' | 'ready' | 'hold';
  /** true when only the cautious edge of the forecast argues against waiting */
  cautious: boolean;
}

/** On 2024-25 storms the forecast ran too hopeful once half a county was out or a tropical warning was up. */
export const isSevere = (out: number | null, customers: number, tropical: boolean) =>
  tropical || (out !== null && customers > 0 && out / customers > 0.5);

/** Hours after which a typed count is treated with suspicion, and after which it is dropped. */
export const COUNT_OLD_H = 3, COUNT_DEAD_H = 12, WARN_OLD_H = 6, GAUGE_OLD_H = 3;
/** With no recent reading from the power station's own display, plan on this share of the estimated hours. */
export const MARGIN = 0.9;
export interface Known {
  local: boolean; out: number | null; county: County; warnings: Warn[] | null; elapsed: number; hasBattery: boolean;
  /** hours since each was last updated; null = never */
  countAge: number | null; warnAge: number | null; gaugeAge: number | null;
}
/** Whenever something is missing, stale or outside what the model has seen, lean towards leaving early and say why. */
export function cautions(k: Known): { forecast: boolean; gauge: boolean; why: string[] } {
  const why: string[] = [];
  if (k.local) why.push('This looks like a small local fault, which the storm model cannot forecast. We only have a national average, so we never tell you to wait on the strength of it.');
  else {
    if (k.countAge === null) why.push('You have not entered how many customers are out, so the forecast is working from place, time and weather alone.');
    else if (k.countAge > COUNT_DEAD_H) why.push(`The last customer count is ${Math.round(k.countAge)} hours old, too old to use. Check the outage map again.`);
    else if (k.countAge > COUNT_OLD_H) why.push(`The last customer count is ${Math.round(k.countAge)} hours old. A lot can change in that time.`);
    if (k.warnings === null) why.push('We could not check the weather warnings.');
    else if (k.warnAge !== null && k.warnAge > WARN_OLD_H) why.push(`The weather warnings were last checked ${Math.round(k.warnAge)} hours ago.`);
    if (isSevere(k.out, k.county.customers, !!k.warnings?.includes('tropical'))) why.push('This is a severe storm. In 2024 and 2025 the forecast was too hopeful in storms like it, so we hold it to a stricter limit.');
    if (k.county.events < 20) why.push('This county has few outages on record, so the forecast leans on places like it.');
    if (k.elapsed > 120) why.push('The power has been out for more than five days. Few outages on record last this long.');
  }
  const forecast = why.length > 0, gauge = k.hasBattery && (k.gaugeAge === null ? k.elapsed > 1 : k.gaugeAge > GAUGE_OLD_H);
  if (gauge) why.push('There is no recent reading from your power station’s display, so we take 10% off the hours we worked out.');
  return { forecast, gauge, why };
}

export function decide(curve: number[], runwayH: number, travelH: number, reserveH: number, tolerance: number, cautiousCurve?: number[]): Decision {
  const leaveIn = runwayH - travelH - reserveH;
  const sEnd = survivalAt(curve, runwayH), sLeave = survivalAt(curve, Math.max(0, leaveIn));
  const darkIfWait = Math.min(1, sEnd / Math.max(sLeave, 1e-9));
  // Within half an hour of the deadline there is nothing left to wait for.
  const calm = sEnd <= tolerance, safe = calm && (!cautiousCurve || survivalAt(cautiousCurve, runwayH) <= tolerance);
  const level = leaveIn <= 0.5 ? 'go' : safe ? 'hold' : 'ready';
  return { runway: runwayH, leaveIn: Math.max(0, leaveIn), backBefore: 1 - sLeave, darkAtEnd: sEnd, darkIfWait, level, cautious: level === 'ready' && calm };
}

/** Upper bound on the share of homes dark at hour `from` still dark h hours later (running minimum of the count). */
export function realisedCurve(v: number[], from: number): number[] {
  const out = [1]; let m = v[from];
  for (let i = from + 1; i < v.length; i++) { m = Math.min(m, v[i]); out.push(v[from] > 0 ? m / v[from] : 0); }
  return out;
}

export interface PastOutage { f: number; s: string; p: number; w: number; v: number[] }

/** Of the homes dark at the peak of a real outage, the share still dark once a kit lasting R hours is empty. */
export function darkAfter(e: PastOutage, R: number): number {
  const c = realisedCurve(e.v, e.p), i = Math.floor(R);
  if (i >= c.length - 1) return c[c.length - 1]; // records stop once at most 3% (or 20 homes) are left
  return c[i] + (c[i + 1] - c[i]) * (R - i);
}
export const PASS = 0.1;
