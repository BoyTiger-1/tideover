import { useEffect, useMemo, useRef, useState } from 'react';
import { load, loadCounties, loadReplays, loadWeights, useAsync } from '../data';
import { runwayLeft, assess, survivalAt } from '../situation';
import { runway } from '../engine/kit';
import { active, addHousehold, newHousehold, sampleHousehold, useStore, type Household } from '../store';
import { beginOutage } from '../live';
import { go } from '../router';
import { Gulf, type Cam, type GulfData, type Scene } from '../ui/Gulf';
import { clock, day, dur, nf, pct } from '../ui/format';

const TZ = 'America/Chicago', T0 = Date.UTC(2024, 6, 8), START = 4, HARRIS = 48201, SIZES = [1024, 3072, 6144];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number) => Math.min(1, Math.max(0, x)), ease = (t: number) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const FAR: Cam = { x: 6, y: 14, dist: 150, pitch: .5, yaw: -.12 }, MID: Cam = { x: 4, y: 0, dist: 92, pitch: .74, yaw: .1 }, NEAR: Cam = { x: 0, y: 0, dist: 15, pitch: .5, yaw: .42 };
const between = (a: Cam, b: Cam, t: number): Cam => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), dist: a.dist * (b.dist / a.dist) ** t, pitch: lerp(a.pitch, b.pitch, t), yaw: lerp(a.yaw, b.yaw, t) });
const kit = (wh: number): Household => ({ ...newHousehold('Demo'), fips: HARRIS, travelMin: 45, reserveH: 1, devices: [{ id: 'o', kind: 'o2_5', name: 'Oxygen concentrator', watts: 300, hoursPerDay: 24, when: 'any', critical: true, internalH: 0, tankH: 0, on: true }], sources: [{ id: 'b', kind: 'battery', name: 'Battery', wh, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 }] });

