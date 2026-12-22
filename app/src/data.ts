import { useEffect, useState } from 'react';
import { parseWeights, type Weights } from './engine/model';
import { warnFromEvent, type County, type Warn } from './engine/features';
import type { PastOutage } from './engine/decide';
import type { Near } from './engine/places';
import { spread, type Alert, type Before, type GridSeries, type Hour } from './engine/ready';

const base = import.meta.env.BASE_URL + 'data/';
const cache = new Map<string, Promise<unknown>>();
export function load<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    const p = fetch(base + path).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path) as Promise<T>;
}

export const loadBin = (path: string) => fetch(base + path).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.arrayBuffer(); });

interface CountyTable { cols: string[]; rows: (string | number)[][] }
let countyP: Promise<County[]> | null = null;
export const loadCounties = () => (countyP ??= load<CountyTable>('counties.json').then(t =>
  t.rows.map(r => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])) as unknown as County)));

let weightP: Promise<Weights> | null = null;
export const loadWeights = () => (weightP ??= Promise.all([
  fetch(base + 'model.bin').then(r => { if (!r.ok) throw new Error('model.bin: ' + r.status); return r.arrayBuffer(); }),
  load<{ manifest: { name: string; shape: number[] }[] }>('model.json')]).then(([b, m]) => parseWeights(b, m.manifest)));

/** Worst outages on record for every county in a state, one file per state. */
export const loadHistory = (fips: number) =>
  load<PastOutage[]>(`history/${String(Math.floor(fips / 1000)).padStart(2, '0')}.json`).then(e => e.filter(q => q.f === fips));

export interface Replay {
  id: string; fips: number; title: string; blurb: string; tz: string; start: string;
  v: number[]; x: number[][]; y: number[][]; s: number[][]; w: number[]; elev: boolean[];
}
export const loadReplays = () => load<Replay[]>('replays.json');

const ss = (f: number) => String(Math.floor(f / 1000)).padStart(2, '0');
/** Neighbouring counties and how hard each was hit in this county's worst outages. */
export const loadNear = (fips: number) => load<Record<string, Near>>(`near/${ss(fips)}.json`).then(m => m[fips] ?? null);
export interface Around { id: string; start: string; fips: number[]; out: number[][] }
export const loadAround = () => load<Around[]>('surroundings.json');
export const loadBefore = () => load<Before>('before.json');
/** name, city, state, phone, lat, lon, children's */
export type Hospital = [string, string, string, string, number, number, number];
export const loadHospitals = () => load<Hospital[]>('hospitals.json');

export interface Live<T> { data?: T; error?: string; loading: boolean }
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): Live<T> {
  const [s, set] = useState<Live<T>>({ loading: true });
  useEffect(() => {
    let on = true; set(p => ({ ...p, loading: true, error: undefined }));
    fn().then(data => on && set({ data, loading: false }), e => on && set({ error: String(e.message ?? e), loading: false }));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}

const get = async (url: string) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(`${r.status}`); return await r.json(); } finally { clearTimeout(t); }
};

export interface Alerts { warnings: Warn[]; names: string[]; at: number; list: Alert[] }
interface NwsFeed { features: { properties: { event: string; onset?: string | null; effective?: string; ends?: string | null; expires?: string; geocode?: { SAME?: string[] } } }[] }
/** National Weather Service alerts for one county, matched on the county code carried by every alert. */
export async function fetchAlerts(c: County): Promise<Alerts> {
  const j: NwsFeed = await get(`https://api.weather.gov/alerts/active?area=${c.state}`);
  const code = '0' + String(c.fips).padStart(5, '0');
  const hit = j.features.filter(f => f.properties.geocode?.SAME?.includes(code)).map(f => f.properties);
  const names = [...new Set(hit.map(p => p.event))], list = hit.map(p => ({ event: p.event, onset: Date.parse(p.onset ?? p.effective ?? '') || Date.now(), ends: Date.parse(p.ends ?? p.expires ?? '') || null }));
  return { names, warnings: [...new Set(names.map(warnFromEvent).filter((w): w is Warn => !!w))], at: Date.now(), list };
}
export async function fetchAllAlerts(): Promise<Map<number, Warn[]>> {
  const j: NwsFeed = await get('https://api.weather.gov/alerts/active');
  const m = new Map<number, Set<Warn>>();
  for (const f of j.features) {
    const w = warnFromEvent(f.properties.event); if (!w) continue;
    for (const s of f.properties.geocode?.SAME ?? []) { const k = +s.slice(1); if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(w); }
  }
  return new Map([...m].map(([k, v]) => [k, [...v]]));
}

export interface OdinFeed { updated: number; rows: Map<number, number> }
const ODIN = 'https://ornl.opendatasoft.com/api/explore/v2.1/catalog/datasets/odin-real-time-outages-county';
/** Oak Ridge's open outage feed. It covers only some utilities and sometimes stalls, so callers must check `updated`. */
export async function fetchOdin(): Promise<OdinFeed> {
  const meta = await get(ODIN);
  const updated = Date.parse(meta.metas.default.data_processed);
  const rows = new Map<number, number>();
  for (let offset = 0; offset < 3000; offset += 100) {
    const j = await get(`${ODIN}/records?select=communitydescriptor,sum(metersaffected)%20as%20m&group_by=communitydescriptor&limit=100&offset=${offset}`);
    for (const r of j.results) { const f = +r.communitydescriptor; if (f && r.m > 0) rows.set(f, r.m); }
    if (j.results.length < 100) break;
  }
  return { updated, rows };
}
export const ODIN_FRESH_MS = 3 * 3600e3;

/** Hourly gusts, ice and snow for the next three days at one spot, from the Weather Service's own forecast grid. */
export async function fetchForecast(lat: number, lon: number): Promise<Hour[]> {
  const p = await get(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`), g = (await get(p.properties.forecastGridData)).properties as Record<string, { values?: GridSeries[] }>;
  const v = (k: string, total = false) => spread(g[k]?.values ?? [], total), gust = v('windGust'), wind = v('windSpeed'), ice = v('iceAccumulation', true), snow = v('snowfallAmount', true), t0 = Math.floor(Date.now() / 36e5) * 36e5;
  return Array.from({ length: 72 }, (_, i) => { const t = t0 + i * 36e5, k = gust.get(t) ?? wind.get(t); return { t, gust: k === undefined ? null : k * .621371, ice: (ice.get(t) ?? 0) / 25.4, snow: (snow.get(t) ?? 0) / 25.4 }; });
}
export interface Shelter { name: string; address: string; city: string; state: string; lat: number; lon: number }
/** Shelters open right now, from FEMA. */
export async function fetchShelters(lat: number, lon: number, deg = 2.5): Promise<Shelter[]> {
  const q = new URLSearchParams({ where: "shelter_status='OPEN'", outFields: 'shelter_name,address,city,state,latitude,longitude', geometry: [lon - deg, lat - deg, lon + deg, lat + deg].join(), geometryType: 'esriGeometryEnvelope', inSR: '4326', returnGeometry: 'false', f: 'json' });
  const j: { features?: { attributes: Record<string, string | number> }[] } = await get('https://gis.fema.gov/arcgis/rest/services/NSS/OpenShelters/FeatureServer/0/query?' + q); if (!j.features) throw new Error('no answer');
  return j.features.map(({ attributes: a }) => ({ name: String(a.shelter_name), address: String(a.address ?? ''), city: String(a.city ?? ''), state: String(a.state ?? ''), lat: +a.latitude, lon: +a.longitude }));
}
