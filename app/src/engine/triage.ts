import { featurize, eventThreshold, type County, type Warn } from './features';
import { darkAfter, type PastOutage } from './decide';
import { forward, survivalAt, type Weights } from './model';

/** The published customer totals are modelled and run low in a few counties, so the largest count on record also sets the ceiling. */
export const mostOut = (c: County) => Math.max(c.customers, c.worst);
/** People on powered equipment in this county still without power R hours after an outage peaked, if they lost it at the same rate as everyone else. */
export const stopped = (c: County, e: PastOutage, R: number) => c.dme * Math.min(1, e.v[e.p] / c.customers) * (R > 0 ? darkAfter(e, R) : 1);
export interface Row { county: County; out: number; hours: number | null }
export interface Parsed { rows: Row[]; problems: string[] }

const STATES: Record<string, string> = Object.fromEntries('Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Puerto Rico PR,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY'.split(',').map(s => [s.slice(0, -3).toLowerCase(), s.slice(-2)]));
const norm = (s: string) => s.toLowerCase().replace(/\b(county|parish|borough|census area|municipality)\b/g, '').replace(/[^a-z]/g, '');

/** Splits one delimited line, honouring quotes. */
export function cells(line: string): string[] {
  const sep = line.includes('\t') ? '\t' : ','; const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  out.push(cur.trim()); return out;
}

/** Accepts "FIPS, customers out, hours" or "County, State, customers out, hours", with or without a header row. */
export function parseCounts(text: string, counties: County[]): Parsed {
  const byFips = new Map(counties.map(c => [c.fips, c])), byName = new Map(counties.map(c => [norm(c.name) + '|' + c.state, c]));
  const rows = new Map<number, Row>(), problems: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const c = cells(line); let county: County | undefined, rest: string[];
    if (/^\d{4,5}$/.test(c[0])) { county = byFips.get(+c[0]); rest = c.slice(1); }
    else { const st = STATES[c[1]?.toLowerCase()] ?? c[1]?.toUpperCase(); county = byName.get(norm(c[0]) + '|' + st); rest = c.slice(2); }
    // Unquoted thousands separators split one number into two cells; refuse rather than guess.
    const num = (s?: string) => s === undefined || s === '' ? null : /^\d[\d,]*(\.\d+)?$/.test(s) ? parseFloat(s.replace(/,/g, '')) : NaN;
    const out = num(rest[0]), hours = num(rest[1]);
    if (i === 0 && !county && !(out! >= 0)) return; // header
    if (!county) { problems.push(`Line ${i + 1}: no county called “${c.slice(0, 2).join(', ')}”.`); return; }
    if (out === null || Number.isNaN(out) || Number.isNaN(hours as number) || rest.filter(Boolean).length > 2) { problems.push(`Line ${i + 1}: could not read the numbers for ${county.name}. Put quotes round figures that contain commas.`); return; }
    if (out > mostOut(county) * 1.05) { problems.push(`Line ${i + 1}: ${out} is more than the ${mostOut(county)} customers in ${county.name}.`); return; }
    rows.set(county.fips, { county, out, hours });
  });
  return { rows: [...rows.values()], problems };
}

export interface Ranked extends Row { people: number; s8: number | null; s24: number | null; at8: number; at24: number }
/** People on powered equipment expected to be dark later, if they lost power at the same rate as everybody else. */
export function rank(rows: Row[], w: Weights, now: number, warn: ((fips: number) => Warn[] | null)): Ranked[] {
  return rows.filter(r => r.out > 0).map(r => {
    const people = r.county.dme * Math.min(1, r.out / r.county.customers);
    if (r.out < eventThreshold(r.county)) return { ...r, people, s8: null, s24: null, at8: 0, at24: 0 };
    const f = forward(w, featurize({ county: r.county, now, startedAt: now - (r.hours ?? 3) * 3600e3, readings: [{ t: now, out: r.out }], warnings: warn(r.county.fips) })).mean;
    const s8 = survivalAt(f, 8), s24 = survivalAt(f, 24);
    return { ...r, people, s8, s24, at8: people * s8, at24: people * s24 };
  }).sort((a, b) => b.at8 - a.at8);
}
