/** Batteries, cylinders and labels: turns what a household can read off its own equipment into the numbers the kit needs. */
import type { Household, State } from '../store';
import { CATALOG, INVERTER_EFF, type Device, type Source } from './kit';

/** Litres held per psi. Standard cylinder factors used for continuous-flow duration sums. */
export const CYL = { D: { l: .16, name: 'D, small' }, E: { l: .28, name: 'E, on a cart' }, H: { l: 3.14, name: 'H, tall' } } as const;
/** Stop counting while there is still pressure in the tank. */
export const PSI_LEFT = 500, PSI_FULL = 2200;
export const cylinderHours = (size: keyof typeof CYL, psi: number, flow: number, count = 1) => flow > 0 ? Math.max(0, psi - PSI_LEFT) * CYL[size].l / flow / 60 * count : 0;
export const oxygenHours = (h: Pick<Household, 'cylinders' | 'flow'>) => Math.min(168, (h.cylinders ?? []).reduce((a, c) => a + cylinderHours(c.size, c.psi, h.flow ?? 0, c.count), 0));
export const isOxygen = (d: Device) => d.kind.startsWith('o2') || /oxygen|concentrator/i.test(d.name);

/** What a test says about a battery: energy that really came out, against what the label promises after inverter losses. */
export function testShare(wh: number, watts: number, hours: number, from: number, to: number): { wh: number; share: number } | null {
  if (!(from - to >= 5) || !(hours >= .25) || !(watts > 0) || !(wh > 0)) return null;
  const real = watts * hours / ((from - to) / 100); return { wh: Math.round(real), share: Math.min(1, real / (wh * INVERTER_EFF)) };
}
type S = Pick<State, 'tests'>;
export const lastTest = (s: S, sourceId: string) => [...(s.tests ?? [])].filter(t => t.sourceId === sourceId).sort((a, b) => b.at - a.at)[0] ?? null;

/**
 * The household as the forecast should see it. Everything here can only shorten the time: a tested battery counts for
 * what it delivered, never more than its label, and the minutes needed to get out of the door come off the leave-by time.
 */
export function effective(h: Household, s: S): Household {
  const ox = h.cylinders?.length && h.flow ? oxygenHours(h) : null; let given = false;
  return {
    ...h, travelMin: h.travelMin + (h.packMin ?? 0),
    sources: h.sources.map((q): Source => { const t = q.kind === 'battery' ? lastTest(s, q.id) : null; return t ? { ...q, wh: q.wh * Math.min(1, t.share) } : q; }),
    devices: h.devices.map(d => ox !== null && !given && d.critical && isOxygen(d) ? (given = true, { ...d, tankH: ox }) : d),
  };
}

export interface Label { watts: number; how: string; max: boolean }
/** Reads the electrical line off a rating label, typed as printed: "120V~ 60Hz 3.2A", "350 W", "Input 100-240V 1.5-0.7A". */
export function readLabel(raw: string): Label | null {
  const s = raw.replace(/,/g, '.').replace(/\s+/g, ' '), num = (m: RegExpMatchArray | null) => m ? m.slice(1).filter(Boolean).map(Number).filter(Number.isFinite) : [];
  const w = num(s.match(/(\d+(?:\.\d+)?)\s*(?:W|watts?)(?![a-z0-9])/i)); if (w[0] > 0 && w[0] <= 5000) return { watts: Math.round(w[0]), how: `${w[0]} W is printed on it`, max: true };
  const va = num(s.match(/(\d+(?:\.\d+)?)\s*VA(?![a-z])/i)); if (va[0] > 0 && va[0] <= 5000) return { watts: Math.round(va[0]), how: `${va[0]} VA, counted as watts to be safe`, max: true };
  const milli = /\d\s*mA(?![a-z])/i.test(s), a = num(s.match(/(\d+(?:\.\d+)?)\s*(?:A)?\s*(?:[-–/]\s*(\d+(?:\.\d+)?)\s*)?m?A(?:mps?)?(?![a-z])/i)), v = num(s.match(/(\d+(?:\.\d+)?)\s*(?:V[a-z]*)?\s*(?:[-–/]\s*(\d+(?:\.\d+)?)\s*)?V(?![a-z]*A)/i));
  if (!a.length || !v.length) return null; const amps = Math.max(...a) / (milli ? 1000 : 1), volts = v.some(q => q >= 100 && q <= 127) ? 120 : v.length > 1 && Math.min(...v) <= 127 && Math.max(...v) >= 200 ? 120 : Math.max(...v);
  const watts = Math.round(amps * volts); return watts > 0 && watts <= 5000 ? { watts, how: `${amps} A × ${volts} V`, max: true } : null;
}
const WORDS: Record<string, string> = { o2_5: 'o2 home oxygen machine inogen respironics everflo', o2_10: 'o2 high flow oxygen machine', vent: 'breathing machine trilogy lung', vent_h: 'breathing machine humidifier', cpap: 'sleep apnea bipap breathing mask', cpap_h: 'sleep apnea bipap breathing mask humidifier', suction: 'secretions trach aspirator', feed: 'tube feeding g-tube enteral kangaroo formula', infusion: 'iv drip', neb: 'asthma breathing treatment albuterol', cough: 'airway clearance', monitor: 'pulse ox oximeter heart apnea', mattress: 'bed sore pressure air', chair: 'mobility scooter', aac: 'communication tablet talker', fridge: 'refrigerator insulin medicines freezer', minifridge: 'insulin medicines refrigerator', router: 'wifi internet modem', light: 'lamp bulb', phone: 'cell mobile charger', fan: 'cooling' };
/** Catalogue search by name or by what people call the thing. */
export function findDevices(q: string) {
  const t = q.toLowerCase().trim().split(/\s+/).filter(Boolean); if (!t.length) return CATALOG;
  return CATALOG.map(c => { const n = c.name.toLowerCase(), all = n + ' ' + (WORDS[c.kind] ?? ''); return { c, s: t.every(w => all.includes(w)) ? t.filter(w => n.includes(w)).length + 1 : 0 }; }).filter(q => q.s).sort((a, b) => b.s - a.s).map(q => q.c);
}

