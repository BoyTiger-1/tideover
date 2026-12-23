import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DAY, Street, townH, type Look } from './street';
import { localHour } from '../ui/format';

const Ctx = createContext<{ set: (l: Look) => void; street: React.RefObject<Street | null>; slot: HTMLDivElement | null }>({ set: () => {}, street: { current: null }, slot: null });

/** Mounted once behind every page, so going from one page to the next is the same street at another hour. */
export function SceneProvider({ children, hidden }: { children: ReactNode; hidden: boolean }) {
  const sky = useRef<HTMLCanvasElement>(null), town = useRef<HTMLCanvasElement>(null), street = useRef<Street | null>(null), last = useRef<Look | null>(null), [slot, setSlot] = useState<HTMLDivElement | null>(null), off = useRef(hidden); off.current = hidden;
  const at = () => innerWidth / innerHeight > 1 ? .7 : .64;
  const push = () => { if (last.current) street.current?.set(off.current ? { ...last.current, still: true } : last.current, at()); };
  useEffect(() => {
    const s = new Street(sky.current!, town.current!, (ink, l) => { const d = document.documentElement; if (d.dataset.ink !== ink) d.dataset.ink = ink; const c = `rgb(${l.top.map(v => Math.round(v * 255)).join()})`; if (d.style.getPropertyValue('--skytop') !== c) d.style.setProperty('--skytop', c); }, at());
    street.current = s; push(); return () => { s.destroy(); street.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(push, [hidden]);
  const v = useMemo(() => ({ street, slot, set: (l: Look) => { last.current = l; push(); } }), [slot]);
  return <Ctx.Provider value={v}><div className="scene" hidden={hidden} aria-hidden><canvas ref={sky} /></div><div className="behind" hidden={hidden} ref={setSlot} /><div className="scene front" hidden={hidden} aria-hidden><canvas ref={town} /></div>{children}</Ctx.Provider>;
}
/** Say what the street should look like. Rebuilt when a dependency or the window size changes. */
export function useLook(make: () => Partial<Look>, deps: unknown[]) {
  const { set } = useContext(Ctx), [n, bump] = useState(0);
  useEffect(() => { const f = () => bump(q => q + 1); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { set({ ...DAY, hour: localHour(Date.now()), ...make() }); }, [...deps, n]);
}
/** Words that stand in the sky, behind the rooftops. */
export function Behind({ children }: { children: ReactNode }) { const { slot } = useContext(Ctx); return slot ? createPortal(children, slot) : null; }
export const useStreet = () => useContext(Ctx).street;
/** How tall the painted street is, matching the scene's own sum. */
export const streetH = () => townH(innerWidth, innerHeight);
/** Lift that leaves `show` pixels of street above a sheet whose top edge is at `y`. */
export const liftFor = (y: number, show: number) => innerHeight - y - (streetH() - show);
