import { useMemo, useState, type ReactNode } from 'react';
import { loadCounties, load, useAsync } from '../data';
import type { County } from '../engine/features';
import { placeName, compact } from './format';
import { Stage, useNight, wholeUS } from './Night';

/** Empty, loading, error and first-run states: the whole country at night, and one thing to do. */
export function Blank({ title, body, children }: { title: ReactNode; body?: ReactNode; children?: ReactNode }) {
  useNight(() => ({ ...wholeUS([.28, -.02]), amber: true }), []);
  return <Stage className="blankpage"><div className="panel"><h1>{title}</h1>{body && <p className="lead">{body}</p>}{children && <div className="row">{children}</div>}</div></Stage>;
}

export const Page = ({ title, lead, children, wide }: { title: ReactNode; lead?: ReactNode; children: ReactNode; wide?: boolean }) =>
  <div className={wide ? 'page wide' : 'page'}><div className="head"><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>{children}</div>;

export const Loading = ({ what }: { what: string }) => <p className="quiet" role="status">Loading {what}…</p>;
export const Failed = ({ what, error }: { what: string; error: string }) => <p className="notice bad" role="alert">Could not load {what}. {navigator.onLine ? error : 'You are offline, and this part was not saved to the phone yet.'}</p>;

export function Num({ label, value, onChange, unit, min = 0, max = 1e6, step = 1, hint }: { label: string; value: number; onChange: (n: number) => void; unit?: string; min?: number; max?: number; step?: number; hint?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  return <label className="field"><span>{label}</span><span className="inp"><input type="number" inputMode="decimal" min={min} max={max} step={step} value={txt ?? value}
    onChange={e => { setTxt(e.target.value); const n = parseFloat(e.target.value); if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))); }} onBlur={() => setTxt(null)} />{unit && <em>{unit}</em>}</span>{hint && <small>{hint}</small>}</label>;
}
export const Text = ({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (s: string) => void; placeholder?: string; type?: string }) =>
  <label className="field"><span>{label}</span><span className="inp"><input type={type} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} /></span></label>;

/** County lookup by name or ZIP. */
export function CountyPicker({ value, onPick, label = 'County or ZIP code' }: { value: County | null; onPick: (c: County) => void; label?: string }) {
  const cs = useAsync(loadCounties, []), [q, setQ] = useState(''), [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  const zips = useAsync(() => /^\d{5}$/.test(q.trim()) ? load<Record<string, number>>('zips.json') : Promise.resolve(null), [/^\d{5}$/.test(q.trim())]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase(); if (!cs.data || t.length < 2) return [];
    if (/^\d{5}$/.test(t)) { const f = zips.data?.[t]; return cs.data.filter(c => c.fips === f); }
    if (/^\d+$/.test(t)) return [];
    const [n, st] = t.split(',').map(x => x.trim());
    return cs.data.filter(c => c.name.toLowerCase().includes(n) && (!st || c.state.toLowerCase().startsWith(st)))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(n)) - Number(a.name.toLowerCase().startsWith(n)) || b.customers - a.customers).slice(0, 8);
  }, [q, cs.data, zips.data]);
  const pick = (c: County) => { onPick(c); setQ(''); setOpen(false); };
  return <div className="combo field"><label><span>{label}</span><span className="inp"><input role="combobox" aria-expanded={open && hits.length > 0} aria-controls="county-hits" autoComplete="off"
    className={value ? 'chosen' : undefined} placeholder={value ? placeName(value) : 'e.g. 77084 or Harris, TX'} value={q} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
    onChange={e => { setQ(e.target.value); setOpen(true); setHi(0); }}
    onKeyDown={e => { if (e.key === 'ArrowDown') { setHi(h => Math.min(h + 1, hits.length - 1)); e.preventDefault(); } else if (e.key === 'ArrowUp') { setHi(h => Math.max(0, h - 1)); e.preventDefault(); } else if (e.key === 'Enter' && hits[hi]) { pick(hits[hi]); e.preventDefault(); } else if (e.key === 'Escape') setOpen(false); }} /></span></label>
    {open && q.trim().length >= 2 && <ul id="county-hits" role="listbox">{hits.map((c, i) => <li key={c.fips} role="option" aria-selected={i === hi} onPointerDown={() => pick(c)}>{placeName(c)}<small>{compact.format(c.customers)} electric customers</small></li>)}
      {!hits.length && <li className="none">{cs.loading || zips.loading ? 'Looking…' : /^\d{1,4}$/.test(q.trim()) ? 'Keep typing the ZIP code' : 'No county matches that'}</li>}</ul>}
    {value && !q && <small>Set to {placeName(value)}</small>}
  </div>;
}
export function useCounty(fips: number | null | undefined) {
  const cs = useAsync(loadCounties, []);
  return { county: fips && cs.data ? cs.data.find(c => c.fips === fips) ?? null : null, loading: cs.loading, error: cs.error };
}
