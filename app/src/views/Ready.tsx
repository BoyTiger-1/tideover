import { useMemo, useState } from 'react';
import { fetchAlerts, fetchForecast, loadBefore, useAsync, type Alerts } from '../data';
import { afterWarning, alertKind, GUST_MPH, hazardStart, ics, steps, worstKind, type Alert, type Hour } from '../engine/ready';
import { WARN_LABEL, type County } from '../engine/features';
import { runway } from '../engine/kit';
import { active, useStore, type Household } from '../store';
import { Blank, CountyPicker, Loading, useCounty } from '../ui/bits';
import { Hundred } from '../ui/Hundred';
import { over, phone, useNight } from '../ui/Night';
import { useWidth } from '../ui/TideChart';
import { clock, day, dur, localHour, placeName } from '../ui/format';
import { download } from './Triage';

export function Ready() {
  const h = active(useStore()), { county, loading } = useCounty(h?.fips), [here, setHere] = useState<County | null>(null), c = county ?? here;
  if (loading) return <Blank title="Before the storm"><Loading what="county data" /></Blank>;
  if (!c) return <Blank title="Is anything coming?" body="We read the National Weather Service forecast for your county and count back from the first hour that could take the power out."><CountyPicker value={null} onPick={setHere} /></Blank>;
  return <Ahead key={c.fips} c={c} h={h} />;
}
const at = (t: number) => `${day(t).slice(0, 3)} ${clock(t).replace(':00', '')}`;

