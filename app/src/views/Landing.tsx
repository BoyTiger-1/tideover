import { useEffect, useMemo, useRef, useState } from 'react';
import { load, loadCounties, loadReplays, loadWeights, useAsync } from '../data';
import { assess, runwayLeft, survivalAt } from '../situation';
import { runway } from '../engine/kit';
import { active, addHousehold, newHousehold, sampleHousehold, useStore, type Household } from '../store';
import { beginOutage } from '../live';
import { go } from '../router';
import { Mark } from '../App';
import { streetH, useLook } from '../scene/Scene';
import { BigWord } from '../ui/pictures';
import { Start } from './Start';
import { About } from './About';
import { clock, day, dur, pct } from '../ui/format';

const TZ = 'America/Chicago', HARRIS = 48201, OUT = 15, WH = 3072;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const demo: Household = { ...newHousehold('Example'), fips: HARRIS, travelMin: 45, reserveH: 1, devices: [{ id: 'o', kind: 'o2_5', name: 'Oxygen concentrator', watts: 300, hoursPerDay: 24, when: 'any', critical: true, internalH: 0, tankH: 0, on: true }], sources: [{ id: 'b', kind: 'battery', name: 'Battery', wh: WH, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 }] };

/** One real storm on one street. Scroll, and the hours pass. The question at the bottom works from the first second. */
export function Landing({ route }: { route: string[] }) {
  const s = useStore(), had = active(s), preset = route[0] === 'start' ? +route[1] || null : null, g = useAsync(() => load<{ t0: string; out: number[] }>('beryl.json'), []), m = useAsync(() => Promise.all([loadReplays(), loadWeights(), loadCounties()]), []);
  const [p, setP] = useState(0), track = useRef<HTMLDivElement>(null), dock = useRef<HTMLDivElement>(null), say = useRef<HTMLDivElement>(null), [box, setBox] = useState({ dock: 230, say: 170 }), [asking, setAsking] = useState(false);
  useEffect(() => { const f = () => { const r = track.current!.getBoundingClientRect(); setP(clamp(-r.top / (r.height - innerHeight))); }; f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  useEffect(() => { const f = () => setBox({ dock: dock.current!.offsetHeight, say: say.current!.getBoundingClientRect().bottom }); const o = new ResizeObserver(f); o.observe(dock.current!); o.observe(say.current!); return () => o.disconnect(); }, []);
  /* 11 AM to 2 PM the count halves and then doubles again, which looks like utilities dropping out of the feed. We draw a line across it and say so below. */ const out = useMemo(() => (g.data?.out ?? []).map((q, i, a) => i > 15 && i < 20 ? Math.round(a[15] + (a[20] - a[15]) * (i - 15) / 5) : q), [g.data]), R = useMemo(() => runway(demo.devices, demo.sources, 12), []), dead = OUT + R, at = (h: number) => { const i = Math.floor(h); return lerp(out[i] ?? 0, out[i + 1] ?? out[i] ?? 0, h - i) / 10; };
  const h = p < .32 ? lerp(1, OUT, seg(p, .03, .3)) : p < .64 ? lerp(OUT, dead + .02, seg(p, .36, .58)) : lerp(dead + .02, 191, seg(p, .68, .9) ** 1.7), t = Date.UTC(2024, 6, 8) + h * 36e5;
  // The county's record has a gap overnight, so between landfall and the first count the lights go out evenly.
  const dark = h < OUT ? 100 - (100 - (out[OUT] ?? 0) / 10) - (out[OUT] ?? 0) / 10 * (1 - seg(h, 9, OUT)) : at(h), lit = 100 - dark, n = Math.round(dark), local = (h + 19) % 24, story = p > .025 && !asking;
  const storm = h < 9 ? seg(h, 2, 9) : 1 - seg(h, 17, 27), landscape = innerWidth / innerHeight > 1, lift = Math.max(40, Math.min(landscape ? box.dock - 60 : box.dock - 10, innerHeight - streetH() - box.say - (landscape ? 130 : 104)));
  useLook(() => ({ hour: local, storm: Math.max(0, storm), wind: Math.max(.15, storm), lit, home: h < OUT || h > 170 ? 'grid' : h < dead ? 'battery' : 'dark', level: h < OUT ? 1 : clamp((dead - h) / R), lift, fast: true }), [h, lit, lift]);
  const said = useMemo(() => {
    if (!m.data || !out.length) return null; const [reps, w, cs] = m.data, rep = reps.find(r => r.id === 'beryl')!, c = cs.find(q => q.fips === HARRIS)!, o = { id: 'x', householdId: demo.id, startedAt: 0, scope: 'wide' as const, readings: [], warnings: null, practice: { id: 'beryl', hour: 2 } };
    const v = assess(demo, o, c, w, 0, rep), left = Math.max(0, runwayLeft(demo, { ...o, practice: undefined, startedAt: Date.UTC(2024, 6, 8, OUT) }, v.now, TZ)); return { dark: survivalAt(v.forecast.mean, left), leave: v.now + Math.max(0, left - 1.75) * 36e5 };
  }, [m.data, out.length]);
  const practice = () => { beginOutage(had?.fips ? had : addHousehold(sampleHousehold()), { practice: { id: 'beryl', hour: 1 } }); go(''); }, jump = (q: number) => { const r = track.current!; scrollTo({ top: r.offsetTop + q * (r.offsetHeight - innerHeight), behavior: 'instant' }); };
  const tell = h < 3 ? 'A street of a hundred homes. In one of them, someone breathes with an oxygen concentrator.' : h < 8.6 ? 'Hurricane Beryl is coming in from the Gulf. Everything is still on.' : h < OUT - .2 ? 'The storm comes ashore southwest of Houston before dawn, and the lights start to go.' : h < OUT + .6 ? `By ten, ${n} of every 100 homes in Harris County are dark. The battery takes over.` : h < dead ? `${dur(dead - h)} left in the battery. ${n} of 100 homes are dark.` : h < dead + 1.5 ? `The battery is empty. ${n} of 100 homes are still dark.` : p < .92 ? `${day(t, TZ)}. ${n} of 100 are still dark.` : said ? `Two hours in, Tideover would have said: leave by ${clock(said.leave, TZ)}. It put the chance of still being dark when the battery ended at ${pct(said.dark)}.` : '';
  const hourText = new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', ...(Math.abs(h - dead) < .4 ? { minute: '2-digit' } : {}), timeZone: TZ }), [num, ap] = hourText.split(/\s/);
  return <><div className="land" ref={track}><div className="pin">
    <div className="brand"><Mark />Tideover</div>
    <div className="say" ref={say}>{story ? <p className="when">{new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: TZ })}, Houston</p> : <h1>When the power goes out, know how long you have and when to leave.</h1>}</div>
    <BigWord bare len={num.length * (num.includes(':') ? .9 : 1) + 1.1} top={box.say} lift={lift}>{num}<small>{ap}</small></BigWord>
    <div className="dock" ref={dock}>{!story ? <Start preset={preset} onSample={() => { addHousehold(sampleHousehold()); go(''); }} onBusy={setAsking} /> : <div className="tellrow"><p aria-live="off">{tell}</p>
      {p > .92 ? <div className="row"><button className="btn" onClick={() => jump(0)}>Set up my home</button><button className="btn ghost" onClick={practice}>Try this storm</button></div> : <button className="btn" onClick={() => jump(0)}>Set up my home</button>}
      <div className="time"><input type="range" min={0} max={1000} value={Math.round(p * 1000)} aria-label="Move through the storm" aria-valuetext={`${day(t, TZ)} ${clock(t, TZ)}, ${n} of 100 homes dark`} onChange={e => jump(+e.target.value / 1000)} /></div></div>}</div>
  </div></div><About onStart={() => jump(0)} onPractice={practice} /></>;
}
