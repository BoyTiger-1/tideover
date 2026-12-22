import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NightScene, US, world, type Cam, type Shot } from './sky';
import type { County } from '../engine/features';

const Ctx = createContext<{ set: (s: Shot) => void; scene: React.RefObject<NightScene | null> }>({ set: () => {}, scene: { current: null } });

/** Mounted once, behind everything, so moving between pages is a camera move and not a cut. */
export function NightProvider({ children, hidden }: { children: ReactNode; hidden?: boolean }) {
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), scene = useRef<NightScene | null>(null), last = useRef<Shot | null>(null), [ready, setReady] = useState(false);
  useEffect(() => { const s = new NightScene(a.current!, b.current!, () => setReady(true)); scene.current = s; if (last.current) s.set(last.current); return () => { s.destroy(); scene.current = null; }; }, []);
  useEffect(() => { const f = () => { if (box.current) box.current.style.opacity = String(Math.max(0, 1 - Math.max(0, scrollY - innerHeight * .12) / (innerHeight * .62))); }; f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  const v = useMemo(() => ({ scene, set: (s: Shot) => { last.current = s; scene.current?.set(s); } }), []);
  return <Ctx.Provider value={v}><div ref={box} className={'night' + (ready ? ' ready' : '')} aria-hidden hidden={hidden}><canvas ref={a} /><canvas ref={b} /></div>{children}</Ctx.Provider>;
}
/** Point the shared scene somewhere. The shot is rebuilt whenever a dependency changes. */
export function useNight(make: () => Shot | null, deps: unknown[]) {
  const { set } = useContext(Ctx);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const s = make(); if (s) set(s); }, deps);
  const [, bump] = useState(0); useEffect(() => { const f = () => bump(n => n + 1); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
}
/** A see-through part of a page where the scene can be pointed at. */
export function Stage({ children, className = '', onHover, onPick, label }: { children?: ReactNode; className?: string; onHover?: (f: number | null) => void; onPick?: (f: number) => void; label?: string }) {
  const { scene } = useContext(Ctx), last = useRef<number | null>(null);
  const at = (e: React.PointerEvent | React.MouseEvent) => (e.target as Element).closest('.panel,a,button,input,label,select') ? null : scene.current?.pick(e.clientX, e.clientY) ?? null;
  return <div className={'stage ' + className} role={label ? 'group' : undefined} aria-label={label} style={onPick ? { cursor: 'crosshair' } : undefined}
    onPointerMove={onHover && (e => { const f = at(e); if (f !== last.current) { last.current = f; onHover(f); } })} onPointerLeave={onHover && (() => { last.current = null; onHover(null); })} onClick={onPick && (e => { const f = at(e); if (f) onPick(f); })}>{children}</div>;
}
export const phone = () => typeof innerWidth !== 'undefined' && innerWidth <= 900;
/** Looking down at an angle on one county, leaving room for text on the left. */
export function over(c: Pick<County, 'lon' | 'lat'>, dist = 150, pitch = .62, yaw = -.1): { cam: Cam; off: [number, number] } {
  const [x, y] = world(c.lon, c.lat); return { cam: { x, y, dist: phone() ? dist * 1.15 : dist, pitch, yaw }, off: phone() ? [0, -.12] : [.32, -.05] };
}
export const wholeUS = (off: [number, number] = [.24, -.04], dist = US.dist): { cam: Cam; off: [number, number] } => phone() ? { cam: { ...US, dist: 5200 }, off: [0, .1] } : { cam: { ...US, dist }, off };
