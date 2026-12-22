/** Turns what a person can actually know during a blackout into the vector the network was trained on. */
import { forward, type Forecast, type Weights } from './model';

export const WARN = ['tropical', 'high_wind', 'wind_adv', 'tstorm', 'tornado', 'winter', 'ice', 'flood', 'heat', 'fire', 'winter_adv'] as const;
export type Warn = (typeof WARN)[number];
export const WARN_LABEL: Record<Warn, string> = {
  tropical: 'Hurricane or tropical storm warning', high_wind: 'High wind warning', wind_adv: 'Wind advisory',
  tstorm: 'Severe thunderstorm warning', tornado: 'Tornado warning', winter: 'Winter storm or blizzard warning',
  ice: 'Ice storm warning', flood: 'Flash flood warning', heat: 'Heat warning or advisory', fire: 'Red flag warning',
  winter_adv: 'Winter weather advisory',
};
const EVENT_MAP: Record<string, Warn> = {
  'Hurricane Warning': 'tropical', 'Tropical Storm Warning': 'tropical', 'Storm Surge Warning': 'tropical',
  'High Wind Warning': 'high_wind', 'Extreme Wind Warning': 'high_wind', 'Wind Advisory': 'wind_adv',
  'Severe Thunderstorm Warning': 'tstorm', 'Tornado Warning': 'tornado',
  'Winter Storm Warning': 'winter', 'Blizzard Warning': 'winter', 'Lake Effect Snow Warning': 'winter',
  'Ice Storm Warning': 'ice', 'Flash Flood Warning': 'flood',
  'Excessive Heat Warning': 'heat', 'Extreme Heat Warning': 'heat', 'Heat Advisory': 'heat',
  'Red Flag Warning': 'fire', 'Winter Weather Advisory': 'winter_adv',
};
export const warnFromEvent = (event: string): Warn | null => EVENT_MAP[event] ?? null;
export const bitsToWarn = (bits: number): Warn[] => WARN.filter((_, i) => (bits >> i) & 1);

export interface County {
  fips: number; name: string; state: string; customers: number; lat: number; lon: number;
  prior8: number; prior24: number; bg: number;
  /** Medicare beneficiaries renting or owning electricity-dependent equipment (HHS emPOWER) */
  dme: number; events: number; big: number; still8: number; still24: number; worst: number;
}

export interface Reading { t: number; out: number }

export interface Situation {
  county: County;
  now: number;
  startedAt: number;
  readings: Reading[];
  /** highest count seen on the outage map, if higher than any reading */
  peak?: number;
  /** null = we could not check */
  warnings: Warn[] | null;
}

export type Group = 'count' | 'hist' | 'region' | 'warn';
const SPAN: Record<Group, [number, number]> = { count: [11, 15], hist: [15, 21], region: [21, 24], warn: [24, 46] };
const FLAG: Record<Group, number> = { count: 46, hist: 47, region: 48, warn: 49 };
export const N_FEATURES = 50;
const EPOCH = Date.UTC(2018, 0, 1);
const HOUR = 3600e3;
const clip = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Below this the county count says nothing about your outage: it is one street, not a storm. */
export const eventThreshold = (c: County) => Math.max(50, 0.002 * c.customers, 3 * c.bg);

export function mask(x: ArrayLike<number>, groups: Group[]): Float64Array {
  const y = Float64Array.from(x as ArrayLike<number>);
  for (const g of groups) { y.fill(0, SPAN[g][0], SPAN[g][1]); y[FLAG[g]] = 0; }
  if (groups.includes('count')) { y.fill(0, ...SPAN.hist); y[FLAG.hist] = 0; }
  return y;
}

function countAt(s: Situation, t: number): number {
  const r = s.readings;
  if (t < s.startedAt) return Math.max(s.county.bg, 1);
  if (t <= r[0].t) return r[0].out;
  for (let i = 1; i < r.length; i++) {
    if (t <= r[i].t) {
      const f = (t - r[i - 1].t) / (r[i].t - r[i - 1].t || 1);
      return Math.expm1(Math.log1p(r[i - 1].out) * (1 - f) + Math.log1p(r[i].out) * f);
    }
  }
  return r[r.length - 1].out;
}

export function featurize(s: Situation): Float64Array {
  const c = s.county, x = new Float64Array(N_FEATURES);
  const t = (s.now - EPOCH) / HOUR;
  const hr = (((t % 24) + c.lon / 15) % 24 + 24) % 24;
  const doy = (((t / 24) % 365.25) / 365.25) * 2 * Math.PI;
  const dow = Math.floor(t / 24) % 7;
  x[0] = Math.log1p(Math.max((s.now - s.startedAt) / HOUR, 0));
  x[1] = Math.sin((hr / 12) * Math.PI); x[2] = Math.cos((hr / 12) * Math.PI);
  x[3] = Math.sin(doy); x[4] = Math.cos(doy); x[5] = dow >= 5 ? 1 : 0;
  x[6] = (c.lat - 38) / 8; x[7] = (c.lon + 92) / 15; x[8] = (Math.log(c.customers) - 10) / 1.5;
  x[9] = c.prior8; x[10] = c.prior24;
  const r = s.readings;
  if (r.length) {
    const v = Math.max(countAt(s, s.now), 1), lo = Math.log1p(v);
    const peak = Math.max(v, s.peak ?? 0, ...r.map(q => q.out));
    x[11] = (lo - 6) / 2;
    x[12] = Math.log10(clip(v / c.customers, 1e-5, 1)) + 2;
    x[13] = Math.log(clip(v / peak, 1e-3, 1));
    x[14] = (Math.log(v / Math.max(c.bg, 1)) - 3) / 2;
    x[FLAG.count] = 1;
    // A trend needs two looks at the map at least an hour apart.
    if (r.length >= 2 && r[r.length - 1].t - r[0].t >= HOUR) {
      [1, 2, 3, 6, 12, 24].forEach((k, i) => { x[15 + i] = clip(lo - Math.log1p(countAt(s, s.now - k * HOUR)), -4, 4) / 2; });
      x[FLAG.hist] = 1;
    }
  }
  if (s.warnings) {
    for (const w of s.warnings) { const i = WARN.indexOf(w); x[24 + i] = 1; x[35 + i] = 1; }
    x[FLAG.warn] = 1;
  }
  return x;
}

export interface Reason { group: Group; label: string; delta: number }

/**
 * What each piece of information did to the forecast at horizon index k.
 * The network was trained with these groups randomly hidden, so "forecast without it" is a real forecast.
 */
export function explain(w: Weights, x: ArrayLike<number>, k: number): Reason[] {
  const full = forward(w, x).mean[k];
  const labels: Record<Group, string> = {
    count: 'How many customers are out', hist: 'Whether the count is rising or falling',
    region: 'How hard the rest of the state is hit', warn: 'Weather warnings in force',
  };
  return (Object.keys(SPAN) as Group[]).filter(g => x[FLAG[g]] === 1)
    .map(g => ({ group: g, label: labels[g], delta: full - forward(w, mask(x, [g])).mean[k] }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

export type { Forecast };
