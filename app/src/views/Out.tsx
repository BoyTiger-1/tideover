import { useEffect, useMemo, useRef, useState } from 'react';
import { loadAround, loadReplays, loadWeights, useAsync } from '../data';
import { aroundAt } from './Practice';
import { over, phone, useNight } from '../ui/Night';
import { world } from '../ui/sky';
import { active, set, uid, updateHousehold, updateOutage, useStore, type Household, type Outage } from '../store';
import { assess, axisHours, survivalAt, type View } from '../situation';
import { WARN, WARN_LABEL, eventThreshold, type County, type Warn } from '../engine/features';
import { mostOut } from '../engine/triage';
import { runway, savings } from '../engine/kit';
import { MARGIN } from '../engine/decide';
import { refreshWarnings } from '../live';
import { Blank, Failed, Loading, Num, useCounty } from '../ui/bits';
import { Hundred } from '../ui/Hundred';
import { TideChart, TideKey } from '../ui/TideChart';
import { clock, dur, localHour, nf, pct, placeName, when } from '../ui/format';
import { go } from '../router';

export function Out() {
  const s = useStore(), o = s.outage, h = s.households.find(q => q.id === o?.householdId) ?? active(s);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(t); }, []);
  useEffect(() => { setNow(Date.now()); }, [o]);
  const { county, error } = useCounty(o?.practice ? undefined : h?.fips), w = useAsync(loadWeights, []);
  const reps = useAsync(() => o?.practice ? loadReplays() : Promise.resolve(null), [!!o?.practice]);
  const rep = reps.data?.find(r => r.id === o?.practice?.id), pc = useCounty(rep?.fips);
  const c = o?.practice ? pc.county : county;
  if (!o || !h) return <Blank title="The power is on" body="When it goes out, flip the switch at the top of the screen. The forecast starts from that moment."><a className="btn" href="#/practice">Practice with a real storm first</a></Blank>;
  const bad = w.error ?? error ?? reps.error; if (bad) return <NoForecast h={h} startedAt={o.startedAt} error={bad} />;
  if (!w.data || !c || (o.practice && !rep)) return <Blank title="The power is out"><Loading what="the forecast" /></Blank>;
  return <Live key={o.id} h={h} o={o} c={c} v={assess(h, o, c, w.data, now, rep)} hours={rep?.x.length ?? 0} title={rep?.title} />;
}

/** The model could not load. The battery sum still works, so assume the power stays out and say when to go. */
function NoForecast({ h, startedAt, error }: { h: Household; startedAt: number; error: string }) {
  const R = runway(h.devices, h.sources, localHour(startedAt)), t = startedAt + Math.max(0, R * MARGIN - h.travelMin / 60 - h.reserveH) * 36e5;
  return <Blank title={R >= 168 ? 'The power is out' : t <= Date.now() + 18e5 ? 'Leave now' : `Be ready to leave by ${when(t, Date.now())}`} body={`We could not load the forecast, so this assumes the power stays out. ${R < 168 ? `Your equipment is worked out to stop ${dur(R)} after the power failed, and we have taken 10% off that.` : 'Nothing in the kit is marked as essential.'}`}><Failed what="the forecast model" error={error} /><a className="btn" href="#/card">Who to call</a></Blank>;
}
function verdict(v: View, h: Household) {
  const d = v.decision, t = when(v.now + d.leaveIn * 3600e3, v.now, v.tz), place = h.destination || 'somewhere with power';
  if (d.runway >= 168) return { head: 'Nothing here runs out within a week.', body: 'If something in the house can’t go without power, add it to the kit so this page can watch it.' };
  if (d.level === 'go') return { head: d.runway <= 0 ? 'Your backup should be empty. Leave now.' : 'Leave now.', body: `${d.runway > 0 ? `The equipment has about ${dur(d.runway)} left. ` : ''}The trip and the hours you want in reserve use up what remains. Go to ${place}, or call 911 if you can’t travel.${d.runway > 0 && d.darkAtEnd < .5 ? ` The power may come back first, but there is a ${pct(d.darkAtEnd)} chance it won’t, and by then it would be too late to set off.` : ''}` };
  if (d.cautious) return { head: `Be ready to leave by ${t}.`, body: `The forecast alone would say wait: ${pct(d.darkAtEnd)} chance it is still out when your equipment stops. We are not relying on that, for the reasons below. Plan on leaving if the power isn’t back by then.` };
  if (d.level === 'ready') return { head: `Be ready to leave by ${t}.`, body: `There is a ${pct(d.backBefore)} chance the power is back before then. If it isn’t, don’t wait longer: from that point there would be a ${pct(d.darkIfWait)} chance the outage outlasts your equipment.` };
  return { head: 'You can wait for now.', body: `Your equipment will probably outlast this one: ${pct(d.darkAtEnd)} chance it is still out when the backup ends. If you are still dark at ${t}, go anyway.` };
}