function Ahead({ c, h }: { c: County; h: Household | null }) {
  const [demo, setDemo] = useState(false), al = useAsync<Alerts>(() => fetchAlerts(c), [c.fips]), fc = useAsync(() => fetchForecast(c.lat, c.lon), [c.fips]), bf = useAsync(loadBefore, []);
  const [now] = useState(() => Date.now()), example: Alert[] = useMemo(() => [{ event: 'Hurricane Warning', onset: Math.ceil((now + 26 * 36e5) / 36e5) * 36e5, ends: null }], [now]);
  const alerts = demo ? example : (al.data?.list ?? []).filter(a => alertKind(a.event)), hours = demo ? [] : fc.data ?? [];
  const w = worstKind(alerts), hz = hazardStart(alerts, hours, now), kind = w?.kind ?? (hz?.why.includes('ice') ? 'ice' : hz ? 'high_wind' : null), rec = kind && bf.data?.[kind], st = rec ? rec.states[Math.floor(c.fips / 1000)] ?? rec.us : null;
  const crit = !!h?.devices.some(d => d.on && d.critical), R = crit ? runway(h!.devices, h!.sources, localHour(hz?.t ?? now)) : null, a = st ? afterWarning(st, R ?? 8) : null, odds = a && a.lost > 0 ? a.dark / a.lost : null;
  const leave = !!hz && R !== null && R < 168 && (kind === 'tropical' || kind === 'ice' ? R < 48 : false || (odds !== null && odds > h!.tolerance && (st?.p5 ?? 0) > .1));
  const plan = hz ? steps(hz.t, now, { battery: h?.sources.some(s => s.kind === 'battery') ?? true, generator: h?.sources.some(s => s.kind === 'generator') ?? false, tanks: h?.devices.some(d => d.tankH > 0) ?? false, leave, dest: h?.destination ?? '', travelMin: h?.travelMin ?? 60 }) : [];
  useNight(() => ({ ...over(c, 260, .36, .3), off: phone() ? [0, .5] : [.52, .5], amber: true }), [c]);
  const wait = (al.loading || (fc.loading && !hz)) && !demo;
  const blind = !!al.error && !!fc.error, partial = !demo && !blind && !hz && !al.loading && !fc.loading && (!!al.error || !!fc.error || !hours.some(q => q.gust !== null));
  return <div className="page ready"><header className="readyhead"><h1>{wait ? 'Reading the forecast' : hz ? leave ? `Be gone from here by ${at(hz.t - ((h!.travelMin / 60) + 3) * 36e5)}` : `Have everything charged by ${at(Math.max(now, hz.t - 3 * 36e5))}` : blind ? 'We can’t see the forecast' : partial ? 'We can only see part of the forecast' : 'Nothing on the way for three days'}</h1>
      <p className="lead">{wait ? 'Asking the Weather Service about warnings, wind and ice. Until it answers, treat the outlook as unknown.' : <>{demo ? 'This is an example: a hurricane warning that starts tomorrow. ' : ''}{hz ? `In ${placeName(c)}, ${hz.why} ${hz.t - now < 18e5 ? 'now' : 'at ' + at(hz.t)}.` : blind ? `The Weather Service did not answer. That is not an all-clear. Look at weather.gov or a local station, and keep everything charged meanwhile.` : partial ? `${al.error ? 'The Weather Service’s warnings did not load, so one could be in force.' : 'The hourly wind and ice forecast did not load. No warnings are in force, but that does not mean calm weather.'} Treat this as unknown: check weather.gov and keep everything charged.` : `${placeName(c)}. No damaging gusts, ice or warnings in the Weather Service forecast. A good time to charge and test everything.`} {leave && 'If the power goes in weather like this, your equipment may not last, and the roads get worse with the storm.'}</>}</p></header>
    <Wind hours={hours} alerts={alerts} start={hz?.t ?? null} now={now} plan={plan} loading={fc.loading && !demo} missing={!demo && !!fc.error} />
    <div className="readygrid">
      <section>{plan.length ? <><h2>Count back from the storm</h2><ol className="steps">{plan.map((s, i) => <li key={i}><b>{s.t <= now + 6e5 ? 'Now' : at(s.t)}</b><span>{s.what}{s.why && <small>{s.why}</small>}</span></li>)}</ol>
        <div className="row"><button className="btn" onClick={() => download('tideover-storm-plan.ics', ics(plan, now), 'text/calendar')}>Put these in my calendar</button>{demo && <button className="btn ghost" onClick={() => setDemo(false)}>Back to today’s forecast</button>}</div></>
        : <><h2>{wait || blind || partial ? 'In the meantime' : 'While it’s quiet'}</h2><ul className="tick"><li>Charge everything, then run the equipment from the battery for an hour. Batteries lose capacity with age.</li><li>Ask your electric company to put this address on its medical-needs list.</li><li><a href="#/card">Print the emergency card</a> or send the link to whoever would help.</li></ul><div className="row"><button className="btn ghost" onClick={() => setDemo(true)}>Show me a hurricane warning</button></div></>}</section>
      <section>{rec && st && a ? <><h2>What came after warnings like this</h2><Hundred dark={Math.max(a.lost, 0)} tone={a.dark} label={`Of 100 homes under a ${WARN_LABEL[kind!].toLowerCase()}, ${Math.round(a.lost * 100)} lost power and ${Math.round(a.dark * 100)} were still dark after ${dur(R ?? 8)}`} />
        <p>Of 100 homes under this kind of warning, about <b>{Math.max(1, Math.round(a.lost * 100))}</b> lost power at the worst hour. {R !== null && R >= 168 ? 'Your kit runs for over a week.' : <><b>{a.dark < .005 ? 'Fewer than 1' : Math.round(a.dark * 100)}</b> {R === null ? 'were still dark 8 hours later.' : `would still have been dark when your ${dur(R)} ran out.`}</>} That is an average over whole counties, and the places a storm hits squarely do far worse.</p>
        <p className="quiet">{rec.states[Math.floor(c.fips / 1000)] ? `From ${rec.states[Math.floor(c.fips / 1000)].n} weather systems in your state, blended with the rest of the country` : `From ${rec.us.systems} weather systems nationwide`}, 2018 to 2023. {rec.check && `Nationally the record said ${(rec.us.lost * 100).toFixed(1)} in 100 would lose power, and in 2024 and 2025 it was ${(rec.check.lost * 100).toFixed(1)}.${rec.check.lost > rec.us.lost * 1.3 ? ' Recent storms have been worse than this record, so plan for more than it says.' : ''}`}</p></>
        : <><h2>Your kit today</h2><p>{R === null ? <>Nothing essential is listed. <a href="#/kit">Set up the kit</a> and this page can judge whether to stay or go.</> : R >= 168 ? 'It runs for over a week.' : <>It runs for <b>{dur(R)}</b> without the grid. <a href="#/past">See how it would have done</a> in your county’s worst outages.</>}</p></>}</section></div></div>;
}

