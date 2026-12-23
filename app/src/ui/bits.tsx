import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadCounties, load, useAsync } from '../data';
import type { County } from '../engine/features';
import { liftFor, useLook } from '../scene/Scene';
import type { Look } from '../scene/street';
import { Icon } from './icons';
import { placeName, compact } from './format';

/** Loading, empty, error and "nothing yet" screens: still the street, with one thing to do. */
export function Blank({ title, body, children, art }: { title: ReactNode; body?: ReactNode; children?: ReactNode; art?: ReactNode }) {
  useLook(() => ({ lift: 90 }), []);
  return <div className="hero"><div className="say"><h1>{title}</h1></div>{(body || children) && <div className="dock"><div className="gap" style={{ justifyItems: 'center', textAlign: 'center' }}>{art}{body && <p style={{ maxWidth: '52ch' }}>{body}</p>}{children && <div className="row c">{children}</div>}</div></div>}</div>;
}
/** Inner pages: words in the sky, the rooftops, then a sheet that slides up over the street. */
export function Page({ title, lead, look, deps = [], children, show = 110, plain }: { title: ReactNode; lead?: ReactNode; look?: () => Partial<Look>; deps?: unknown[]; children: ReactNode; show?: number; plain?: boolean }) {
  const band = useRef<HTMLDivElement>(null), [y, setY] = useState(0);
  useEffect(() => { const o = new ResizeObserver(() => setY(band.current!.offsetHeight)); o.observe(band.current!); return () => o.disconnect(); }, []);
  useLook(() => ({ lift: liftFor(y || 280, show), ...look?.() }), [y, ...deps]);
  return <><div className="band" ref={band} style={{ paddingBottom: show * .82 }}><h1>{title}</h1>{lead && <p>{lead}</p>}</div>{plain ? children : <div className="sheet stack">{children}</div>}</>;
}
/** A window over the page. The browser's own dialog, so Escape, focus and screen readers behave. */
export function Pop({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}><div className="pop"><header><h2>{title}</h2><button className="close" onClick={onClose} aria-label="Close"><Icon n="x" /></button></header>{children}</div></dialog>;
}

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
