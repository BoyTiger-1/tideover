import { useMemo, useRef, useState } from 'react';
import { fetchAlerts, fetchForecast, loadBefore, useAsync, type Alerts } from '../data';
import { afterWarning, alertKind, GUST_MPH, hazardStart, ics, steps, worstKind, type Alert, type Hour } from '../engine/ready';
import { WARN_LABEL, type County } from '../engine/features';
import { runway } from '../engine/kit';
import { effective } from '../engine/supply';
import { active, set, updateHousehold, useStore, type Household } from '../store';
import { Modes } from '../App';
import { useLook } from '../scene/Scene';
import { Art } from '../ui/art';
import { Blank, CountyPicker, Loading, useCounty } from '../ui/bits';
import { Icon } from '../ui/icons';
import { Big, bigLen, BigWord, Homes } from '../ui/pictures';
import { useWidth } from '../ui/TideChart';
import { download } from '../ui/download';
import { clock, day, dur, localHour, placeName } from '../ui/format';
import { useBoxes } from './Today';
import { go } from '../router';

export function Storm() {
  const s = useStore(), raw = active(s), { county, loading } = useCounty(raw?.fips), [here, setHere] = useState<County | null>(null), c = county ?? here;
  if (loading) return <Blank title="Looking at the sky"><Loading what="county data" /></Blank>;
  if (!c) return <Blank title="Where are you?" body="We read the National Weather Service forecast for your county and count back from the first hour that could take the power out."><div style={{ width: 'min(420px,100%)', textAlign: 'left' }}><CountyPicker value={null} onPick={q => { setHere(q); if (raw) updateHousehold(raw.id, { fips: q.fips }); }} /></div></Blank>;
  return <Ahead key={c.fips} c={c} h={raw && effective(raw, s)} />;
}
const at = (t: number) => `${day(t).slice(0, 3)} ${clock(t).replace(':00', '')}`;
const inAlert = (a: Alert[], t: number) => a.some(q => q.onset <= t && (q.ends ?? q.onset + 24 * 36e5) > t);

