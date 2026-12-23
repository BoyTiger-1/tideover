import { useMemo, useState } from 'react';
import { renderSVG } from 'uqr';
import { loadCounties, loadHistory, useAsync } from '../data';
import { realisedCurve, type PastOutage } from '../engine/decide';
import { bitsToWarn, WARN_LABEL, type County } from '../engine/features';
import { stopped } from '../engine/triage';
import { Blank, CountyPicker, Failed, Loading } from '../ui/bits';
import { over, Stage, useMap, wholeUS } from '../ui/Night';
import { MiniTide, useWidth } from '../ui/TideChart';
import { compact, dur, longDate, nf, pct, placeName } from '../ui/format';
import { go } from '../router';
import { download, site } from '../ui/download';
import { Mark } from '../App';
import { Icon } from '../ui/icons';

const METRICS = {
  dme: { label: 'Who depends on power', note: 'Gold lights are people on Medicare whose equipment plugs into the wall, at each county’s real rate.', f: (c: County) => c.dme, fmt: (n: number) => nf.format(Math.round(n)), unit: 'people on powered equipment' },
  still8: { label: '8 hours after the worst', note: 'The same map 8 hours after a typical outage peaks. Dark lights are homes still waiting, 2018 to 2025.', f: (c: County) => c.still8, fmt: pct, unit: 'still dark after 8 hours' },
  still24: { label: '24 hours after', note: 'One day after a typical outage peaks, by customers out, 2018 to 2025.', f: (c: County) => c.still24, fmt: pct, unit: 'still dark after 24 hours' },
} as const;
type M = keyof typeof METRICS;

export function Counties({ route }: { route: string[] }) {
  const cs = useAsync(loadCounties, []);
  if (cs.error) return <Blank title="Counties"><Failed what="county data" error={cs.error} /></Blank>;
  if (!cs.data) return <Blank title="Counties"><Loading what="county data" /></Blank>;
  if (route[1]) { const c = cs.data.find(q => q.fips === +route[1]); return c ? <One key={c.fips} c={c} all={cs.data} /> : <Blank title="No such county"><a className="btn" href="#/counties">Back to the map</a></Blank>; }
  return <Map_ cs={cs.data} />;
}

function Map_({ cs }: { cs: County[] }) {
  const [m, setM] = useState<M>('dme'), [hov, setHov] = useState<number | null>(null), M = METRICS[m], by = useMemo(() => new Map(cs.map(c => [c.fips, c])), [cs]);
  const enough = (c: County) => m === 'dme' || c.events >= 20, c = hov !== null ? by.get(hov) : undefined, top = useMemo(() => cs.filter(enough).sort((a, b) => M.f(b) - M.f(a)).slice(0, 5), [cs, m]);
  useMap(() => ({ ...wholeUS([.2, -.06], 5400), borders: true, amber: m === 'dme', hover: hov, dark: m === 'dme' ? undefined : new Map(cs.map(q => [q.fips, M.f(q)])), dim: m === 'dme' ? undefined : f => (by.get(f)?.events ?? 0) < 20 }), [m, hov, cs]);
  return <Stage className="counties" onHover={setHov} onPick={f => by.has(f) && go('counties/' + f)} label="Map of U.S. counties at night. The same figures are on each county page.">
    <div className="panel"><h1>{compact.format(cs.reduce((a, q) => a + q.dme, 0))} people whose equipment plugs into the wall</h1>
      <fieldset className="seg"><legend className="vh">Map shows</legend>{(Object.keys(METRICS) as M[]).map(k => <label key={k}><input type="radio" name="metric" checked={m === k} onChange={() => setM(k)} />{METRICS[k].label}</label>)}</fieldset>
      <p className="lead">{M.note}</p>
      <CountyPicker value={null} onPick={q => go('counties/' + q.fips)} label="Find a county" />
      <div><h3>{m === 'dme' ? 'Most people on equipment' : 'Slowest to recover'}</h3><ul className="mini-rank">{top.map(q => <li key={q.fips}><a href={'#/counties/' + q.fips}>{placeName(q)}</a><span>{M.fmt(M.f(q))}</span></li>)}</ul></div>
      <div className="row"><a className="btn" href="#/triage">Rank tonight’s outages</a><button className="btn ghost" onClick={() => download('tideover-counties.csv', ['fips,county,state,customers,medicare_powered_equipment,outages_2018_2025,big_outages,still_dark_8h,still_dark_24h,worst_customers_out', ...cs.map(q => [q.fips, `"${q.name}"`, q.state, q.customers, q.dme, q.events, q.big, q.still8, q.still24, q.worst].join(','))].join('\n'))}>Download CSV</button></div></div>
    <p className="hovtip" aria-hidden>{c ? <><b>{placeName(c)}</b> {enough(c) ? `${M.fmt(M.f(c))} ${M.unit}` : 'too few records'}</> : 'Point at a county, then click to open it'}</p>
  </Stage>;
}

