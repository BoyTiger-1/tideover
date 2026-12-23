import { useEffect, useMemo, useState } from 'react';
import { loadHistory, useAsync } from '../data';
import { darkAfter, PASS, realisedCurve, type PastOutage } from '../engine/decide';
import { runway, withExtra } from '../engine/kit';
import { bitsToWarn, WARN_LABEL } from '../engine/features';
import { effective } from '../engine/supply';
import { active, addHousehold, sampleHousehold, useStore } from '../store';
import { useLook } from '../scene/Scene';
import { Blank, Failed, Loading, useCounty } from '../ui/bits';
import { Icon } from '../ui/icons';
import { BigWord, MiniNight } from '../ui/pictures';
import { useWidth } from '../ui/TideChart';
import { compact, dur, longDate, nf, pct, placeName } from '../ui/format';
import { useBoxes } from './Today';

const peakTime = (e: PastOutage) => Date.parse(e.s + ':00Z') + e.p * 3600e3;
const SIZES = Array.from({ length: 25 }, (_, i) => i * 512);
const STORMY = ['tropical', 'high_wind', 'tstorm', 'tornado', 'winter', 'ice'];

/** Your kit, on the street, through the worst nights your county really had. */
export function Past() {
  const s = useStore(), raw = active(s), h = useMemo(() => raw && effective(raw, s), [raw, s]), { county } = useCounty(h?.fips), [extra, setExtra] = useState(0), [pick, setPick] = useState<string | null>(null), [t, setT] = useState<number | null>(null), [play, setPlay] = useState(false), B = useBoxes(true);
  const hist = useAsync(() => h?.fips ? loadHistory(h.fips) : Promise.resolve([]), [h?.fips]);
  const rows = useMemo(() => {
    if (!h || !hist.data || !county) return [];
    return hist.data.map(e => {
      const start = ((new Date(peakTime(e)).getUTCHours() + county.lon / 15) % 24 + 24) % 24; // local solar hour at the peak
      const at = (wh: number) => { const R = runway(h.devices, withExtra(h.sources, wh), start); return { R, dark: darkAfter(e, R) }; };
      return { e, at, start, curve: realisedCurve(e.v, e.p), t: peakTime(e), stormy: bitsToWarn(e.w).some(q => STORMY.includes(q)) };
    }).sort((a, b) => b.at(0).dark - a.at(0).dark || b.t - a.t);
  }, [h, hist.data, county]);
  const ladder = useMemo(() => SIZES.map(wh => ({ wh, n: rows.filter(r => r.at(wh).dark <= PASS).length })), [rows]);
  const cur = rows.find(r => r.e.s === pick) ?? rows[0], res = cur?.at(extra), hour = t ?? Math.min(119, res?.R ?? 0);
  useEffect(() => { if (!play) return; const i = setInterval(() => setT(q => { const n = (q ?? 0) + 1; if (n >= 120) { setPlay(false); return 119; } return n; }), 110); return () => clearInterval(i); }, [play]);
  const f = Math.floor(hour), still = cur ? hour >= cur.curve.length - 1 ? cur.curve[cur.curve.length - 1] : cur.curve[f] + (cur.curve[f + 1] - cur.curve[f]) * (hour % 1) : 0, alive = !!res && hour < res.R;
  useLook(() => cur && res ? { hour: (cur.start + hour) % 24, lit: 100 * (1 - still), home: alive ? 'battery' : 'dark', level: Math.min(1, (res.R - hour) / Math.max(1, res.R)), storm: cur.stormy ? Math.max(.12, .85 - hour / 14) : .2, wind: cur.stormy ? Math.max(.1, .9 - hour / 12) : .2, lift: B.lift, fast: play } : { lift: 120 }, [cur, res?.R, hour, still, alive, B.lift, play]);
  if (!h?.fips) return <Blank title="Would your battery have made it?" body="Every county’s worst outages since 2018 are on record. Tell us where you are and what you run, and we replay them on your street."><a className="btn" href="#/home">Add my county</a>{!h && <button className="btn ghost" onClick={() => addHousehold(sampleHousehold())}>Try a sample home</button>}</Blank>;
  if (hist.error) return <Blank title="The records didn’t load"><Failed what="the outage records" error={hist.error} /></Blank>;
  if (hist.loading || !county) return <Blank title="Finding your worst nights"><Loading what="outage records" /></Blank>;
  if (!rows.length) return <Blank title={`No records for ${placeName(county)}`} body="Its electric company may not publish an outage map. The live forecast still works, and it will lean towards leaving early."><a className="btn" href="#/places">See where you could go</a></Blank>;
  if (!h.devices.some(d => d.on && d.critical)) return <Blank title="What can’t stop?" body="Mark at least one device “can’t stop”, and this page can test your backup."><a className="btn" href="#/kit">Open devices</a></Blank>;
  const ok = rows.filter(r => r.at(extra).dark <= PASS).length, next = ladder.find(l => l.n > ladder[0].n), idx = Math.round(extra / 512), w = bitsToWarn(cur.e.w);
  return <><div className="hero"><div className="say" ref={B.say}><h1>Your backup gets through {ok} of {rows.length}</h1><p>{longDate(cur.t)}{w.length ? `, ${WARN_LABEL[w[0]].toLowerCase()}` : ''}. {compact.format(cur.e.v[cur.e.p])} customers dark in {placeName(county)}.</p></div>
      <BigWord len={4.6} top={B.top} lift={B.lift}>{Math.round(still * 100)}<small>dark</small></BigWord>
      <div className="dock gap" ref={B.dock}><p style={{ font: '700 clamp(1.125rem,1rem + .6vw,1.5rem)/1.25 var(--d)' }}>{hour < 1 ? 'The worst hour. Everyone who lost power is still dark.' : <>{dur(hour)} later, {Math.round(still * 100)} of 100 homes that went dark still are. {alive ? `Yours is running, with ${dur(res!.R - hour)} left.` : `Your backup stopped after ${dur(res!.R)}.`}</>}</p>
        <div className="row" style={{ flexWrap: 'nowrap' }}><button className="btn small" style={{ flex: 'none' }} onClick={() => { if (t === null || hour >= 118) setT(0); setPlay(!play); }}>{play ? 'Pause' : 'Play the night'}</button><input type="range" min={0} max={119} step={1} value={Math.round(hour)} aria-label="Hours after the worst of it" aria-valuetext={`${dur(hour)} in, ${pct(still)} still dark`} onChange={e => { setPlay(false); setT(+e.target.value); }} /></div></div></div>
    <div className="sheet stack"><section className="gap"><h2>Your county’s worst nights</h2><p>The windows show how many homes were still dark when your backup would have stopped.</p>
        <ol className="strip" aria-label="The worst outages on record" style={{ marginTop: 6 }}>{rows.map(r => { const q = r.at(extra), good = q.dark <= PASS; return <li key={r.e.s}><button className="nightcard" style={{ width: '100%' }} aria-pressed={r === cur} onClick={() => { setPick(r.e.s); setT(null); setPlay(false); scrollTo({ top: 0, behavior: 'smooth' }); }}><span className="pic"><MiniNight hour={(r.start + Math.min(q.R, 119)) % 24} lit={1 - q.dark} storm={r.stormy ? .35 : 0} mine={good} /></span><span><b>{longDate(r.t)}</b><small className={good ? 'good' : 'bad'}>{good ? 'You’d have made it' : `${pct(q.dark)} still dark when it ran out`}</small></span></button></li>; })}</ol></section>
      <section className="cols" style={{ alignItems: 'center' }}><div className="gap"><h2>What a bigger battery would change</h2><p>{next ? `The first step up comes at ${nf.format(next.wh)} Wh, which gets you through ${next.n}. ` : 'No battery up to 12 kWh changes the count. '}{ladder.at(-1)!.n < rows.length && `Even 12 kWh falls short in ${rows.length - ladder.at(-1)!.n}. For those, the plan is to leave.`}</p>
          <label className="field"><span>Extra battery: {extra ? nf.format(extra) + ' Wh' : 'none'}</span><input type="range" min={0} max={24} value={idx} aria-label="Extra battery" onChange={e => { setExtra(+e.target.value * 512); setT(null); }} /></label></div><Ladder data={ladder} total={rows.length} at={idx} pick={i => { setExtra(i * 512); setT(null); }} /></section>
      <section className="row"><a className="btn" href="#/places"><Icon n="pin" />{ok < rows.length ? 'Find who keeps their lights' : 'See where you could go'}</a><a className="btn ghost" href="#/practice">Practice on a named storm</a></section>
      <p className="quiet" style={{ maxWidth: '72ch' }}>Your backup gets through when no more than 1 in 10 of the homes that went dark were still dark when it ran out. The street follows your county’s hourly record. The weather in the sky is drawn from the warnings in force, not from the actual clouds that day.</p></div></>;
}

