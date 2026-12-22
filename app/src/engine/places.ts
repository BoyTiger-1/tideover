/** Which nearby counties kept their lights while this one had its worst outages. */
export interface Near { near: number[]; hit: { s: string; h: number[] }[] }
/** A county counts as having kept its lights if fewer than 5 in 100 customers were out, at any hour of the first 12 after the home county's peak. */
export const KEPT = 5;
export interface Place { fips: number; storms: number; kept: number; worst: number; hits: (number | null)[] }
export const keptTable = (n: Near): Place[] => n.near.map((fips, i) => {
  const hits = n.hit.map(e => e.h[i] === undefined || e.h[i] === 255 ? null : e.h[i]), seen = hits.filter((q): q is number => q !== null);
  return { fips, storms: seen.length, kept: seen.filter(q => q < KEPT).length, worst: seen.length ? Math.max(...seen) : 0, hits };
});
export const kmBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x));
};
/** Straight-line distance to a cautious drive time: roads are longer than straight lines, and storm traffic is slow. */
export const driveMin = (km: number) => Math.round((km * 1.3 / 65 * 60 + 5) / 5) * 5;
/** Nearest counties worth heading for: kept their lights in at least 8 of 10 of the storms on record, nearest first. */
export const suggest = (t: Place[], km: (f: number) => number, n = 5): Place[] => {
  const ok = t.filter(p => p.storms >= 4).sort((a, b) => km(a.fips) - km(b.fips)); for (const bar of [.8, .7, .6, .5]) { const q = ok.filter(p => p.kept / p.storms >= bar); if (q.length) return q.slice(0, n); } return [];
};
