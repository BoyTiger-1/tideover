import { useEffect, useRef, useState } from 'react';
import { ORDER } from '../scene/order';
import { lightAt } from '../scene/palette';
import { Behind, streetH } from '../scene/Scene';

/** A number big enough to stand behind the rooftops. `top` is where the words above it end, `lift` is the street's. */
export function BigWord({ children, len, top, lift, bare, color }: { children: React.ReactNode; /** letters, for sizing */ len: number; top: number; lift: number; bare?: boolean; color?: string }) {
  const ref = useRef<HTMLDivElement>(null), [size, set] = useState({ W: innerWidth, H: innerHeight });
  useEffect(() => { const f = () => set({ W: innerWidth, H: innerHeight }); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => { if (bare) return; const f = () => { if (ref.current) { ref.current.style.opacity = String(Math.max(0, 1 - scrollY / 260)); ref.current.style.transform = `translateY(${-scrollY}px)`; } }; f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, [bare]);
  const rail = bare || size.W < 900 ? 0 : 124, ridge = size.H - lift - streetH() * 1.01, room = Math.max(60, ridge - top - 10), font = Math.min(room / .68, (size.W - rail) * .92 / (len * .57), 420);
  return <Behind><div ref={ref} className="bigword" aria-hidden style={{ left: rail, fontSize: font, top: ridge + font * .045 - font * .75, color: color ?? 'var(--sky)' }}>{children}</div></Behind>;
}
/** 7 h 30 min, with the units small. */
export function Big({ h }: { h: number }) {
  if (h >= 168) return <>7 days<small>+</small></>; if (h < 1) return <>{Math.max(0, Math.round(h * 60))}<small>min</small></>;
  if (h >= 48) return <>{Math.floor(h / 24)}<small>days</small>{Math.round(h % 24) || ''}{Math.round(h % 24) ? <small>h</small> : null}</>;
  const m = Math.round(h * 60); return h >= 10 ? <>{Math.round(h)}<small>h</small></> : <>{Math.floor(m / 60)}<small>h</small>{m % 60 ? <>{m % 60}<small>m</small></> : null}</>;
}
export const bigLen = (h: number) => h >= 168 ? 6.4 : h < 1 ? 3.4 : h >= 48 ? 5.2 : h >= 10 ? 2.9 : Math.round(h * 60) % 60 ? 4.4 : 2;

const HOUSE = 'M1 9.500 8 3l7 6.500V17H1z';
/** One hundred homes. Dark ones lost power; the darkest are the ones still waiting later. */
export function Homes({ lost, late, label }: { /** 0 to 100 that lost power */ lost: number; /** of those, still dark later */ late?: number; label: string }) {
  return <svg viewBox="0 0 400 100" role="img" aria-label={label} style={{ width: '100%', display: 'block' }}>{ORDER.map((r, i) => { const x = i % 20 * 20 + 2, y = Math.floor(i / 20) * 20, dark = r < lost, still = late !== undefined && r < late; return <g key={i} transform={`translate(${x} ${y})`}><path d={HOUSE} fill={dark ? 'var(--off)' : 'var(--soft2)'} stroke={still ? 'var(--bad)' : 'none'} strokeWidth={2} strokeLinejoin="round" /><rect x={5} y={10} width={6} height={5} rx={1} fill={dark ? 'var(--sheet)' : 'var(--lamp)'} /></g>; })}</svg>;
}
/** A small picture of one night: the sky at that hour, and as many lit windows as there really were. */
export function MiniNight({ hour, lit, storm = 0, mine }: { hour: number; /** 0 to 1 */ lit: number; storm?: number; /** your window: on or off */ mine?: boolean }) {
  const l = lightAt(hour, storm, 1 - lit), c = (q: number[]) => `rgb(${q.map(v => Math.round(v * 255)).join()})`, id = `m${Math.round(hour * 10)}-${Math.round(storm * 10)}-${Math.round(lit * 10)}`, n = 26, on = Math.round(lit * n), shade = (k: number) => c(l.amb.map((v, i) => v * [.42, .62, .5][i] * k));
  return <svg viewBox="0 0 250 180" preserveAspectRatio="xMidYMax slice" aria-hidden><defs><linearGradient id={id} x2="0" y2="1"><stop offset="0" stopColor={c(l.top)} /><stop offset=".45" stopColor={c(l.mid)} /><stop offset=".78" stopColor={c(l.low)} /></linearGradient></defs><rect width={250} height={180} fill={`url(#${id})`} />
    {l.night > .5 && Array.from({ length: 22 }, (_, i) => <circle key={i} cx={(i * 83) % 250} cy={(i * 47) % 78} r={i % 3 ? .8 : 1.3} fill="#fff" opacity={.75 * (1 - storm)} />)}
    {storm > .3 && [[40, 34, 60], [130, 22, 74], [214, 44, 56]].map(([x, y, w]) => <ellipse key={x} cx={x} cy={y} rx={w} ry={17} fill={c(l.cloudShade)} opacity={.8} />)}
    <path d="M0 96q60-22 130-6t120-10v110H0z" fill={shade(1.15)} /><path d="M0 122q70-18 140 0t110-8v70H0z" fill={shade(.9)} />
    {Array.from({ length: n }, (_, i) => { const row = i % 3, k = [.62, .82, 1.06][row], x = (Math.floor(i / 3) * 28.500 + row * 9 + Math.sin(i * 5.300) * 6 + 2) % 244, y = [88, 108, 132][row] + Math.sin(i * 2.100) * 6, lit1 = (i * 17) % n < on; return <g key={i} transform={`translate(${x} ${y}) scale(${k})`}><path d={HOUSE} fill={c(l.amb.map((v, j) => v * [.86, .7, .62][(j + i) % 3]))} /><rect x={4.500} y={10} width={7} height={5} rx={.8} fill={lit1 ? '#FFDC8C' : c(l.amb.map(v => v * .22))} /></g>; })}
    <path d="M0 158q90-16 250-3v30H0z" fill={shade(.62)} />{mine !== undefined && <g transform="translate(150 116) scale(2.500)"><path d={HOUSE} fill={c(l.amb.map((v, j) => v * [.98, .8, .55][j]))} /><path d="M-.5 10 8 2.300 16.500 10" fill="none" stroke={c(l.amb.map((v, j) => v * [.75, .3, .28][j]))} strokeWidth={2.200} strokeLinecap="round" /><rect x={4} y={9.600} width={8} height={5.600} rx={1} fill={mine ? '#FFB01F' : '#141B3A'} /></g>}</svg>;
}