function Ahead({ c, h }: { c: County; h: Household | null }) {
  const st = useStore().storm, demo = !!st?.demo, done = st?.done ?? [], B = useBoxes(), [now] = useState(() => Date.now()), [scrub, setScrub] = useState<number | null>(null);
  const put = (p: Partial<NonNullable<typeof st>>) => set(q => ({ ...q, storm: { ...(q.storm ?? { since: Date.now(), done: [] }), ...p } }));
  const al = useAsync<Alerts>(() => fetchAlerts(c), [c.fips]), fc = useAsync(() => fetchForecast(c.lat, c.lon), [c.fips]), bf = useAsync(loadBefore, []), example: Alert[] = useMemo(() => [{ event: 'Hurricane Warning', onset: Math.ceil((now + 26 * 36e5) / 36e5) * 36e5, ends: null }], [now]);
  const alerts = demo ? example : (al.data?.list ?? []).filter(a => alertKind(a.event)), hours = demo ? [] : fc.data ?? [], w = worstKind(alerts), hz = hazardStart(alerts, hours, now), kind = w?.kind ?? (hz?.why.includes('ice') ? 'ice' : hz ? 'high_wind' : null), rec = kind && bf.data?.[kind], mine = rec ? rec.states[Math.floor(c.fips / 1000)] ?? rec.us : null;
  const crit = !!h?.devices.some(d => d.on && d.critical), R = crit ? runway(h!.devices, h!.sources, localHour(hz?.t ?? now)) : null, a = mine ? afterWarning(mine, R ?? 8) : null, odds = a && a.lost > 0 ? a.dark / a.lost : null;
  const leave = !!hz && R !== null && R < 168 && (kind === 'tropical' || kind === 'ice' ? R < 48 : odds !== null && odds > h!.tolerance && (mine?.p5 ?? 0) > .1);
  const plan = hz ? steps(hz.t, now, { battery: h?.sources.some(s => s.kind === 'battery') ?? true, generator: h?.sources.some(s => s.kind === 'generator') ?? false, tanks: h?.devices.some(d => d.tankH > 0) ?? false, leave, dest: h?.destination ?? '', travelMin: h?.travelMin ?? 60 }) : [];
  const wait = (al.loading || (fc.loading && !hz)) && !demo, blind = !!al.error && !!fc.error && !demo, partial = !demo && !blind && !hz && !al.loading && !fc.loading && (!!al.error || !!fc.error || !hours.some(q => q.gust !== null)), clear = !wait && !hz && !blind && !partial;
  const goal = hz ? leave ? hz.t - (h!.travelMin / 60 + 3) * 36e5 : Math.max(now, hz.t - 3 * 36e5) : 0, left = Math.max(0, (goal - now) / 36e5), next = plan.find(q => !done.includes(q.what)), t = now + (scrub ?? 0) * 36e5, gust = hours.find(q => q.t <= t && q.t > t - 36e5)?.gust ?? null, warned = inAlert(alerts, t), near = hz ? Math.max(0, 1 - (hz.t - t) / (30 * 36e5)) : 0;
  const mood = warned ? .95 : gust !== null && gust >= GUST_MPH ? .9 : Math.min(.85, Math.max(clear ? .12 : .5, near * .8, ((gust ?? 0) - 12) / 38));
  useLook(() => ({ lift: B.lift, hour: localHour(t), storm: mood, wind: Math.min(1, mood * 1.05) }), [B.lift, Math.round(t / 6e5), mood]);
  const tick = (k: string) => put({ done: done.includes(k) ? done.filter(q => q !== k) : [...done, k] }), over = () => { set(q => ({ ...q, storm: null })); go(''); };
  return <><div className="hero"><Modes />
      <div className="say" ref={B.say}><h1>{wait ? 'Reading the forecast' : hz ? left < .2 ? leave ? 'Leave now, before the storm' : 'Charge everything now' : leave ? 'Be out of the door in' : 'Have everything charged in' : blind ? 'We can’t see the forecast' : partial ? 'We can only see part of the forecast' : 'Nothing on the way for three days'}{hz && left >= .2 && <span className="vh"> {dur(left)}</span>}</h1>
        {!hz && <p>{wait ? 'Asking the Weather Service about warnings, wind and ice. Until it answers, treat the outlook as unknown.' : blind ? 'The Weather Service did not answer. That is not an all-clear. Look at weather.gov or a local station, and keep everything charged meanwhile.' : partial ? <>{al.error ? 'The Weather Service’s warnings did not load, so one could be in force.' : 'The hourly wind and ice forecast did not load. No warnings are in force, but that does not mean calm weather.'} Treat this as unknown: check weather.gov and keep everything charged.</> : `${placeName(c)}. No damaging gusts, ice or warnings in the Weather Service forecast.`}</p>}</div>
      {hz && left >= .2 && <BigWord len={bigLen(left)} top={B.top} lift={B.lift}><Big h={left} /></BigWord>}
      <div className="dock gap" ref={B.dock}><Wind lead={hz ? <>{demo && 'Example. '}In {placeName(c)}, {hz.why} {hz.t - now < 18e5 ? 'now' : at(hz.t)}.</> : null} hours={hours} alerts={alerts} start={hz?.t ?? null} now={now} plan={plan} loading={fc.loading && !demo} missing={!demo && !!fc.error} scrub={scrub} onScrub={setScrub} gust={gust} />
        {next ? <div className="nextcard"><Art k={/charge/i.test(next.what) ? 'battery' : /supplier|Ring/.test(next.what) ? 'phone' : /generator/.test(next.what) ? 'generator' : /Leave/.test(next.what) ? 'light' : 'chair'} /><div><h2>{next.what}</h2><p>{next.t <= now + 6e5 ? 'Do this now.' : `By ${at(next.t)}.`} {next.why}</p></div><button className="btn green" onClick={() => tick(next.what)}><Icon n="check" />Done</button></div>
          : hz ? <div className="nextcard"><Art k="light" /><div><h2>All of it is done.</h2><p>Keep phones on charge. If the lights go, press “Power out”.</p></div><a className="btn ghost" href="#/supply">Check the charge</a></div>
          : <div className="row c"><a className="btn" href="#/supply">Check the charge</a>{!wait && <button className="btn ghost" onClick={() => { put({ demo: true }); setScrub(null); }}>Show me a hurricane warning</button>}</div>}</div></div>
    <div className="sheet stack">{demo && <p className="notice row">This is an example, not a real warning.<button className="btn small" onClick={() => { put({ demo: false, done: [] }); setScrub(null); }}>Back to today’s forecast</button></p>}
      <div className="cols"><section className="gap">{plan.length ? <><h2>Count back from the storm</h2><ol className="ladder">{plan.map(q => <li key={q.what} className={done.includes(q.what) ? 'past' : ''}><input type="checkbox" checked={done.includes(q.what)} aria-label={q.what} onChange={() => tick(q.what)} /><time>{q.t <= now + 6e5 ? 'Now' : at(q.t)}</time><b>{q.what}</b>{q.why && <small>{q.why}</small>}</li>)}<li><time>{at(hz!.t)}</time><b>The power could go from here</b></li></ol>
          <div className="row"><button className="btn" onClick={() => download('tideover-storm-plan.ics', ics(plan, now), 'text/calendar')}><Icon n="calendar" />Put these in my calendar</button></div></>
        : <><h2>{clear ? 'While it’s quiet' : 'In the meantime'}</h2><ul className="todo">{[['supply', 'Charge everything, and run the equipment from the battery for an hour', 'Batteries lose capacity with age.'], ['papers', 'Ask the electric company about its medical-needs list', 'The letter is written. Fill in the gaps.'], ['places', 'Decide where you would go', 'Some places nearby keep their lights when you don’t.']].map(([p, l, y]) => <li key={p}><a href={'#/' + p}><i><Icon n="check" s={20} /></i><span><b>{l}</b><small>{y}</small></span></a></li>)}</ul></>}</section>
        <section className="gap">{rec && mine && a ? <><h2>What came after warnings like this</h2><Homes lost={a.lost * 100} late={a.dark * 100} label={`Of 100 homes under a ${WARN_LABEL[kind!].toLowerCase()}, ${Math.round(a.lost * 100)} lost power and ${Math.round(a.dark * 100)} were still dark after ${dur(R ?? 8)}`} />
            <p>Of 100 homes under this kind of warning, about <b>{Math.max(1, Math.round(a.lost * 100))}</b> lost power at the worst hour. {R !== null && R >= 168 ? 'Your kit runs for over a week.' : <><b>{a.dark < .005 ? 'Fewer than 1' : Math.round(a.dark * 100)}</b> {R === null ? 'were still dark 8 hours later.' : `would still have been dark when your ${dur(R)} ran out.`}</>} That is an average over whole counties, and the places a storm hits squarely do far worse.</p>
            <p className="quiet">{rec.states[Math.floor(c.fips / 1000)] ? `From ${rec.states[Math.floor(c.fips / 1000)].n} weather systems in your state, blended with the rest of the country` : `From ${rec.us.systems} weather systems nationwide`}, 2018 to 2023. {rec.check && `Nationally the record said ${(rec.us.lost * 100).toFixed(1)} in 100 would lose power, and in 2024 and 2025 it was ${(rec.check.lost * 100).toFixed(1)}.${rec.check.lost > rec.us.lost * 1.3 ? ' Recent storms have been worse than this record, so plan for more than it says.' : ''}`}</p></>
          : <><h2>Your backup today</h2><p>{R === null ? <>Nothing essential is listed. <a href="#/kit">Add what can’t stop</a> and this page can judge whether to stay or go.</> : R >= 168 ? 'It runs for over a week.' : <>It runs for <b>{dur(R)}</b> without the grid. <a href="#/past">See how it would have done</a> in your county’s worst outages.</>}</p></>}</section></div>
      {st && <div className="row"><button className="btn ghost" onClick={over}><Icon n="sun" />The storm has passed</button></div>}</div></>;
}

