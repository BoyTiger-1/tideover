export const nf = new Intl.NumberFormat('en-US');
export const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
/** For the middle of a sentence: “oxygen concentrator, 5 L”, but still “CPAP”. */
export const low = (s: string) => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
export function pct(p: number): string {
  if (p > 0 && p < 0.01) return 'under 1%';
  if (p > 0.99 && p < 1) return 'over 99%';
  return Math.round(p * 100) + '%';
}
export function dur(h: number): string {
  if (h >= 168) return 'over 7 days';
  if (h < 1) return Math.max(0, Math.round(h * 60)) + ' min';
  if (h < 10) { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`; }
  if (h < 48) return Math.round(h) + ' h';
  const d = Math.floor(h / 24), r = Math.round(h - d * 24);
  return r === 24 ? `${d + 1} days` : `${d} days${r ? ' ' + r + ' h' : ''}`;
}
export const clock = (t: number, tz?: string) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
export const day = (t: number, tz?: string) => new Date(t).toLocaleDateString('en-US', { weekday: 'long', timeZone: tz });
export const dateKey = (t: number, tz?: string) => new Date(t).toLocaleDateString('en-US', { timeZone: tz });
export const longDate = (t: number, tz?: string) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: tz });
export function when(t: number, now: number, tz?: string): string {
  const same = dateKey(t, tz) === dateKey(now, tz), next = dateKey(t, tz) === dateKey(now + 864e5, tz);
  return clock(t, tz) + (same ? '' : next ? ' tomorrow' : ' ' + day(t, tz));
}
export function localHour(t: number, tz?: string): number {
  const p = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone: tz }).formatToParts(new Date(t));
  return +p.find(q => q.type === 'hour')!.value + +p.find(q => q.type === 'minute')!.value / 60;
}
export const placeName = (c: { name: string; state: string }) => `${c.name}, ${c.state}`;
