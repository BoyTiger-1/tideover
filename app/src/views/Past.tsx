import { useEffect, useMemo, useState } from 'react';
import { loadHistory, loadNear, useAsync } from '../data';
import { darkAfter, PASS, realisedCurve, type PastOutage } from '../engine/decide';
import { runway, withExtra } from '../engine/kit';
import { bitsToWarn, WARN_LABEL } from '../engine/features';
import { active, addHousehold, sampleHousehold, useStore } from '../store';
import { Blank, Failed, Loading, useCounty } from '../ui/bits';
import { over, Stage, useNight } from '../ui/Night';
import { world } from '../ui/sky';
import { MiniTide, useWidth } from '../ui/TideChart';
import { compact, dur, longDate, nf, pct, placeName } from '../ui/format';

const peakTime = (e: PastOutage) => Date.parse(e.s + ':00Z') + e.p * 3600e3;
const SIZES = Array.from({ length: 25 }, (_, i) => i * 512);

export function Past() {
  const s = useStore(), h = active(s), { county } = useCounty(h?.fips), [extra, setExtra] = useState(0), [pick, setPick] = useState<string | null>(null), [t, setT] = useState<number | null>(null), [play, setPlay] = useState(false);
  const hist = useAsync(() => h?.fips ? loadHistory(h.fips) : Promise.resolve([]), [h?.fips]), near = useAsync(() => h?.fips ? loadNear(h.fips).catch(() => null) : Promise.resolve(null), [h?.fips]);
  const rows = useMemo(() => {
    if (!h || !hist.data || !county) return [];
    return hist.data.map(e => {
      const start = ((new Date(peakTime(e)).getUTCHours() + county.lon / 15) % 24 + 24) % 24; // local solar hour at the peak
      const at = (wh: number) => { const R = runway(h.devices, withExtra(h.sources, wh), start); return { R, dark: darkAfter(e, R) }; };
      return { e, at, curve: realisedCurve(e.v, e.p), t: peakTime(e) };
    }).sort((a, b) => b.at(0).dark - a.at(0).dark || b.t - a.t);
  }, [h, hist.data, county]);
  const ladder = useMemo(() => SIZES.map(wh => ({ wh, n: rows.filter(r => r.at(wh).dark <= PASS).length })), [rows]);
  const cur = rows.find(r => r.e.s === pick) ?? rows[0], res = cur?.at(extra), hour = t ?? Math.min(119, res?.R ?? 0);
  useEffect(() => { if (!play) return; const i = setInterval(() => setT(q => { const n = (q ?? 0) + 1; if (n >= 120) { setPlay(false); return 119; } return n; }), 90); return () => clearInterval(i); }, [play]);
  const still = cur ? (hour >= cur.curve.length - 1 ? cur.curve[cur.curve.length - 1] : cur.curve[Math.floor(hour)] + (cur.curve[Math.floor(hour) + 1] - cur.curve[Math.floor(hour)]) * (hour % 1)) : 0;
  useNight(() => {
    if (!county) return null; const [x, y] = world(county.lon, county.lat), alive = !!res && hour < res.R, dark = new Map<number, number>();
    if (cur) { dark.set(county.fips, Math.min(1, cur.e.v[cur.e.p] / county.customers) * still); const hit = near.data?.hit.find(q => q.s === cur.e.s)?.h; hit?.forEach((q, i) => { if (q !== 255) dark.set(near.data!.near[i], q / 100 * still); }); }
    return { ...over(county, 165, .7), dark, amber: true, fast: play, marks: [{ x, y, kind: alive ? 'home' : 'dead', label: res ? alive ? `${dur(res.R - hour)} left` : 'battery empty' : undefined }] };
  }, [county, cur, near.data, still, res?.R, hour, play]);
  if (!h?.fips) return <Blank title="Would your battery have made it?" body="Every county’s worst outages since 2018 are on record. Tell us where you are and what you run, and we replay them against your kit."><a className="btn" href="#/kit">Set up my home</a>{!h && <button className="btn ghost" onClick={() => addHousehold(sampleHousehold())}>Use a sample household</button>}</Blank>;
  if (hist.error) return <Blank title="The records didn’t load"><Failed what="the outage records" error={hist.error} /></Blank>;
  if (hist.loading || !county) return <Blank title="Ten worst nights"><Loading what="outage records" /></Blank>;
  if (!rows.length) return <Blank title={`No records for ${placeName(county)}`} body="Its utility may not publish an outage map. The live forecast still works, and it will lean towards leaving early."><a className="btn" href="#/places">See where you could go</a></Blank>;
  if (!h.devices.some(d => d.on && d.critical)) return <Blank title="What has to stay on?" body="Mark at least one device “Can’t go without it” in the kit, and this page can test it."><a className="btn" href="#/kit">Open the kit</a></Blank>;
  const ok = rows.filter(r => r.at(extra).dark <= PASS).length, next = ladder.find(l => l.n > ladder[0].n), idx = Math.round(extra / 512), w = bitsToWarn(cur.e.w);
  return <>
    <Stage className="past-stage"><div className="panel">
      <h1>This kit gets through {ok} of {rows.length}</h1>
      <p className="lead">{longDate(cur.t)}{w.length ? `, ${WARN_LABEL[w[0]].toLowerCase()}` : ''}. {compact.format(cur.e.v[cur.e.p])} customers out in {placeName(county)}. {res!.R >= 168 ? 'Your equipment would have outlasted it.' : <>Your equipment would have stopped {dur(res!.R)} after the worst of it, with <b className={res!.dark > PASS ? 'bad' : ''}>{pct(res!.dark)}</b> of those homes still dark.</>}</p>
      <div className="time"><button className="btn small" onClick={() => { if (!play && hour >= 118) setT(0); else if (t === null) setT(0); setPlay(!play); }}>{play ? 'Pause' : 'Play the night'}</button>
        <input type="range" min={0} max={119} step={1} value={Math.round(hour)} aria-label="Hours after the worst of it" aria-valuetext={`${dur(hour)} in, ${pct(still)} still dark`} onChange={e => { setPlay(false); setT(+e.target.value); }} /><span className="num">{hour < 1 ? 'at the worst' : `${dur(hour)} later`}: {Math.round(still * 100)} of 100 still dark</span></div></div>
      <ol className="nights" aria-label="The worst outages on record">{rows.map(r => { const q = r.at(extra), good = q.dark <= PASS; return <li key={r.e.s}><button aria-pressed={r === cur} className={good ? 'ok' : 'no'} onClick={() => { setPick(r.e.s); setT(null); setPlay(false); }}><span>{new Date(r.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span><MiniTide v={r.curve} R={q.R} maxH={72} label={`${Math.round(q.dark * 100)} percent of homes still dark after ${dur(q.R)}`} /><b>{good ? 'gets through' : `${pct(q.dark)} still dark`}</b></button></li>; })}</ol>
    </Stage>
    <div className="page body"><section className="ladder"><div><h2>What a bigger battery would change</h2>
      <p>{next ? `The first step up comes at ${nf.format(next.wh)} Wh, which gets you through ${next.n}. ` : 'No battery up to 12 kWh changes the count. '}{ladder.at(-1)!.n < rows.length && `Even 12 kWh falls short in ${rows.length - ladder.at(-1)!.n}. For those, the plan is to leave.`}</p>
      <label className="field"><span>Extra battery: <b>{extra ? nf.format(extra) + ' Wh' : 'none'}</b></span><input type="range" min={0} max={24} value={idx} aria-label="Extra battery" onChange={e => { setExtra(+e.target.value * 512); setT(null); }} /></label></div>
      <Ladder data={ladder} total={rows.length} at={idx} pick={i => { setExtra(i * 512); setT(null); }} /></section>
      <div className="nextbar"><p>{ok < rows.length ? `In ${rows.length - ok} of these you would have had to go somewhere. See which places nearby kept their lights.` : 'See which places nearby kept their lights, in case the next one is worse.'}</p><a className="btn" href="#/places">Where to go</a></div>
      <p className="quiet">A kit gets through when no more than 1 in 10 of the homes that went dark were still dark when it ran out. Your county’s lights follow the hourly record. Neighbouring counties are shown at their worst in the first 12 hours and fade back at your county’s pace.</p></div>
  </>;
}

function Ladder({ data, total, at, pick }: { data: { wh: number; n: number }[]; total: number; at: number; pick: (i: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(), H = 210, L = 28, B = 28, bw = w ? (w - L) / data.length : 0, rh = (H - B - 8) / total;
  // one window per storm: lit when this size of battery gets through it
  return <div ref={ref} className="laddersvg">{w > 0 && <svg width={w} height={H} role="img" aria-label="Outages survived for each size of extra battery">
    {[1, Math.round(total / 2), total].map(n => <text key={n} x={L - 8} y={H - B - (n - .5) * rh + 5} textAnchor="end" className="ax">{n}</text>)}
    {data.map((d, i) => <g key={i} onClick={() => pick(i)} className="hit"><title>{`${nf.format(d.wh)} Wh extra: ${d.n} of ${total}`}</title>{Array.from({ length: total }, (_, j) => <rect key={j} x={L + i * bw + 1.5} y={H - B - (j + 1) * rh + 1.5} width={Math.max(2, bw - 3)} height={rh - 3} rx={1.5} className={'win ' + (j < d.n ? i === at ? 'shared crit' : 'shared' : 'dead')} />)}</g>)}
    {data.map((d, i) => d.wh % 4096 === 0 && <text key={i} x={i === data.length - 1 ? w : L + (i + .5) * bw} y={H - 8} textAnchor={i === data.length - 1 ? 'end' : 'middle'} className="ax">{d.wh === 0 ? 'now' : `+${Math.round(d.wh / 1024)} kWh`}</text>)}
  </svg>}</div>;
}
