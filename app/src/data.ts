import { useEffect, useState } from 'react';
import { parseWeights, type Weights } from './engine/model';
import { warnFromEvent, type County, type Warn } from './engine/features';
import type { PastOutage } from './engine/decide';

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

export interface Alerts { warnings: Warn[]; names: string[]; at: number }
interface NwsFeed { features: { properties: { event: string; geocode?: { SAME?: string[] } } }[] }
/** National Weather Service alerts for one county, matched on the county code carried by every alert. */
export async function fetchAlerts(c: County): Promise<Alerts> {
  const j: NwsFeed = await get(`https://api.weather.gov/alerts/active?area=${c.state}`);
  const code = '0' + String(c.fips).padStart(5, '0');
  const hit = j.features.filter(f => f.properties.geocode?.SAME?.includes(code)).map(f => f.properties.event);
  const names = [...new Set(hit)];
  return { names, warnings: [...new Set(names.map(warnFromEvent).filter((w): w is Warn => !!w))], at: Date.now() };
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