const pad = (n: number) => String(n).padStart(2, '0');
/** A calendar file that repeats every month: test the battery, check the tanks. Floating local time, so it rings at 10 am wherever you are. */
export function reminderIcs(now: number, h: Pick<Household, 'cylinders' | 'name'>): string {
  const d = new Date(now); d.setDate(1); d.setMonth(d.getMonth() + 1); while (d.getDay() !== 6) d.setDate(d.getDate() + 1);
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`, stamp = new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, ''), what = `Test the backup battery${h.cylinders?.length ? ' and read the oxygen gauges' : ''}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tideover//EN', 'BEGIN:VEVENT', `UID:${now}-monthly@tideover`, `DTSTAMP:${stamp}`, `DTSTART:${day}T100000`, `DTEND:${day}T103000`, 'RRULE:FREQ=MONTHLY;BYDAY=1SA', `SUMMARY:${what}`, 'DESCRIPTION:Run a lamp or fan from it for an hour and write down the display before and after. Then open Tideover\\, Battery and oxygen. Do not test with equipment someone is relying on.', 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${what}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
/** One alarm that rings even if the browser is closed or the phone is asleep. */
export function alarmIcs(t: number, now: number, what: string): string {
  const f = (q: number) => new Date(q).toISOString().replace(/[-:]|\.\d{3}/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tideover//EN', 'BEGIN:VEVENT', `UID:${now}-leave@tideover`, `DTSTAMP:${f(now)}`, `DTSTART:${f(t)}`, `DTEND:${f(t + 9e5)}`, `SUMMARY:${what.replace(/([,;\\])/g, '\\$1')}`, ...[30, 0].flatMap(m => ['BEGIN:VALARM', `TRIGGER:-PT${m}M`, 'ACTION:DISPLAY', `DESCRIPTION:${what.replace(/([,;\\])/g, '\\$1')}`, 'END:VALARM']), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

export type TaskId = 'device' | 'backup' | 'county' | 'place' | 'people' | 'letter' | 'card' | 'test' | 'drill';
export interface Task { id: TaskId; done: boolean; name: string; why: string; go: string }
export const MONTH = 35 * 864e5, SEASON = 183 * 864e5;
/** The whole calm-day job in order. The first one not done is what the home screen asks for. */
export function tasks(h: Household, s: Pick<State, 'tests' | 'drills'>, now: number): Task[] {
  const bats = h.sources.filter(q => q.kind === 'battery'), t = bats.map(b => lastTest(s, b.id)), drill = (s.drills ?? []).filter(d => d.householdId === h.id).sort((a, b) => b.at - a.at)[0];
  const L: Task[] = [
    { id: 'device', done: h.devices.some(d => d.critical && d.on), name: 'List what can’t stop', why: 'So we can work out how long you have.', go: 'kit' },
    { id: 'backup', done: h.sources.length > 0 || !!h.cylinders?.length, name: 'Add your backup', why: 'A battery, a generator, or oxygen cylinders.', go: 'supply' },
    { id: 'county', done: !!h.fips, name: 'Say where you live', why: 'The forecast and the storm watch need your county.', go: 'settings' },
    { id: 'place', done: !!h.destination, name: 'Choose where you’d go', why: 'We can show which towns nearby keep their lights.', go: 'places' },
    { id: 'people', done: h.contacts.some(c => c.yes), name: 'Get one person to say yes', why: 'Send a link. They tap what they can do.', go: 'people' },
    { id: 'letter', done: !!h.marks?.letter, name: 'Write to the electric company', why: 'Ask to be on their medical list. The letter is filled in for you.', go: 'papers/letter' },
    { id: 'card', done: !!h.marks?.card, name: 'Print the emergency card', why: 'For the fridge and a wallet, if the phone is dead.', go: 'papers' },
    ...(bats.length ? [{ id: 'test' as const, done: t.every(q => q && now - q.at < MONTH), name: t.some(Boolean) ? 'Test the battery again' : 'Test the battery', why: 'Batteries fade. An hour with a lamp shows what yours really holds.', go: 'supply' }] : []),
    { id: 'drill', done: !!drill && now - drill.at < SEASON, name: drill ? 'Run the drill again' : 'Run a five-minute drill', why: 'Find out how long it takes to get out of the door.', go: 'practice' },
  ];
  return L;
}
/** Whether two readings close together can be trusted to show a trend. */
export const trend = (v: { at: number; n: number }[]) => { const a = [...v].sort((x, y) => x.at - y.at); return a.length < 2 ? null : a.at(-1)!.n - a.at(-2)!.n; };
