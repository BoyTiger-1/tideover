/** A household plan packed into a link. It travels after the #, which browsers never send to a server. */
import type { Household, Outage } from '../store';

export interface Shared { h: Household; at: number; /** which contact this copy was made for, so their answer can find its way home */ to?: { household: string; contact: string; name: string }; outage?: { startedAt: number; scope: Outage['scope']; out?: number; outAt?: number; gauge?: Outage['gauge'] } }
const pipe = async (b: Uint8Array, t: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** Short arrays instead of named fields, so the whole plan still fits in a QR code. */
export async function pack(h: Household, o: Outage | null, now: number, phones = true, to?: string): Promise<string> {
  const live = o && !o.practice && o.householdId === h.id ? o : null, r = live?.readings.at(-1);
  const a = [1, now, h.name, h.fips, h.destination, h.destFips ?? 0, h.travelMin, h.reserveH, h.tolerance, h.notes,
    h.devices.filter(d => d.on).map(d => [d.name, d.watts, d.hoursPerDay, d.when === 'night' ? 1 : 0, d.critical ? 1 : 0, d.internalH, d.tankH]),
    h.sources.map(s => [s.kind === 'battery' ? 0 : 1, s.name, s.wh, s.qty, s.chargePct, s.fuelH, s.maxW]),
    h.contacts.map(c => [c.role, c.name, phones ? c.phone : '']),
    live ? [live.startedAt, live.scope, r?.out ?? null, r?.t ?? null, live.gauge ? [live.gauge.pct, live.gauge.at, live.gauge.dedicatedFull ? 1 : 0] : null] : 0,
    ...(to ? [[h.id, to, h.contacts.find(c => c.id === to)?.name ?? '']] : [])];
  return b64(await pipe(new TextEncoder().encode(JSON.stringify(a)), new CompressionStream('deflate-raw')));
}
const num = (x: unknown, lo: number, hi: number, d = 0) => typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
const str = (x: unknown, n = 200) => typeof x === 'string' ? x.slice(0, n) : '';
const arr = (x: unknown): unknown[] => Array.isArray(x) ? x.slice(0, 40) : [];
/** Everything is checked and clamped: a link can come from anyone. */
export async function unpack(s: string): Promise<Shared> {
  let a: unknown; try { a = JSON.parse(new TextDecoder().decode(await pipe(un64(s), new DecompressionStream('deflate-raw')))); } catch { throw new Error('This link is damaged or was cut short. Ask for it again.'); }
  if (!Array.isArray(a) || a[0] !== 1) throw new Error('This link was made by a different version of Tideover.');
  const L = arr(a[13]), g = arr(L[4]), at = num(a[1], 0, 4e12);
  const T = arr(a[14]);
  return {
    at, to: T.length === 3 ? { household: str(T[0], 20), contact: str(T[1], 20), name: str(T[2]) } : undefined, h: {
      id: 'shared', name: str(a[2]), fips: num(a[3], 0, 99999) || null, destination: str(a[4]), destFips: num(a[5], 0, 99999) || null, travelMin: num(a[6], 0, 1440, 30), reserveH: num(a[7], 0, 48, 2), tolerance: num(a[8], .02, .2, .1), notes: str(a[9], 2000),
      devices: arr(a[10]).map((d, i) => { const q = arr(d); return { id: 'd' + i, kind: '', name: str(q[0]), watts: num(q[1], 0, 5000), hoursPerDay: num(q[2], 0, 24), when: q[3] === 1 ? 'night' as const : 'any' as const, critical: q[4] === 1, internalH: num(q[5], 0, 72), tankH: num(q[6], 0, 168), on: true }; }),
      sources: arr(a[11]).map((d, i) => { const q = arr(d); return { id: 's' + i, kind: q[0] === 1 ? 'generator' as const : 'battery' as const, name: str(q[1]), wh: num(q[2], 0, 50000), qty: num(q[3], 1, 20, 1), chargePct: num(q[4], 0, 100), fuelH: num(q[5], 0, 168), maxW: num(q[6], 0, 20000) }; }),
      contacts: arr(a[12]).map((d, i) => { const q = arr(d); return { id: 'c' + i, role: str(q[0]), name: str(q[1]), phone: str(q[2], 40) }; }),
    },
    outage: L.length ? { startedAt: num(L[0], 0, 4e12), scope: L[1] === 'home' || L[1] === 'wide' ? L[1] : 'unknown', out: typeof L[2] === 'number' ? num(L[2], 0, 1e8) : undefined, outAt: typeof L[3] === 'number' ? num(L[3], 0, 4e12) : undefined, gauge: g.length === 3 ? { pct: num(g[0], 0, 100), at: num(g[1], 0, 4e12), dedicatedFull: g[2] === 1 } : undefined } : undefined,
  };
}

/** A helper's answer. It comes back as a link too, and is filed when the caregiver opens it. */
export interface Reply { household: string; contact: string; name: string; can: string[]; note: string; at: number }
export const CAN = ['Bring a charged battery', 'Drive them somewhere with power', 'Have them stay with me', 'Call to check on them', 'Pick up oxygen or medicines'];
export const packReply = async (r: Reply) => b64(await pipe(new TextEncoder().encode(JSON.stringify([7, r.household, r.contact, r.name, r.can, r.note, r.at])), new CompressionStream('deflate-raw')));
export async function unpackReply(s: string): Promise<Reply> {
  let a: unknown; try { a = JSON.parse(new TextDecoder().decode(await pipe(un64(s), new DecompressionStream('deflate-raw')))); } catch { throw new Error('This answer is damaged or was cut short. Ask for it again.'); }
  if (!Array.isArray(a) || a[0] !== 7) throw new Error('This is not an answer from a helper.');
  return { household: str(a[1], 20), contact: str(a[2], 20), name: str(a[3]), can: arr(a[4]).map(q => str(q, 80)).filter(q => CAN.includes(q)), note: str(a[5], 300), at: num(a[6], 0, 4e12) };
}
