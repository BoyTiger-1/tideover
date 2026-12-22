/** Puts the forecast and the kit on one clock. */
import { survivalAt } from './model';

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