function One({ c, all }: { c: County; all: County[] }) {
  const hist = useAsync(() => loadHistory(c.fips), [c.fips]), peers = useMemo(() => { const s = all.filter(q => q.events >= 20).map(q => q.still8).sort((a, b) => a - b); return s.filter(v => v < c.still8).length / s.length; }, [all, c]);
  const [R, setR] = useState(8), [pick, setPick] = useState(0), ev = useMemo(() => [...(hist.data ?? [])].sort((a, b) => b.v[b.p] - a.v[a.p]), [hist.data]), cur: PastOutage | undefined = ev[pick];
  const sum = (h: number) => ev.reduce((a, e) => a + stopped(c, e, h), 0), base = sum(0), now = sum(R);
  useMap(() => ({ ...over(c, 150, .7), amber: true, outline: [c.fips], dark: new Map(cur ? [[c.fips, Math.min(1, cur.v[cur.p] / c.customers) * (realisedCurve(cur.v, cur.p)[Math.min(R, realisedCurve(cur.v, cur.p).length - 1)])]] : []) }), [c, cur, R]);
  const brief = () => download(`tideover-${c.name.toLowerCase().replace(/\W+/g, '-')}-${c.state.toLowerCase()}.csv`, ['outage_peak_utc,customers_out,est_people_on_equipment_dark,' + [0, 4, 8, 12, 24, 48, 72].map(h => `still_dark_after_${h}h`).join(), ...ev.map(e => [new Date(Date.parse(e.s + ':00Z') + e.p * 36e5).toISOString(), e.v[e.p], stopped(c, e, 0).toFixed(0), ...[0, 4, 8, 12, 24, 48, 72].map(h => stopped(c, e, h).toFixed(0))].join())].join('\n'));
  return <><Stage className="one"><div className="panel"><p className="back"><a href="#/counties">All counties</a></p><h1>{placeName(c)}</h1>
      <p className="lead">{nf.format(c.dme)} people on Medicare here use equipment that needs power. {c.events >= 20 ? `The lights come back more slowly than in ${Math.round(peers * 100)}% of U.S. counties.` : 'There are too few outages on record to compare it fairly.'}</p>
      {ev.length > 0 && <div className="loan"><label className="field"><span>If each of them had a battery that lasted <b>{R === 0 ? 'no time at all' : dur(R)}</b></span><input type="range" min={0} max={72} step={1} value={R} aria-label="Hours of battery for each household" onChange={e => setR(+e.target.value)} /></label>
        <p className="loanline"><b>{nf.format(Math.round(base - now))}</b> of {nf.format(Math.round(base))} would have had their power back before the battery ended, across the {ev.length} worst outages.</p></div>}</div></Stage>
    <div className="sheet stack">{hist.loading ? <Loading what="records" /> : hist.error ? <Failed what="records" error={hist.error} /> : !ev.length ? <p>No usable outage records for this county.</p> : <>
      <Loan c={c} ev={ev} R={R} pick={pick} onPick={setPick} />
      <div className="row"><button className="btn" onClick={brief}>Download this county’s table</button><a className="btn ghost" href="#/triage">Rank tonight’s outages</a></div>
      <Flyer c={c} />
      <p className="quiet">Estimates. They assume people on equipment lost power at the same rate as everyone else in the county, use today’s emPOWER count for every year, and count a home as waiting for as long as the county record allows. People without Medicare are not counted.</p>
      <h2>The outages behind these numbers</h2><ol className="pasts">{ev.map((e, i) => { const v = realisedCurve(e.v, e.p), w = bitsToWarn(e.w), h90 = v.findIndex(q => q <= .1); return <li key={e.s}><button className="link" onClick={() => { setPick(i); scrollTo({ top: 0, behavior: 'smooth' }); }}>{longDate(Date.parse(e.s + ':00Z'))}</button><p>{w.length ? w.slice(0, 2).map(q => WARN_LABEL[q]).join(', ') : 'No storm warning in force'}</p><MiniTide v={v} R={R} maxH={120} label="Share of homes still dark over five days" /><p className="res"><b>{compact.format(e.v[e.p])}</b> out at the peak, {h90 < 0 ? 'over 7 days' : h90 + ' h'} until 9 in 10 were back</p></li>; })}</ol></>}</div></>;
}

