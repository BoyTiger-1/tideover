/** Everything the outage screen needs, from what is stored plus the clock. */
import { cautions, COUNT_DEAD_H, decide, MARGIN, realisedCurve, type Decision } from './engine/decide';
import { bitsToWarn, eventThreshold, explain, featurize, type County, type Reason, type Warn } from './engine/features';
import { CAP_H, runway } from './engine/kit';
import { forward, HORIZONS, hoursUntil, survivalAt, type Forecast, type Weights } from './engine/model';
import { localCurve } from './live';
import type { Household, Outage } from './store';
import type { Replay } from './data';
import { localHour } from './ui/format';

const ALWAYS = HORIZONS.map(() => 1); // "assume it stays out": used when only a national average is left
export interface View {
  now: number; tz?: string; startedAt: number; elapsed: number; local: boolean;
  forecast: Forecast; decision: Decision; median: number | null; reasons: Reason[]; reasonH: number;
  out: number | null; warnings: Warn[] | null; /** why the app is leaning early, in plain words */ careful: string[]; actual?: (h: number) => number; actualEnd?: number;
}

export function runwayLeft(h: Household, o: Outage, now: number, tz?: string): number {
  if (o.gauge && !o.practice) {
    const g = o.gauge, spent = (now - g.at) / 3600e3;
    // The gauge covers the station only; cylinders and built-in batteries count only if they are untouched.
    const devs = g.dedicatedFull ? h.devices : h.devices.map(d => ({ ...d, internalH: 0, tankH: 0 }));
    const src = h.sources.map(q => q.kind === 'battery' ? { ...q, chargePct: g.pct } : { ...q, fuelH: 0 });
    const R = runway(devs, src, localHour(g.at, tz));
    return R >= CAP_H ? CAP_H : Math.max(0, R - spent);
  }
  const R = runway(h.devices, h.sources, localHour(o.startedAt, tz));
  return R >= CAP_H ? CAP_H : Math.max(0, R - (now - o.startedAt) / 3600e3);
}

export function assess(h: Household, o: Outage, county: County, w: Weights, clockNow: number, replay?: Replay): View {
  const start = replay ? Date.parse(replay.start + ':00Z') : 0;
  const hour = o.practice ? Math.min(o.practice.hour, (replay?.x.length ?? 1) - 1) : 0;
  const now = o.practice ? start + hour * 3600e3 : clockNow, tz = replay?.tz;
  const startedAt = o.practice ? start : o.startedAt;
  const last = o.readings.at(-1);
  const local = !o.practice && (o.scope === 'home' || (!!last && last.out < eventThreshold(county)));
  // A count that is too old says more about the past than about now, so the forecast goes on without it.
  const fresh = o.readings.length > 0 && now - last!.t <= COUNT_DEAD_H * 3600e3, readings = fresh ? o.readings : [];
  const x = o.practice && replay ? replay.x[hour] : featurize({ county, now, startedAt, readings, peak: fresh ? o.peak : undefined, warnings: o.warnings });
  const curve = localCurve();
  const forecast = local ? { mean: curve, low: curve, high: curve } : forward(w, x);
  const R = runwayLeft(h, { ...o, startedAt }, now, tz);
  const out = replay ? replay.v[hour] : last?.out ?? null, warnings = replay ? bitsToWarn(replay.w[hour]) : o.warnings;
  const age = (t?: number) => t === undefined ? null : (now - t) / 3600e3, gaugeAge = age(o.gauge?.at);
  const careful = cautions(o.practice ? { local: false, out, county, warnings, countAge: 0, warnAge: 0, gaugeAge: 0, elapsed: 0, hasBattery: false }
    : { local, out, county, warnings, countAge: age(last?.t), warnAge: age(o.warningsAt), gaugeAge, elapsed: (now - startedAt) / 3600e3, hasBattery: h.sources.some(q => q.kind === 'battery') });
  const usable = careful.gauge ? R * MARGIN : R;
  const decision = decide(forecast.mean, usable, h.travelMin / 60, h.reserveH, h.tolerance, careful.forecast ? (local ? ALWAYS : forecast.high) : undefined);
  let k = HORIZONS.findIndex(q => q >= R); if (k < 0) k = HORIZONS.length - 1;
  let actual: View['actual'], actualEnd: number | undefined;
  if (replay) {
    const c = realisedCurve(replay.v, hour); actual = q => c[Math.min(c.length - 1, Math.round(q))]; actualEnd = actual(R);
  }
  return {
    now, tz, startedAt, elapsed: (now - startedAt) / 3600e3, local, forecast, decision, median: hoursUntil(forecast.mean, 0.5),
    reasons: local ? [] : explain(w, x, k), reasonH: HORIZONS[k],
    out, warnings, careful: careful.why, actual, actualEnd,
  };
}

/** Axis length that shows both the battery's end and most of the recovery. */
export function axisHours(v: View): number {
  const tail = hoursUntil(v.forecast.mean, 0.08) ?? 168, r = v.decision.runway >= CAP_H ? 0 : v.decision.runway;
  const want = Math.max(12, r * 1.35, Math.min(tail, Math.max(48, r * 3)));
  return [12, 24, 36, 48, 72, 96, 120, 168].find(q => q >= want) ?? 168;
}
export { survivalAt };
