import { burn, type Device, type Source } from '../engine/kit';
import { useWidth } from './TideChart';
import { clock, dur } from './format';

/** The hours ahead as rows of windows, one row per device. A window is lit while that device would still be running. */
export function Burn({ devices, sources, startHour, from, tz, open, onOpen, onToggle, children }: { devices: Device[]; sources: Source[]; startHour: number; from: number; tz?: string; open: string | null; onOpen: (id: string | null) => void; onToggle: (id: string, on: boolean) => void; children: (d: Device) => React.ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>(), b = burn(devices, sources, startHour), small = w > 0 && innerWidth <= 700;
  const span = [12, 24, 48, 72, 120, 168].find(q => q >= Math.max(10, b.R * 1.3)) ?? 168, L = small ? 0 : 268, n = Math.max(12, Math.min(96, Math.floor((w - L) / (small ? 8 : 11)))), step = span / n, cw = (w - L) / n, x = (h: number) => (h / span) * (w - L);
  const rows = [...devices].sort((a, z) => Number(z.critical) - Number(a.critical)), H = 30, dead = b.R < span;
  const tick = span <= 12 ? (small ? 4 : 2) : span <= 24 ? (small ? 6 : 3) : span <= 48 ? (small ? 12 : 6) : span <= 72 ? 12 : 24;
  return <div ref={ref} className="burn">{w > 0 && <>
    <div className="burnrow axis" aria-hidden><span />{<svg width={w - L} height={26}>{Array.from({ length: Math.floor(span / tick) + 1 }, (_, i) => i * tick).filter(h => x(h) < w - L - 30 && (!h || x(h) > 118) && !(dead && x(h) > x(b.R) - 40 && x(h) < x(b.R) + 175)).map(h => <text key={h} x={x(h) + (h ? 0 : 1)} y={17} textAnchor={h ? 'middle' : 'start'} className="ax">{h ? (span > 72 ? `day ${h / 24}` : clock(Math.round((from + h * 36e5) / 36e5) * 36e5, tz).replace(':00 ', ' ')) : 'power fails'}</text>)}</svg>}</div>
    <ul>{rows.map(d => <li key={d.id} className={open === d.id ? 'open' : ''}><div className="burnrow">
      <div className="who2"><input type="checkbox" checked={d.on} aria-label={`${d.name} is on`} onChange={e => onToggle(d.id, e.target.checked)} /><button onClick={() => onOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}><span>{d.name}</span><small>{d.watts} W{d.critical ? '' : ', can wait'}</small></button></div>
      <svg width={w - L} height={H} role="img" aria-label={d.on ? `${d.name} runs for ${b.R >= 168 ? 'more than a week' : dur(b.R)}` : `${d.name} is switched off`}>{Array.from({ length: n }, (_, i) => { const t = (i + .5) * step, s = b.state(d, t); return <rect key={i} x={i * cw + 1} y={7} width={Math.max(2, cw - 2.5)} height={H - 12} rx={1.5} className={`win ${s}${d.critical ? ' crit' : ''}`} />; })}</svg></div>
      {open === d.id && <div className="burnedit">{children(d)}</div>}</li>)}</ul>
    <div className="burnrow cell"><span className="who2 lab">Left in the batteries</span><svg width={w - L} height={46} role="img" aria-label={`The shared batteries are empty after ${dur(b.R)}`}><path className="cellfill" d={`M0 44` + Array.from({ length: 61 }, (_, i) => { const t = Math.min(span, b.R) * i / 60; return `L${x(t).toFixed(1)} ${(44 - (t >= b.R && b.R < 168 ? 0 : b.left(t)) * 40).toFixed(1)}`; }).join('') + `L${x(Math.min(span, b.R)).toFixed(1)} 44Z`} /><line x1={0} x2={w - L} y1={44.5} y2={44.5} className="grid" /></svg></div>
    {dead && <div className="burnend" style={{ left: L + x(b.R) }}><i /><b style={x(b.R) > w - L - 150 ? { right: 8 } : { left: 8 }}>{b.R <= 0 ? 'nothing to run on' : `stops at ${clock(from + b.R * 36e5, tz)}`}</b></div>}
  </>}</div>;
}