/** One little window per storm, lit when a battery of that size gets through it. */
function Ladder({ data, total, at, pick }: { data: { wh: number; n: number }[]; total: number; at: number; pick: (i: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(), H = 230, L = 30, B = 28, bw = w ? (w - L) / data.length : 0, rh = (H - B - 8) / total;
  return <div ref={ref} className="laddersvg">{w > 0 && <svg width={w} height={H} role="img" aria-label="Outages survived for each size of extra battery">
    {[1, Math.round(total / 2), total].map(n => <text key={n} x={L - 8} y={H - B - (n - .5) * rh + 5} textAnchor="end" className="ax">{n}</text>)}
    {data.map((d, i) => <g key={i} onClick={() => pick(i)} className="hit"><title>{`${nf.format(d.wh)} Wh extra: ${d.n} of ${total}`}</title>{Array.from({ length: total }, (_, j) => <rect key={j} x={L + i * bw + 1.5} y={H - B - (j + 1) * rh + 1.5} width={Math.max(2, bw - 3)} height={rh - 3} rx={3} className={'win ' + (j < d.n ? i === at ? 'shared crit' : 'shared' : 'dead')} />)}</g>)}
    {data.map((d, i) => d.wh % 4096 === 0 && <text key={i} x={i === data.length - 1 ? w : L + (i + .5) * bw} y={H - 8} textAnchor={i === data.length - 1 ? 'end' : 'middle'} className="ax">{d.wh === 0 ? 'now' : `+${Math.round(d.wh / 1024)} kWh`}</text>)}
  </svg>}</div>;
}