/** One column of windows per outage. Gold windows are people the battery would have carried through. */
function Loan({ c, ev, R, pick, onPick }: { c: County; ev: PastOutage[]; R: number; pick: number; onPick: (i: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(), H = 300, B = 30, rows = 24, max = Math.max(1, ...ev.map(e => stopped(c, e, 0))), per = max / (rows * 4), cw = w / ev.length, rh = (H - B - 10) / rows, k = Math.max(4, Math.min(12, Math.floor(cw / 14))), unit = max / (rows * k);
  void per;
  return <figure ref={ref}><h2>Who the battery carries through, outage by outage</h2>{w > 0 && <svg width={w} height={H} role="img" aria-label={`Estimated people on powered equipment in each outage, and how many a ${R} hour battery would have covered`}>{ev.map((e, i) => { const n = Math.max(1, Math.round(stopped(c, e, 0) / unit)), bad = Math.round(stopped(c, e, R) / unit), ww = Math.min((cw - 16) / k, 16); return <g key={e.s} className="hit" onClick={() => onPick(i)}><rect x={i * cw} y={0} width={cw} height={H} fill="transparent" /><title>{`${longDate(Date.parse(e.s + ':00Z'))}: about ${nf.format(Math.round(stopped(c, e, 0)))} people, ${nf.format(Math.round(stopped(c, e, R)))} still dark after ${R} hours`}</title>
    {Array.from({ length: n }, (_, j) => <rect key={j} x={i * cw + (j % k) * ww + 1} y={H - B - (Math.floor(j / k) + 1) * rh + 1.5} width={ww - 2.5} height={rh - 3} rx={1.2} className={'win ' + (j < bad ? 'gone' : 'shared crit')} />)}
    <text x={i * cw} y={H - 8} className={i === pick ? 'ax strong' : 'ax'}>{cw > 100 ? longDate(Date.parse(e.s + ':00Z')) : `’${e.s.slice(2, 4)}`}</text></g>; })}</svg>}
    <figcaption>Each window is about {unit < 1.5 ? 'one person' : `${nf.format(Math.round(unit))} people`} on powered equipment who lost power. Gold: back before the battery ended. Dark: still waiting.</figcaption></figure>;
}

/** Something to hand out: a sheet that sets the app to this county, for clinics, equipment suppliers and churches. */
function Flyer({ c }: { c: County }) {
  const url = `${site()}#/start/${c.fips}`, svg = useMemo(() => renderSVG(url, { border: 0 }), [url]);
  return <section className="cols" style={{ alignItems: 'center' }}><div className="gap noprint"><h2>Reach the homes on this map</h2><p>A one-page flyer for clinics, equipment suppliers and libraries. The code opens Tideover with {c.name} already filled in. Nobody signs up, and nothing they type comes back to you or to us.</p><div className="row"><button className="btn" onClick={() => print()}><Icon n="print" />Print the flyer</button><a className="btn ghost" href={'#/start/' + c.fips}>See what they see</a></div></div>
    <article className="pinned flyer"><header><Mark /><b>Tideover</b></header><h3>Does someone at home depend on a machine that plugs in?</h3><p>Find out how long it would last in a power cut, and when to leave.</p><div className="flyrow"><div className="qr" role="img" aria-label="QR code that opens the app" dangerouslySetInnerHTML={{ __html: svg }} /><p><b>Free. No account.</b><br />Point your phone’s camera here. Set to {placeName(c)}.</p></div><footer>In danger, call 911. This does not replace advice from your care team or equipment supplier.</footer></article></section>;
}