/** Three days of gusts. Drag along it and the street behind turns to that hour. */
function Wind({ lead, hours, alerts, start, now, plan, loading, missing, scrub, onScrub, gust }: { lead: React.ReactNode; hours: Hour[]; alerts: Alert[]; start: number | null; now: number; plan: { t: number; what: string }[]; loading: boolean; missing: boolean; scrub: number | null; onScrub: (h: number | null) => void; gust: number | null }) {
  const [ref, w] = useWidth<HTMLDivElement>(), svg = useRef<SVGSVGElement>(null), n = 72, t0 = Math.floor(now / 36e5) * 36e5, H = 104, T = 24, B = 24, cw = w / n, top = Math.max(60, ...hours.map(q => q.gust ?? 0)), x = (t: number) => (t - t0) / 36e5 * cw, peak = hours.reduce<Hour | null>((a, q) => (q.gust ?? 0) > (a?.gust ?? 0) ? q : a, null), cur = scrub ?? 0;
  const move = (e: React.PointerEvent) => { if (e.type === 'pointermove' && e.pointerType !== 'mouse' && !e.buttons) return; const b = svg.current!.getBoundingClientRect(); onScrub(Math.min(71, Math.max(0, (e.clientX - b.left) / cw))); };
  const t = now + cur * 36e5, say = scrub === null ? loading ? 'Reading the wind forecast…' : missing ? 'The hourly wind forecast could not be reached.' : peak?.gust ? <>Strongest gusts <b>{Math.round(peak.gust)} mph</b>, {at(peak.t)}. From {GUST_MPH} mph, lines can come down.</> : 'Slide along to see what’s ahead.' : <><b>{at(t)}</b>{gust !== null ? `: gusts to ${Math.round(gust)} mph` : ''}{inAlert(alerts, t) ? ', under the warning' : ''}</>;
  return <figure className="wind" ref={ref}><figcaption style={{ minHeight: '1.5em' }}>{scrub === null && lead} {say}</figcaption>{w > 0 && <svg ref={svg} width={w} height={H} role="slider" tabIndex={0} aria-label="The next three days, hour by hour" aria-valuemin={0} aria-valuemax={71} aria-valuenow={Math.round(cur)} aria-valuetext={`${at(t)}${gust !== null ? `, gusts to ${Math.round(gust)} miles an hour` : ''}`} onPointerDown={move} onPointerMove={move} onPointerLeave={() => onScrub(null)} onKeyDown={e => { if (e.key === 'ArrowRight') onScrub(Math.min(71, cur + 1)); else if (e.key === 'ArrowLeft') onScrub(Math.max(0, cur - 1)); else if (e.key === 'Escape') onScrub(null); else return; e.preventDefault(); }}>
    {alerts.map((a, i) => { const p = Math.max(0, x(a.onset)), q = Math.min(w, x(a.ends ?? a.onset + 48 * 36e5)); return q > p && <rect key={i} x={p} y={T} width={q - p} height={H - T - B} rx={12} fill="#E5533D" opacity={.32} />; })}
    <line x1={0} x2={w} y1={H - B} y2={H - B} className="grid" />
    {hours.slice(0, n).map((q, i) => { const g = q.gust ?? 0, k = Math.max(4, g / top * (H - T - B - 4)), lean = Math.min(cw * 1.6, g / 60 * cw * 2.4); return <line key={i} className="gust" x1={(i + .5) * cw} x2={(i + .5) * cw + lean} y1={H - B - 3} y2={H - B - 3 - k} stroke={g >= GUST_MPH ? '#E5533D' : 'var(--sun)'} strokeWidth={Math.max(3, cw * .5)} opacity={Math.abs(i - cur) < .6 ? 1 : .72} />; })}
    {Array.from({ length: 3 }, (_, i) => { const d = new Date(now); d.setHours(24 * (i + 1), 0, 0, 0); const px = x(+d); return px < w - 40 && <text key={i} x={px} y={H - 5} className="ax">{day(+d)}</text>; })}{x(new Date(now).setHours(24, 0, 0, 0)) > 46 && <text x={0} y={H - 5} className="ax">now</text>}
    {start !== null && <g><line x1={x(start)} x2={x(start)} y1={T - 4} y2={H - B} className="lampend" /><text x={x(start) + (x(start) > w * .6 ? -8 : 8)} y={15} textAnchor={x(start) > w * .6 ? 'end' : 'start'} className="mark">{w < 500 ? 'power could go' : 'the power could go from here'}</text></g>}
    {plan.filter(s => s.t > now + 6e5).map((s, i) => <circle key={i} cx={x(s.t)} cy={H - B} r={6} fill="var(--sun)" stroke="var(--sheet)" strokeWidth={3}><title>{`${at(s.t)}: ${s.what}`}</title></circle>)}
    {scrub !== null && <line x1={x(t)} x2={x(t)} y1={T - 4} y2={H - B + 4} className="cross" />}</svg>}</figure>;
}
