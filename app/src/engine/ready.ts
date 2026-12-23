/** Before the storm: when to be ready, and what followed warnings like this one. */
import { warnFromEvent, type Warn } from './features';

export interface Alert { event: string; onset: number; ends: number | null }
export interface Hour { t: number; gust: number | null; ice: number; snow: number }
export interface GridSeries { validTime: string; value: number | null }
/** Weather Service grids give one value per ISO interval, e.g. 2026-12-22T03:00:00+00:00/PT3H. */
export function spread(v: GridSeries[], total = false): Map<number, number> {
  const m = new Map<number, number>();
  for (const { validTime, value } of v) { if (value === null) continue; const [a, d] = validTime.split('/'), t = Date.parse(a), q = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(d ?? ''), n = Math.max(1, (+(q?.[1] ?? 0)) * 24 + +(q?.[2] ?? 0)); for (let i = 0; i < n; i++) m.set(t + i * 36e5, total ? value / n : value); }
  return m;
}
const WATCH: Record<string, Warn> = { 'Hurricane Watch': 'tropical', 'Tropical Storm Watch': 'tropical', 'Storm Surge Watch': 'tropical', 'High Wind Watch': 'high_wind', 'Winter Storm Watch': 'winter', 'Severe Thunderstorm Watch': 'tstorm', 'Tornado Watch': 'tornado', 'Extreme Heat Watch': 'heat', 'Excessive Heat Watch': 'heat', 'Fire Weather Watch': 'fire' };
export const alertKind = (e: string): Warn | null => warnFromEvent(e) ?? WATCH[e] ?? null;
/** Kinds that take power lines down, worst first. */
const HARM: Warn[] = ['tropical', 'ice', 'high_wind', 'winter', 'tornado', 'tstorm', 'wind_adv', 'flood', 'heat', 'fire', 'winter_adv'];
export const worstKind = (a: Alert[]): { kind: Warn; alert: Alert } | null => { const q = a.map(z => ({ kind: alertKind(z.event), alert: z })).filter((z): z is { kind: Warn; alert: Alert } => !!z.kind).sort((x, y) => HARM.indexOf(x.kind) - HARM.indexOf(y.kind)); return q[0] ?? null; };

export const GUST_MPH = 45, ICE_IN = .1;
/** First hour the weather could plausibly take the power out: the alert's start, damaging gusts, or a tenth of an inch of ice. */
export function hazardStart(alerts: Alert[], hours: Hour[], now: number): { t: number; why: string } | null {
  const c: { t: number; why: string }[] = [], w = worstKind(alerts); if (w) c.push({ t: Math.max(now, w.alert.onset), why: `the ${w.alert.event.toLowerCase()} starts` });
  const g = hours.find(h => h.t >= now - 36e5 && (h.gust ?? 0) >= GUST_MPH); if (g) c.push({ t: Math.max(now, g.t), why: `gusts reach ${Math.round(g.gust!)} mph` });
  let s = 0; for (const h of hours) if (h.t >= now - 36e5) { s += h.ice; if (s >= ICE_IN) { c.push({ t: Math.max(now, h.t), why: 'ice starts to build up' }); break; } }
  return c.sort((a, b) => a.t - b.t)[0] ?? null;
}
export interface Rec { n: number; lost: number; p5: number; dark: Record<string, number> }
export interface Before { [k: string]: { us: Rec & { systems: number; p1: number; p20: number; lag?: number }; check: (Rec & { mae_state: number; mae_nat: number; mse_state: number; mse_nat: number; systems: number }) | null; states: Record<string, Rec> } }
/** Homes out of 100 that would still be dark R hours after the worst of it, and that lost power at all. */
export function afterWarning(r: Rec, R: number): { lost: number; dark: number } {
  const k = Object.keys(r.dark).map(Number).sort((a, b) => a - b); let d = r.dark[k.at(-1)!];
  for (let i = 1; i < k.length; i++) if (R <= k[i]) { const f = Math.max(0, R - k[i - 1]) / (k[i] - k[i - 1]); d = r.dark[k[i - 1]] * (1 - f) + r.dark[k[i]] * f; break; }
  return { lost: r.lost, dark: d };
}
export interface Step { t: number; what: string; why?: string }
/** Counts back from the moment the weather could take the lights out. */
export function steps(start: number, now: number, o: { battery: boolean; generator: boolean; tanks: boolean; leave: boolean; dest: string; travelMin: number }): Step[] {
  const at = (h: number) => Math.max(now, start - h * 36e5), s: Step[] = [], go = o.travelMin / 60 + 3, full = o.leave ? go + 1 : 3;
  s.push({ t: at(24), what: 'Call the equipment supplier' + (o.tanks ? ' and ask for full spare cylinders' : ''), why: 'They are hardest to reach once a storm starts' });
  s.push({ t: at(12), what: `Call ahead to ${o.dest || 'the place you would go'}`, why: 'Check it has power and room for the equipment' });
  if (o.leave) s.push({ t: at(go), what: `Leave for ${o.dest || 'somewhere with power'}`, why: 'Before the roads get bad' });
  if (o.battery) s.push({ t: at(full), what: 'Everything charged to 100%', why: 'Power stations, spare batteries, phones' });
  if (o.generator) s.push({ t: at(full), what: 'Fuel for the generator, and a test run outdoors' });
  s.push({ t: at(o.leave ? go + .5 : 1), what: 'Bag by the door: equipment, chargers, medicines, emergency card' });
  return s.sort((a, b) => a.t - b.t);
}
const icsT = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''), esc = (s: string) => s.replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
export const ics = (s: Step[], now: number) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tideover//EN', ...s.flatMap((q, i) => ['BEGIN:VEVENT', `UID:${now}-${i}@tideover`, `DTSTAMP:${icsT(now)}`, `DTSTART:${icsT(q.t)}`, `DTEND:${icsT(q.t + 9e5)}`, `SUMMARY:${esc(q.what)}`, ...(q.why ? [`DESCRIPTION:${esc(q.why)}`] : []), 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(q.what)}`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
