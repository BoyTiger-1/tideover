import { useSyncExternalStore } from 'react';
import type { Device, Source } from './engine/kit';
import type { Reading, Warn } from './engine/features';

/** What someone in the care circle has said they will do. It arrives by link, so nobody needs an account. */
export interface Promise_ { at: number; can: string[]; note: string }
export interface Contact { id: string; role: string; name: string; phone: string; yes?: Promise_; askedAt?: number }
export interface Cylinder { id: string; size: 'D' | 'E' | 'H'; psi: number; count: number }
/** Blanks for the letter to the electric company. They never leave this device unless printed or copied. */
export interface Letter { utility: string; customer: string; address: string; account: string; patient: string; clinician: string; phone: string }
export interface Drill { id: string; householdId: string; at: number; steps: [string, number][]; total: number; out: number }
export interface BatteryTest { id: string; householdId: string; sourceId: string; at: number; wh: number; share: number }
export interface Household {
  id: string; name: string; fips: number | null; devices: Device[]; sources: Source[];
  destination: string; /** county of the destination, for checking whether it keeps its lights */ destFips?: number | null; travelMin: number; reserveH: number;
  /** chance of still being dark at battery end that this household accepts */
  tolerance: number;
  contacts: Contact[]; notes: string; sample?: boolean;
  cylinders?: Cylinder[]; /** litres a minute, continuous */ flow?: number;
  /** minutes from "let's go" to everyone out of the door, measured in a drill */ packMin?: number;
  letter?: Partial<Letter>; /** when each paper or reminder was last dealt with */ marks?: Partial<Record<'letter' | 'card' | 'reminder' | 'registered', number>>;
}
export interface Outage {
  id: string; householdId: string; startedAt: number; scope: 'home' | 'wide' | 'unknown';
  readings: Reading[]; peak?: number;
  warnings: Warn[] | null; warningsAt?: number;
  /** what the power station's own display says */
  gauge?: { pct: number; at: number; dedicatedFull: boolean };
  practice?: { id: string; hour: number };
  /** the first forecast shown, kept for the log */
  first?: { at: number; median: number | null; curve: number[] };
  /** steps ticked off tonight */ done?: string[]; /** what was plugged in before, to put back afterwards */ wasOn?: string[];
}
export interface Storm { since: number; demo?: boolean; done: string[] }
export interface LogEntry {
  id: string; householdId: string; householdName: string; fips: number; startedAt: number; endedAt: number;
  forecast: { at: number; median: number | null; curve: number[] } | null; peak: number | null;
  ended: 'power' | 'left'; practice?: string; note: string;
}
export interface State { v: 1; households: Household[]; activeId: string | null; outage: Outage | null; log: LogEntry[]; storm?: Storm | null; drills?: Drill[]; tests?: BatteryTest[] }
export type Mode = 'on' | 'storm' | 'out';
export const modeOf = (s: State): Mode => s.outage ? 'out' : s.storm ? 'storm' : 'on';

const KEY = 'tideover.v1';
const empty: State = { v: 1, households: [], activeId: null, outage: null, log: [] };
export const uid = () => Math.random().toString(36).slice(2, 9);

export function parseState(raw: string): State {
  const s = JSON.parse(raw);
  if (s?.v !== 1 || !Array.isArray(s.households) || !Array.isArray(s.log)) throw new Error('This is not a Tideover backup file.');
  for (const k of ['drills', 'tests']) if (s[k] !== undefined && !Array.isArray(s[k])) throw new Error('This backup file is damaged.');
  for (const h of s.households) if (typeof h.id !== 'string' || !Array.isArray(h.devices) || !Array.isArray(h.sources) || !Array.isArray(h.contacts)) throw new Error('A household in this file is damaged.');
  return { ...empty, ...s };
}
function read(): State { try { const r = localStorage.getItem(KEY); return r ? parseState(r) : empty; } catch { return empty; } }
let state = read();
const subs = new Set<() => void>();
export function set(fn: (s: State) => State) {
  state = fn(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: keep working in memory */ }
  subs.forEach(f => f());
}
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === KEY) { state = read(); subs.forEach(f => f()); } });
export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => state);
export const active = (s: State) => s.households.find(h => h.id === s.activeId) ?? s.households[0] ?? null;
export const updateHousehold = (id: string, p: Partial<Household>) => set(s => ({ ...s, households: s.households.map(h => h.id === id ? { ...h, ...p } : h) }));
export const updateOutage = (p: Partial<Outage>) => set(s => s.outage ? { ...s, outage: { ...s.outage, ...p } } : s);
export const replaceAll = (s: State) => set(() => s);
export const clearAll = () => set(() => empty);