function Live({ h, o, c, v, hours, title }: { h: Household; o: Outage; c: County; v: View; hours: number; title?: string }) {
  const [scrub, setScrub] = useState<number | null>(null), [table, setTable] = useState(false), [reveal, setReveal] = useState(false), [play, setPlay] = useState(false);
  const d = v.decision, max = axisHours(v), share = (q: number) => survivalAt(v.forecast.mean, q), rest = d.runway < 168 && d.runway > 0 ? d.runway : v.median ?? 24, at = scrub ?? rest, vd = verdict(v, h);
  // the first forecast is kept so the log can be honest about how it did
  const saved = useRef(false);
  useEffect(() => { if (!saved.current && !o.first) { saved.current = true; updateOutage({ first: { at: v.now, median: v.median, curve: v.forecast.mean } }); } }, [o.first, v]);
  useEffect(() => { if (!play || !o.practice) return; const t = setInterval(() => set(s => {
    const p = s.outage?.practice; if (!p || p.hour >= hours - 1) { setPlay(false); return s; } return { ...s, outage: { ...s.outage!, practice: { ...p, hour: p.hour + 1 } } }; }), 420); return () => clearInterval(t); }, [play, hours, o.practice?.id]);
  const save = useMemo(() => savings(h.devices, h.sources, localHour(v.startedAt, v.tz)), [h, v.startedAt, v.tz]);
  const end = (how: 'power' | 'left') => {
    set(s => ({ ...s, outage: null, log: [{ id: uid(), householdId: h.id, householdName: h.name, fips: c.fips, startedAt: v.startedAt, endedAt: v.now, forecast: o.first ?? null, peak: Math.max(0, ...o.readings.map(r => r.out), v.out ?? 0) || null, ended: how, practice: title, note: '' }, ...s.log] }));
    go(o.practice ? 'practice' : 'log');
  };
  const shown = reveal && v.actual ? v.actual(at) : share(at);
  const homeState = d.runway > at ? 'battery' : 'dark';
  const ar = useAsync(() => o.practice ? loadAround().catch(() => []) : Promise.resolve([]), []);
  // The county behind the text shows the outage at the hour you are pointing at: real counts now, the forecast later.
  const nowOut = Math.min(1, (v.out ?? 0) / c.customers), sceneShare = (nowOut || .35) * (scrub === null ? 1 : shown);
  useNight(() => {
    const [x, y] = world(c.lon, c.lat), k = o.practice ? o.practice.hour + (reveal && scrub !== null ? Math.round(scrub) : 0) : 0, dark = o.practice ? aroundAt(ar.data?.find(q => q.id === o.practice!.id), k) : new Map<number, number>(); dark.set(c.fips, sceneShare);
    const left = d.runway - (scrub ?? 0); return { ...over(c, 120, .66), off: phone() ? [0, .5] : [.42, .28], dark, amber: true, fast: scrub !== null || play, marks: [{ x, y, kind: left > 0 ? 'home' : 'dead', label: d.runway >= 168 ? 'You' : left > 0 ? `${dur(left)} left` : 'battery empty' }] };
  }, [c, sceneShare, d.runway, scrub, ar.data, o.practice?.hour, reveal, play]);
  return <div className="page out">
    {o.practice && <div className="practicebar"><p><b>Practice:</b> {title}. Real data the model never trained on.</p>
      <label className="scrubber"><span>{clock(v.now, v.tz)}, {new Date(v.now).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: v.tz })}</span><input type="range" min={0} max={hours - 1} value={o.practice.hour} aria-label="Hours into the storm" onChange={e => updateOutage({ practice: { ...o.practice!, hour: +e.target.value } })} /></label>
      <button className="btn small" onClick={() => setPlay(!play)}>{play ? 'Pause' : 'Let time run'}</button>
      <label className="check"><input type="checkbox" checked={reveal} onChange={e => setReveal(e.target.checked)} />Show what really happened</label></div>}
    <section className={'verdict ' + d.level} aria-live={play ? 'off' : 'polite'}>
      <h1 className="xl">{vd.head}</h1><p>{vd.body}</p>
      <dl className="facts"><div><dt>Dark for</dt><dd>{dur(v.elapsed)}</dd></div><div><dt>Equipment left</dt><dd>{dur(d.runway)}</dd></div><div><dt>Half of homes back within</dt><dd>{v.median === null ? 'over 7 days' : dur(v.median)}</dd></div></dl>
      {!o.practice && <div className="row"><a className="btn ghost" href="#/card">Send this to someone</a>{!h.destination && <a className="btn ghost" href="#/places">Find somewhere to go</a>}</div>}
    </section>
    <section className="scene">
      <p className="scenecap">{scrub === null && d.runway < 168 && d.runway > 0 ? <><b>When your equipment stops, {when(v.now + rest * 3600e3, v.now, v.tz)}:</b> of 100 homes dark with you now, {Math.round(shown * 100)} are {reveal ? 'really' : 'likely'} still dark. Move along the chart to try another hour.</> : <><b>{when(v.now + at * 3600e3, v.now, v.tz)}:</b> {100 - Math.round(shown * 100)} of 100 homes dark with you now have power back. {homeState === 'battery' ? 'You are still running.' : 'Your equipment has stopped.'}</>}</p>
      <Hundred dark={shown} label={`Of 100 homes dark now, ${Math.round(shown * 100)} still dark in ${dur(at)}`} />
      <TideChart name="Chance the power is still out, by hour" share={share} band={v.local ? undefined : { low: q => survivalAt(v.forecast.low, q), high: q => survivalAt(v.forecast.high, q) }} actual={reveal ? v.actual : undefined}
        now={v.now} tz={v.tz} maxH={max} runway={d.runway} leaveIn={d.level === 'go' || d.runway >= 168 ? undefined : d.leaveIn} scrub={scrub} onScrub={setScrub} />
      <div className="under"><TideKey band={!v.local} actual={reveal} lamp /><button className="link" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Hide' : 'Show'} the numbers</button></div>
      {table && <div className="scroll"><table><thead><tr><th>Time</th><th>From now</th><th>Still out</th>{!v.local && <th>Kindest to worst tenth</th>}<th>Your equipment</th></tr></thead><tbody>{[1, 2, 4, 8, 12, 24, 48, 72, 120, 168].filter(q => q <= max).map(q => <tr key={q}><td>{when(v.now + q * 3600e3, v.now, v.tz)}</td><td>{dur(q)}</td><td>{pct(share(q))}</td>{!v.local && <td>{pct(survivalAt(v.forecast.low, q))} to {pct(survivalAt(v.forecast.high, q))}</td>}<td>{d.runway >= q ? 'running' : 'stopped'}</td></tr>)}</tbody></table></div>}
    </section>
    {v.careful.length > 0 && <section className="careful"><h2>Why we are leaning towards leaving early</h2><ul>{v.careful.map(q => <li key={q}>{q}</li>)}</ul></section>}
    <div className="outgrid">
      {o.practice ? <section className="block"><h2>What the model sees at this hour</h2><p><b>{nf.format(v.out ?? 0)}</b> customers out in {placeName(c)}, of {nf.format(c.customers)}.</p>
        <p>{v.warnings?.length ? v.warnings.map(w => WARN_LABEL[w]).join('. ') + '.' : 'No storm warnings in force.'}</p></section> : <Inputs o={o} c={c} h={h} />}
      <section className="block"><h2>What moved the forecast</h2>
        {v.local ? <p className="quiet">Nothing here: the storm model is not in use.</p> : v.reasons.length ? <><p className="quiet">Change in the chance of still being dark in {dur(v.reasonH)}, compared with not knowing it.</p>
          <ul className="reasons">{v.reasons.map(r => <li key={r.group}><span>{r.label}</span><span className="bar"><i className={r.delta > 0 ? 'worse' : 'better'} style={{ width: Math.min(50, Math.abs(r.delta) * 100) + '%' }} /></span><b>{Math.abs(r.delta) < .005 ? 'no change' : `${r.delta > 0 ? '+' : '−'}${Math.round(Math.abs(r.delta) * 100)} pts`}</b></li>)}</ul></> : <p className="quiet">So far only the place, the season and the time of day. Add the count from your utility’s outage map to sharpen it.</p>}</section>
      <section className="block"><h2>Stretch the battery</h2>
        {h.devices.filter(q => !q.critical).length === 0 && <p className="quiet">Everything in the kit is marked essential.</p>}
        {h.devices.filter(q => !q.critical).map(q => { const g = save.find(z => z.id === q.id); return <label key={q.id} className="toggle"><input type="checkbox" checked={q.on} onChange={e => updateHousehold(h.id, { devices: h.devices.map(z => z.id === q.id ? { ...z, on: e.target.checked } : z) })} /><span>{q.name}</span>{q.on && g ? <b>off adds {dur(g.gain)}</b> : !q.on && <b>off</b>}</label>; })}
        {!o.practice && h.sources.some(q => q.kind === 'battery') && <Gauge o={o} />}
      </section>
      <section className="block"><h2>If you leave</h2><p>{h.destination ? <><b>{h.destination}</b>, {h.travelMin} minutes away.</> : <>No destination saved. <a href="#/places">See who keeps their lights</a>.</>}</p>
        <ul className="calls">{h.contacts.filter(q => q.phone).map(q => <li key={q.id}><a href={'tel:' + q.phone.replace(/[^\d+]/g, '')}>{q.name || q.role}</a><small>{q.role}, {q.phone}</small></li>)}</ul></section>
    </div>
    <div className="endrow"><button className="btn" onClick={() => end('power')}>{o.practice ? 'End practice' : 'The power is back'}</button>{!o.practice && <button className="btn ghost" onClick={() => end('left')}>We left</button>}</div>
  </div>;
}

