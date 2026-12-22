import { useEffect, useRef, useState, type ReactNode } from 'react';
import { loadReplays, useAsync } from '../data';
import { realisedCurve } from '../engine/decide';
import { INVERTER_EFF } from '../engine/kit';
import { Street, sky } from './Street';
import { localHour, nf } from './format';

const SIZES = [1024, 3072, 6144];
/**
 * Harris County, Texas, from the hour Hurricane Beryl's outage peaked. The visitor drags through real hours;
 * the sky, the hundred windows and one battery-powered home all follow.
 */
export function Hero({ children }: { children: ReactNode }) {
  const r = useAsync(loadReplays, []), b = r.data?.find(q => q.id === 'beryl'), [wh, setWh] = useState(3072), [h, setH] = useState(0), touched = useRef(false);
  const peak = b ? b.v.indexOf(Math.max(...b.v)) : 0, t0 = b ? Date.parse(b.start + ':00Z') + peak * 3600e3 : Date.UTC(2024, 6, 8, 17), curve = b ? realisedCurve(b.v, peak) : [1];
  const end = (wh * INVERTER_EFF) / 300, max = 192, k = Math.min(h, curve.length - 1), at = (q: number) => { const i = Math.floor(q); return curve[i] + ((curve[i + 1] ?? curve[i]) - curve[i]) * (q - i); }, dark = Math.round(at(k) * 100);
  // One pass on arrival, up to the moment the battery dies, then it is the visitor's.
  useEffect(() => {
    if (!b || touched.current) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setH(Math.ceil(end)); return; }
    let id = 0; const s = performance.now(); const go = (n: number) => { if (touched.current) return; const f = Math.min(1, (n - s) / 3200); setH(f * Math.ceil(end)); if (f < 1) id = requestAnimationFrame(go); }; id = requestAnimationFrame(go); return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b]);
  const t = t0 + h * 3600e3, tz = 'America/Chicago', [a, z] = sky(localHour(t, tz)), alive = h < end;
  const say = alive ? <><b>Your oxygen concentrator is running.</b> {dark} of 100 homes are dark with you.</> : dark >= 1 ? <><b>The battery died {Math.round(h - end) < 1 ? 'just now' : `${Math.round(h - end)} hours ago`}.</b> {dark} of 100 homes are still dark.</> : <><b>Nearly everyone has power back.</b> The battery died {Math.round(h - end)} hours ago.</>;
  return <section className="stage" style={{ background: `linear-gradient(${a},${z})` }}>
    <div className="stagetext">{children}</div>
    <div className="stagebottom">
      <div className="stagesay"><p className="saytime">{new Date(t).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', timeZone: tz })}</p><p aria-live="off">{r.error ? 'The storm data did not load. The rest of the app still works.' : say}</p></div>
      <Street bare dark={at(k)} hour={localHour(t, tz)} home={alive ? 'battery' : at(k) < .05 ? 'grid' : 'dark'} label={`Houston after Hurricane Beryl, hour ${Math.round(h)}: ${dark} of 100 homes still dark`} />
    </div>
    <div className="curbctl"><label><span className="vh">Hours after the outage peaked</span><input type="range" min={0} max={max} step={1} value={Math.round(h)} onChange={e => { touched.current = true; setH(+e.target.value); }} aria-valuetext={`Hour ${Math.round(h)}, ${dark} of 100 homes dark`} style={{ '--lamp-end': (end / max) * 100 + '%' } as React.CSSProperties} /></label>
      <p>Drag through Houston after Hurricane Beryl, July 2024. Real records, hour {Math.round(h)}.</p>
      <fieldset><legend>Battery</legend>{SIZES.map(s => <label key={s}><input type="radio" name="wh" checked={wh === s} onChange={() => { touched.current = true; setWh(s); }} />{nf.format(s)} Wh</label>)}</fieldset></div>
  </section>;
}
