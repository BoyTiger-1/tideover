import { fetchAlerts, loadHistory, useAsync } from '../data';
import { darkAfter, PASS } from '../engine/decide';
import { runway } from '../engine/kit';
import { active, addHousehold, sampleHousehold, useStore } from '../store';
import { beginOutage } from '../live';
import { go } from '../router';
import { useCounty } from '../ui/bits';
import { Hero } from '../ui/Hero';
import { dur, localHour, pct, placeName } from '../ui/format';

export function Home() {
  const s = useStore(), h = active(s), { county } = useCounty(h?.fips);
  const hist = useAsync(() => h?.fips ? loadHistory(h.fips) : Promise.resolve(null), [h?.fips]);
  const al = useAsync(() => county && navigator.onLine ? fetchAlerts(county) : Promise.resolve(null), [county?.fips]);
  const practise = () => { const q = h?.fips ? h : addHousehold(sampleHousehold()); beginOutage(q, { practice: { id: 'beryl', hour: 6 } }); go('out'); };
  if (!h) return <div className="home"><Hero><h1>Will the battery outlast the outage?</h1>
      <p className="lead">For homes that run on oxygen concentrators, ventilators and feeding pumps. Tideover forecasts the outage, checks it against your backup, and says when to leave.</p>
      <div className="row"><button className="btn" onClick={() => go('kit')}>Set up my household</button><button className="btn ghost" onClick={practise}>Live through the storm</button></div></Hero>
    <div className="page wide"><section className="three"><div><h2>Before</h2><p>List what has to stay on and what backs it up. Then run that kit through the ten worst outages your county has had since 2018.</p></div>
      <div><h2>During</h2><p>Flip the switch. A model trained on five years of outages gives the odds, hour by hour, and one time to be out the door. It works with no signal.</p></div>
      <div><h2>For the county desk</h2><p>Paste tonight’s outage counts and see where the most people on powered equipment are likely to still be dark by morning.</p><p><a href="#/triage">Open the triage list</a></p></div></section></div>
  </div>;
  const R = runway(h.devices, h.sources, localHour(Date.now())), crit = h.devices.some(d => d.critical && d.on);
  const passes = hist.data?.filter(e => darkAfter(e, R) <= PASS).length ?? 0, n = hist.data?.length ?? 0;
  return <div className="home"><Hero><h1>{!h.fips ? 'One thing missing: the county.' : !crit ? 'Add what has to stay on.' : <>{h.name || 'This household'} can run {dur(R)} without the grid.</>}</h1>
      {crit && n > 0 && <p className="lead">In {passes} of the {n} worst outages {county?.name} has had since 2018, that would have been enough for nine homes in ten.</p>}
      <div className="row">{!h.fips || !crit ? <button className="btn" onClick={() => go(h.fips ? 'kit' : 'kit/start')}>Finish the kit</button> : <button className="btn" onClick={() => go('past')}>See which ones</button>}<button className="btn ghost" onClick={practise}>Practice with Beryl</button></div></Hero>
    <div className="page wide"><section className="three">
      <div><h2>Weather right now</h2>{!county ? <p>Pick a county to see its warnings.</p> : al.loading ? <p>Checking the Weather Service…</p> : al.error || !al.data ? <p>Could not reach the Weather Service.</p> : al.data.names.length ? <p>{placeName(county)}: {al.data.names.join(', ')}.</p> : <p>No alerts for {placeName(county)}.</p>}</div>
      <div><h2>Emergency card</h2><p>One printed page with the equipment, the people to call and the leave-by rule. Tape it to the fridge.</p><p><a href="#/card">Print the card</a></p></div>
      <div><h2>Earlier outages</h2>{s.log.length ? <p>{s.log.length} in the log. Last one: dark for {dur((s.log[0].endedAt - s.log[0].startedAt) / 3600e3)}{s.log[0].forecast?.curve ? `; the first forecast gave ${s.log[0].forecast.median === null ? 'over 7 days' : dur(s.log[0].forecast.median)} for half of homes` : ''}.</p> : <p>None logged yet.</p>}<p><a href="#/log">Open the log</a></p></div>
    </section>
    {n > 0 && crit && passes < n && <p className="quiet center">Hardest one: {pct(Math.max(...hist.data!.map(e => darkAfter(e, R))))} of homes were still dark when this kit would have run out.</p>}</div>
  </div>;
}
