import { memo, useMemo, useState } from 'react';
import { geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { load, loadCounties, loadHistory, useAsync } from '../data';
import { realisedCurve } from '../engine/decide';
import { bitsToWarn, WARN_LABEL, type County } from '../engine/features';
import { CountyPicker, Failed, Loading, Page } from '../ui/bits';
import { MiniTide } from '../ui/TideChart';
import { compact, longDate, nf, pct, placeName } from '../ui/format';
import { go } from '../router';
import { download } from './Triage';

const METRICS = {
  dme: { label: 'People on powered equipment', note: 'Medicare beneficiaries with electricity-dependent equipment, 2026', f: (c: County) => c.dme, fmt: (n: number) => nf.format(Math.round(n)) },
  still8: { label: 'Still dark after 8 hours', note: 'Share of customers out at the peak of an outage who were still out 8 hours later, all outages 2018 to 2025', f: (c: County) => c.still8, fmt: pct },
  big: { label: 'Big outages a year', note: 'Outages that hit at least 2% of customers, average per year since 2018', f: (c: County) => c.big / 8, fmt: (n: number) => n.toFixed(1) },
} as const;
type M = keyof typeof METRICS;
type Topo = Topology<{ counties: GeometryCollection; states: GeometryCollection; nation: GeometryCollection }>;

const Shapes = memo(function Shapes({ topo, colour, hover, open }: { topo: Topo; colour: Map<number, number>; hover: (f: number | null) => void; open: (f: number) => void }) {
  const { paths, borders } = useMemo(() => { const p = geoPath(); return { paths: feature(topo, topo.objects.counties).features.map(f => [Number(f.id), p(f) ?? ''] as const), borders: p(mesh(topo, topo.objects.states, (a, b) => a !== b)) ?? '' }; }, [topo]);
  return <g onPointerLeave={() => hover(null)}>{paths.map(([id, d]) => <path key={id} d={d} className={'cty q' + (colour.get(id) ?? 'x')} onPointerEnter={() => hover(id)} onClick={() => open(id)} />)}<path d={borders} className="stateline" /></g>;
});

export function Counties({ route }: { route: string[] }) {
  const cs = useAsync(loadCounties, []);
  if (cs.error) return <Page title="Counties"><Failed what="county data" error={cs.error} /></Page>;
  if (!cs.data) return <Page title="Counties"><Loading what="county data" /></Page>;
  if (route[1]) { const c = cs.data.find(q => q.fips === +route[1]); return c ? <One key={c.fips} c={c} all={cs.data} /> : <Page title="No such county"><p><a href="#/counties">Back to the map</a></p></Page>; }
  return <Map_ cs={cs.data} />;
}

function Map_({ cs }: { cs: County[] }) {
  const topo = useAsync(() => load<Topo>('counties-albers-10m.json'), []), [m, setM] = useState<M>('dme'), [hov, setHov] = useState<number | null>(null);
  const M = METRICS[m], by = useMemo(() => new Map(cs.map(c => [c.fips, c])), [cs]);
  const { colour, cuts } = useMemo(() => { const v = cs.filter(c => m === 'dme' || c.events >= 5), s = v.map(M.f).sort((a, b) => a - b), cuts = [.2, .4, .6, .8, .95].map(q => s[Math.floor(q * s.length)]); return { cuts, colour: new Map(v.map(c => [c.fips, cuts.filter(k => M.f(c) > k).length])) }; }, [cs, m, M]);
  const c = hov !== null ? by.get(hov) : undefined, top = useMemo(() => cs.filter(q => m === 'dme' || q.events >= 20).sort((a, b) => M.f(b) - M.f(a)).slice(0, 10), [cs, m, M]);
  return <Page wide title="Where an outage is a medical problem" lead={`${compact.format(cs.reduce((a, q) => a + q.dme, 0))} people on Medicare depend on equipment that plugs into the wall. The map shows where they live, and how slowly the lights come back there.`}>
    <div className="under"><fieldset className="seg"><legend className="vh">Map shows</legend>{(Object.keys(METRICS) as M[]).map(k => <label key={k}><input type="radio" name="metric" checked={m === k} onChange={() => setM(k)} />{METRICS[k].label}</label>)}</fieldset><a className="btn" href="#/triage">Rank tonight’s outages</a></div>
    <div className="mapgrid"><figure className="map">{topo.error ? <Failed what="the map" error={topo.error} /> : !topo.data ? <Loading what="the map" /> : <svg viewBox="0 0 975 610" role="img" aria-label={`Map of U.S. counties by ${M.label.toLowerCase()}. The same figures are in the table and on each county page.`}><Shapes topo={topo.data} colour={colour} hover={setHov} open={f => by.has(f) && go('counties/' + f)} /></svg>}
      <figcaption><div className="ramp">{[0, 1, 2, 3, 4, 5].map(i => <span key={i}><i className={'q' + i} />{i === 0 ? `up to ${M.fmt(cuts[0])}` : i === 5 ? `over ${M.fmt(cuts[4])}` : `to ${M.fmt(cuts[i])}`}</span>)}<span><i className="qx" />too few records</span></div>
        <p className="hovline">{c ? <><b>{placeName(c)}</b>: {M.fmt(M.f(c))}. {m !== 'dme' && `${nf.format(c.dme)} people on equipment.`}</> : M.note + '.'}</p></figcaption></figure>
      <div className="mapside"><CountyPicker value={null} onPick={q => go('counties/' + q.fips)} label="Find a county" /><h2>{M.label}: highest</h2><table><tbody>{top.map(q => <tr key={q.fips}><td><a href={'#/counties/' + q.fips}>{placeName(q)}</a></td><td className="n">{M.fmt(M.f(q))}</td></tr>)}</tbody></table>
        <button className="link" onClick={() => download('tideover-counties.csv', ['fips,county,state,customers,medicare_powered_equipment,outages_2018_2025,big_outages,still_dark_8h,still_dark_24h,worst_customers_out', ...cs.map(q => [q.fips, `"${q.name}"`, q.state, q.customers, q.dme, q.events, q.big, q.still8, q.still24, q.worst].join(','))].join('\n'))}>Download every county as CSV</button></div></div>
  </Page>;
}

function One({ c, all }: { c: County; all: County[] }) {
  const hist = useAsync(() => loadHistory(c.fips), [c.fips]), peers = useMemo(() => { const s = all.filter(q => q.events >= 20).map(q => q.still8).sort((a, b) => a - b); return s.filter(v => v < c.still8).length / s.length; }, [all, c]);
  return <Page wide title={placeName(c)} lead={c.events >= 20 ? `Slower to recover than ${Math.round(peers * 100)}% of U.S. counties, judged by who is still dark 8 hours after an outage peaks.` : 'Too few outages on record to compare it fairly.'}>
    <p><a href="#/counties">All counties</a></p>
    <dl className="facts wide3"><div><dt>People on powered equipment</dt><dd>{nf.format(c.dme)}</dd></div><div><dt>Electric customers</dt><dd>{nf.format(c.customers)}</dd></div><div><dt>Outages above background, 2018 to 2025</dt><dd>{nf.format(c.events)}</dd></div><div><dt>Hit 2% of customers or more</dt><dd>{nf.format(c.big)}</dd></div><div><dt>Still dark after 8 h</dt><dd>{pct(c.still8)}</dd></div><div><dt>Still dark after 24 h</dt><dd>{pct(c.still24)}</dd></div></dl>
    <h2>Worst outages since 2018</h2>
    {hist.loading ? <Loading what="records" /> : hist.error ? <Failed what="records" error={hist.error} /> : !hist.data?.length ? <p className="quiet">No usable records.</p> : <ol className="past">{hist.data.map(e => { const v = realisedCurve(e.v, e.p), w = bitsToWarn(e.w), h90 = v.findIndex(q => q <= .1); return <li key={e.s}><div><h3>{longDate(Date.parse(e.s + ':00Z'))}</h3><p className="quiet">{w.length ? w.slice(0, 2).map(q => WARN_LABEL[q]).join(', ') : 'No storm warning in force'}</p></div><MiniTide v={v} R={0} maxH={120} label="Share of homes still dark over five days" /><p className="res"><b>{compact.format(e.v[e.p])}</b> out at the peak, {h90 < 0 ? 'over 7 days' : h90 + ' h'} until 9 in 10 were back</p></li>; })}</ol>}
  </Page>;
}