/** One real night, told by one light. Scrolling and the slider are the same control. */
export function Story() {
  const s = useStore(), h0 = active(s), g = useAsync(() => load<GulfData>('gulf.json'), []);
  const m = useAsync(() => Promise.all([loadReplays(), loadWeights(), loadCounties()]), []);
  const [p, setP] = useState(0), [wh, setWh] = useState(3072), track = useRef<HTMLDivElement>(null), tag = useRef<HTMLDivElement>(null), lamp = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = () => { const r = track.current!.getBoundingClientRect(); setP(clamp(-r.top / (r.height - innerHeight))); };
    f(); addEventListener('scroll', f, { passive: true }); addEventListener('resize', f);
    return () => { removeEventListener('scroll', f); removeEventListener('resize', f); };
  }, []);
  const home = g.data?.out[g.data.fips.indexOf(HARRIS)] ?? [], peakV = Math.max(...home, 1), peak = home.indexOf(peakV), tOut = Math.max(6, peak);
  const R = runway(kit(wh).devices, kit(wh).sources, 12), tDead = tOut + R;
  const hour = p < .3 ? lerp(START, Math.max(peak, tOut), seg(p, .06, .3)) : p < .62 ? lerp(Math.max(peak, tOut), tDead + .6, seg(p, .36, .62)) : lerp(tDead + .6, 220, seg(p, .68, .9) ** 1.6);
  const state: Scene['home'] = hour < tOut ? 'grid' : hour < tDead ? 'battery' : hour > 190 ? 'grid' : 'dark';
  const scene = useRef<Scene>({ hour, cam: FAR, home: state });
  scene.current = { hour, home: state, cam: p < .3 ? between(FAR, MID, ease(seg(p, .04, .3))) : p < .68 ? between(MID, NEAR, ease(seg(p, .3, .44))) : between(NEAR, { ...FAR, yaw: .2 }, ease(seg(p, .68, .84))) };
  const outNow = (home[Math.round(hour)] ?? 0) / 1000, minSince = home.length ? Math.min(...home.slice(tOut, Math.max(tOut + 1, Math.round(hour) + 1))) : 0, peakSince = home[Math.max(peak, tOut)] || 1;
  const still = clamp(minSince / (home[tOut] || peakSince)), t = T0 + hour * 3600e3;
  // The forecast the model would have given two hours after this home went dark.
  const said = useMemo(() => {
    if (!m.data || !home.length) return null; const [reps, w, cs] = m.data, rep = reps.find(r => r.id === 'beryl')!, c = cs.find(q => q.fips === HARRIS)!, offH = (Date.parse(rep.start + ':00Z') - T0) / 3600e3, k = tOut + 2 - offH, hh = kit(wh);
    const o = { id: 'x', householdId: hh.id, startedAt: 0, scope: 'wide' as const, readings: [], warnings: null, practice: { id: 'beryl', hour: k } };
    const v = assess(hh, o, c, w, 0, rep), left = Math.max(0, runwayLeft(hh, { ...o, practice: undefined, startedAt: T0 + tOut * 3600e3 }, v.now, TZ));
    return { at: v.now, dark: survivalAt(v.forecast.mean, left), leave: v.now + Math.max(0, left - 1.75) * 3600e3 };
  }, [m.data, home, wh, tOut]);
  const jump = (q: number) => { const r = track.current!; scrollTo({ top: r.offsetTop + q * (r.offsetHeight - innerHeight), behavior: 'instant' }); };
  const practise = () => { beginOutage(h0?.fips ? h0 : addHousehold(sampleHousehold()), { practice: { id: 'beryl', hour: 1 } }); go('out'); };
  const act = p < .1 ? 0 : p < .34 ? 1 : p < .56 ? 2 : p < .7 ? 3 : p < .9 ? 4 : 5;
  const off: [number, number] = typeof innerWidth !== 'undefined' && innerWidth > 900 ? [lerp(.12, .3, seg(p, .3, .44)) - (p > .68 ? .18 * seg(p, .68, .84) : 0), lerp(-.32, -.05, seg(p, .04, .4))] : [0, -.3];
  return <div className="story" ref={track}><div className="pin">
    {g.data && <Gulf data={g.data} scene={scene} off={off} onFrame={([x, y, z], w, hh) => {
      const q = lamp.current, l = tag.current, on = x > 0 && x < w && y > 0 && y < hh; if (q) { q.style.transform = `translate(${x}px,${y}px) scale(${Math.min(1.5, Math.max(.34, 24 / z))})`; q.style.opacity = on ? '1' : '0'; } if (l) l.style.transform = `translate(${Math.min(x, w - 170)}px,${y}px)`; }} />}
    <div className="shade" /><div ref={lamp} className={'homelamp ' + state} aria-hidden /><div ref={tag} className="hometag" aria-hidden><span>{state === 'dark' ? 'battery empty' : state === 'battery' ? dur(Math.max(0, tDead - hour)) + ' left' : 'one home'}</span></div>
    <div className={'act a0' + (act === 0 ? ' on' : '')} inert={act !== 0}><h1>Will the battery outlast the outage?</h1><div className="side"><p>For homes that run on oxygen concentrators, ventilators and feeding pumps. Tideover forecasts the outage, checks it against your backup power, and says when to leave.</p><div className="row"><button className="btn" onClick={() => go('kit')}>{h0 ? 'Open my kit' : 'Set up my home'}</button><button className="btn ghost" onClick={practise}>Try it in a real storm</button></div></div></div>
    <div className={'act' + (act === 1 ? ' on' : '')} inert={act !== 1}><h2>Hurricane Beryl reaches Houston.</h2><p>{nf.format(Math.round(outNow * 1827686 / 1000) * 1000)} customers in Harris County are without power. Each point of light is 120 of them.</p></div>
    <div className={'act' + (act === 2 ? ' on' : '')} inert={act !== 2}><h2>One home has an oxygen concentrator.</h2><p>It draws 300 watts. A {nf.format(wh)} Wh battery keeps it going for {dur(R)}. The home is an example. The outage around it is real.</p></div>
    <div className={'act' + (act === 3 ? ' on' : '')} inert={act !== 3}><h2>{clock(T0 + tDead * 3600e3, TZ)}. The battery is empty.</h2><p>As many as {Math.round(still * 100)} of every 100 homes that went dark with it are still dark.</p></div>
    <div className={'act' + (act === 4 ? ' on' : '')} inert={act !== 4}><h2>{day(t, TZ)}. {Math.round(still * 100)} of 100 still dark.</h2><p>Some parts of the county waited more than a week.</p></div>
    <div className={'act a5' + (act === 5 ? ' on' : '')} inert={act !== 5}>{said && <><h2>Two hours in, Tideover would have said: leave by {clock(said.leave, TZ)}.</h2><div className="side"><p>It put the chance of the power still being out when the battery ended at {pct(said.dark)}. The model had never seen this storm; its training data stops in 2022.</p><div className="row"><button className="btn" onClick={practise}>Go through it yourself</button></div></div></>}</div>
    <div className="scrub"><span className="when">{new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', timeZone: TZ })}</span><input type="range" min={0} max={1000} value={Math.round(p * 1000)} aria-label="Move through the storm" aria-valuetext={`${day(t, TZ)} ${clock(t, TZ)}, ${pct(outNow)} of Harris County without power`} onChange={e => jump(+e.target.value / 1000)} /><fieldset><legend>Battery</legend>{SIZES.map(q => <label key={q}><input type="radio" name="wh" checked={wh === q} onChange={() => setWh(q)} />{nf.format(q)} Wh</label>)}</fieldset></div>
    {g.error && <p className="notice bad">The storm data did not load. The rest of the app still works.</p>}
  </div></div>;
}