/** Three days of gusts as rows of windows. They go out where the wind is strong enough to bring lines down. */
function Wind({ hours, alerts, start, now, plan, loading, missing }: { hours: Hour[]; alerts: Alert[]; start: number | null; now: number; plan: { t: number; what: string }[]; loading: boolean; missing: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>(), n = 72, t0 = Math.floor(now / 36e5) * 36e5, H = 250, T = 34, B = 34, rows = 14, cw = w / n, rh = (H - T - B) / rows, top = Math.max(70, ...hours.map(q => q.gust ?? 0)), x = (t: number) => (t - t0) / 36e5 * cw;
  const peak = hours.reduce<Hour | null>((a, q) => (q.gust ?? 0) > (a?.gust ?? 0) ? q : a, null);
  return <figure className="wind" ref={ref}>{w > 0 && <svg width={w} height={H} role="img" aria-label={peak ? `Strongest gusts ${Math.round(peak.gust!)} miles an hour, ${at(peak.t)}` : 'Three-day timeline'}>
    {Array.from({ length: n }, (_, i) => { const g = hours[i]?.gust ?? null, k = g === null ? 0 : Math.max(1, Math.round(g / top * rows)), inA = alerts.some(a => a.onset < t0 + (i + 1) * 36e5 && (a.ends ?? a.onset + 24 * 36e5) > t0 + i * 36e5); return <g key={i}>{inA && <rect x={i * cw} y={T} width={cw + .5} height={H - T - B} className="alertband" />}{Array.from({ length: rows }, (_, j) => <rect key={j} x={i * cw + 1.2} y={H - B - (j + 1) * rh + 1.2} width={Math.max(1.5, cw - 2.4)} height={rh - 2.4} rx={1.2} className={'win ' + (j < k ? (g! >= GUST_MPH ? 'gale' : 'shared') : 'dead')} />)}</g>; })}
    {Array.from({ length: 3 }, (_, i) => { const d = new Date(now); d.setHours(24 * (i + 1), 0, 0, 0); return <g key={i}><line x1={x(+d)} x2={x(+d)} y1={T} y2={H - B + 8} className="grid" /><text x={x(+d) + 6} y={H - 12} className="ax">{day(+d)}</text></g>; })}{new Date(now).setHours(24, 0, 0, 0) > t0 + 44 / cw * 36e5 && <text x={0} y={H - 12} className="ax">now</text>}
    {start !== null && <g><line x1={x(start)} x2={x(start)} y1={T - 8} y2={H - B} className="lampend" /><text x={x(start) + (x(start) > w * .7 ? -8 : 8)} y={20} textAnchor={x(start) > w * .7 ? 'end' : 'start'} className="mark">the power could go from here</text></g>}
    {plan.filter(s => s.t > now + 6e5).map((s, i) => <circle key={i} cx={x(s.t)} cy={H - B + 4} r={4} className="stepdot"><title>{`${at(s.t)}: ${s.what}`}</title></circle>)}
  </svg>}<figcaption>{loading ? 'Reading the wind forecast…' : missing ? 'The hourly wind forecast could not be reached.' : peak ? <>Each column is an hour, taller for stronger gusts. The strongest are <b>{Math.round(peak.gust!)} mph</b>, {at(peak.t)}. Gusts of {GUST_MPH} mph and up can bring lines down.</> : 'The shaded hours are under the warning. There is no hourly wind for an example.'}</figcaption></figure>;
}