export const newHousehold = (name = ''): Household => ({
  id: uid(), name, fips: null, devices: [], sources: [], destination: '', travelMin: 30, reserveH: 2, tolerance: 0.1, contacts: [], notes: '',
});
export function sampleHousehold(): Household {
  return {
    ...newHousehold('Rosa’s apartment (sample)'), fips: 48201, sample: true, destination: 'Daughter’s house in Katy', travelMin: 45,
    devices: [
      { id: uid(), kind: 'o2_5', name: 'Oxygen concentrator, 5 L', watts: 300, hoursPerDay: 24, when: 'any', critical: true, internalH: 0, tankH: 0, on: true },
      { id: uid(), kind: 'cpap', name: 'CPAP or BiPAP', watts: 55, hoursPerDay: 8, when: 'night', critical: true, internalH: 0, tankH: 0, on: true },
      { id: uid(), kind: 'fridge', name: 'Full-size fridge', watts: 75, hoursPerDay: 24, when: 'any', critical: false, internalH: 0, tankH: 0, on: true },
      { id: uid(), kind: 'fan', name: 'Table fan', watts: 60, hoursPerDay: 12, when: 'any', critical: false, internalH: 0, tankH: 0, on: true },
    ],
    sources: [{ id: uid(), kind: 'battery', name: 'Portable power station', wh: 2048, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 }],
    contacts: [
      { id: uid(), role: 'Family', name: 'Daughter', phone: '555-0142' },
      { id: uid(), role: 'Oxygen supplier, 24-hour line', name: 'Equipment supplier', phone: '555-0117' },
    ],
    notes: 'Third floor. Elevator is out when the power is.', flow: 2, cylinders: [{ id: uid(), size: 'E', psi: 2000, count: 1 }],
  };
}
export function addHousehold(h: Household) { set(s => ({ ...s, households: [...s.households, h], activeId: h.id })); return h; }

export const markHousehold = (id: string, k: 'letter' | 'card' | 'reminder' | 'registered', t: number | undefined = Date.now()) => set(s => ({ ...s, households: s.households.map(h => h.id === id ? { ...h, marks: { ...h.marks, [k]: t } } : h) }));
/** One step back, for anything destructive. */
let undoState: { label: string; prev: State } | null = null; const undoSubs = new Set<() => void>();
export function setUndo(label: string, fn: (s: State) => State) { const prev = state; set(fn); const mine = { label, prev }; undoState = mine; undoSubs.forEach(f => f()); setTimeout(() => { if (undoState === mine) { undoState = null; undoSubs.forEach(f => f()); } }, 6000); }
export const undo = () => { if (undoState) { const p = undoState.prev; undoState = null; set(() => p); undoSubs.forEach(f => f()); } };
export const useUndo = () => useSyncExternalStore(f => { undoSubs.add(f); return () => undoSubs.delete(f); }, () => undoState);

/** Ends the outage, files it, and plugs everything back in. */
export function endOutage(how: 'power' | 'left', at: { now: number; startedAt: number; fips: number; peak: number | null; practice?: string }) {
  setUndo(how === 'power' ? (at.practice ? 'Practice saved' : 'Outage ended and saved') : 'Saved', s => { const o = s.outage; if (!o) return s; const h = s.households.find(q => q.id === o.householdId); return { ...s, outage: null, storm: null, households: s.households.map(q => q.id === o.householdId && o.wasOn ? { ...q, devices: q.devices.map(d => o.wasOn!.includes(d.id) ? { ...d, on: true } : d) } : q),
    log: [{ id: uid(), householdId: o.householdId, householdName: h?.name ?? '', fips: at.fips, startedAt: at.startedAt, endedAt: at.now, forecast: o.first ?? null, peak: at.peak, ended: how, practice: at.practice, note: '' }, ...s.log] }; });
}