function Gauge({ o }: { o: Outage }) {
  const [p, setP] = useState(o.gauge?.pct ?? 100), [full, setFull] = useState(o.gauge?.dedicatedFull ?? false);
  return <div className="gauge"><Num label="Power station display reads" unit="%" value={p} max={100} onChange={setP} /><label className="check"><input type="checkbox" checked={full} onChange={e => setFull(e.target.checked)} />Cylinders and built-in batteries not used yet</label>
    <button className="btn small ghost" onClick={() => updateOutage({ gauge: { pct: p, at: Date.now(), dedicatedFull: full } })}>Use this reading</button>{o.gauge && <button className="link" onClick={() => updateOutage({ gauge: undefined })}>Go back to the estimate</button>}</div>;
}

function Inputs({ o, c }: { o: Outage; c: County; h: Household }) {
  const [n, setN] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const local = new Date(o.startedAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const add = () => { const k = parseInt(n.replace(/[^\d]/g, ''), 10); if (!Number.isFinite(k) || k < 0) return; if (k > mostOut(c) * 1.05) { setMsg(`${placeName(c)} only has about ${nf.format(mostOut(c))} customers.`); return; } setMsg(''); updateOutage({ readings: [...o.readings, { t: Date.now(), out: k }], scope: 'wide' }); setN(''); };
  const check = () => { setBusy(true); setMsg(''); refreshWarnings(c).catch(() => setMsg('Could not reach the Weather Service. Tick any warnings you have heard about.')).finally(() => setBusy(false)); };
  const tog = (w: Warn) => { const cur = o.warnings ?? []; updateOutage({ warnings: cur.includes(w) ? cur.filter(q => q !== w) : [...cur, w] }); };
  return <section className="block"><h2>What you know</h2>
    <label className="field"><span>Power went out at</span><span className="inp"><input type="datetime-local" value={local} max={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={e => { const t = new Date(e.target.value).getTime(); if (Number.isFinite(t) && t <= Date.now()) updateOutage({ startedAt: t, first: undefined }); }} /></span></label>
    <fieldset className="seg"><legend>How far does it reach?</legend>{([['home', 'My home or street'], ['wide', 'The whole area'], ['unknown', 'Not sure']] as const).map(([k, l]) => <label key={k}><input type="radio" name="scope" checked={o.scope === k} onChange={() => updateOutage({ scope: k })} />{l}</label>)}</fieldset>
    <form className="count" onSubmit={e => { e.preventDefault(); add(); }}><label className="field"><span>Customers out in {c.name}</span><span className="inp"><input inputMode="numeric" value={n} onChange={e => setN(e.target.value)} placeholder="from the utility’s outage map" /></span></label><button className="btn small">Add</button></form>
    {o.readings.length > 0 && <ul className="readings">{o.readings.map((r, i) => <li key={i}>{clock(r.t)}: <b>{nf.format(r.out)}</b><button className="link" onClick={() => updateOutage({ readings: o.readings.filter((_, j) => j !== i) })}>Remove<span className="vh"> reading</span></button></li>)}</ul>}
    <p className="quiet">{o.readings.length === 0 ? `Counts under ${nf.format(Math.round(eventThreshold(c)))} mean a local fault, not a storm.` : o.readings.length === 1 ? 'Check the map again in an hour or more. Two readings show whether crews are gaining on it.' : ''}</p>
    <h3>Weather warnings {o.warningsAt && <small>checked {clock(o.warningsAt)}</small>}</h3>
    <div className="chips">{WARN.map(w => <label key={w}><input type="checkbox" checked={!!o.warnings?.includes(w)} onChange={() => tog(w)} />{WARN_LABEL[w]}</label>)}</div>
    <button className="btn small ghost" onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check the Weather Service'}</button>
    {msg && <p className="notice" role="alert">{msg}</p>}
  </section>;
}
