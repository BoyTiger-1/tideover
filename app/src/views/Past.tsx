import { useMemo, useState } from 'react';
import { loadHistory, useAsync } from '../data';
import { darkAfter, PASS, realisedCurve, type PastOutage } from '../engine/decide';
import { runway, withExtra } from '../engine/kit';
import { bitsToWarn, WARN_LABEL } from '../engine/features';
import { active, useStore } from '../store';
import { Failed, Loading, Page, useCounty } from '../ui/bits';
import { MiniTide, useWidth } from '../ui/TideChart';
import { compact, dur, longDate, nf, pct, placeName } from '../ui/format';

const peakTime = (e: PastOutage) => Date.parse(e.s + ':00Z') + e.p * 3600e3;
const SIZES = Array.from({ length: 25 }, (_, i) => i * 512);

export function Past() {
  const s = useStore(), h = active(s), { county } = useCounty(h?.fips), [extra, setExtra] = useState(0), [sort, setSort] = useState<'worst' | 'new'>('worst');
  const hist = useAsync(() => h?.fips ? loadHistory(h.fips) : Promise.resolve([]), [h?.fips]);
  const rows = useMemo(() => {
    if (!h || !hist.data || !county) return [];
    return hist.data.map(e => {
      const start = ((new Date(peakTime(e)).getUTCHours() + county.lon / 15) % 24 + 24) % 24; // local solar hour at the peak
      const at = (wh: number) => { const R = runway(h.devices, withExtra(h.sources, wh), start); return { R, dark: darkAfter(e, R) }; };
      return { e, at, curve: realisedCurve(e.v, e.p), t: peakTime(e) };
    });
  }, [h, hist.data, county]);
  const ladder = useMemo(() => SIZES.map(wh => ({ wh, n: rows.filter(r => r.at(wh).dark <= PASS).length })), [rows]);
  if (!h?.fips) return <Page title="Past outages" lead="Replay your county’s worst outages against your own kit."><p className="notice">This needs a household with a county. <a href="#/kit">Set one up</a>, or load the sample from the kit page.</p></Page>;
  if (hist.error) return <Page title="Past outages"><Failed what="the outage records" error={hist.error} /></Page>;
  if (hist.loading || !county) return <Page title="Past outages"><Loading what="outage records" /></Page>;
  if (!rows.length) return <Page title="Past outages"><p className="notice">There are no usable records for {placeName(county)}. Its utility may not publish an outage map.</p></Page>;
  if (!h.devices.some(d => d.on && d.critical)) return <Page title="Past outages"><p className="notice">Mark at least one device “Can’t go without it” in the <a href="#/kit">kit</a> first.</p></Page>;
  const now = rows.map(r => ({ ...r, ...r.at(extra) })).sort((a, b) => sort === 'new' ? b.t - a.t : b.dark - a.dark), ok = now.filter(r => r.dark <= PASS).length;
  const next = ladder.find(l => l.n > ladder[0].n), idx = Math.round(extra / 512);
  return <Page wide title={<>This kit gets through {ok} of {now.length}</>} lead={`The worst outages in ${placeName(county)} since 2018, by hours of lost power. A kit gets through when no more than 1 in 10 of the homes that went dark were still dark at the moment it ran out.`}>
    <section className="block ladder"><div><h2>What a bigger battery would change</h2>
      <label className="field"><span>Extra battery: <b>{extra ? nf.format(extra) + ' Wh' : 'none'}</b></span><input type="range" min={0} max={24} value={idx} onChange={e => setExtra(+e.target.value * 512)} /></label>
      <p className="quiet">{next ? `The first step up comes at ${nf.format(next.wh)} Wh, which gets you through ${next.n}. ` : 'No battery up to 12 kWh changes the count. '}{ladder.at(-1)!.n < now.length && `Even 12 kWh falls short in ${now.length - ladder.at(-1)!.n}. For those, the plan is to leave.`}</p></div>
      <Ladder data={ladder} total={now.length} at={idx} pick={i => setExtra(i * 512)} /></section>
    <div className="under"><ul className="key"><li><i className="k-tide" />Share of homes still dark, first 5 days after the peak</li><li><i className="k-lamp" />Your equipment running</li></ul>
      <label className="sort">Sort by <select value={sort} onChange={e => setSort(e.target.value as 'worst')}><option value="worst">hardest on this kit</option><option value="new">most recent</option></select></label></div>
    <ol className="past">{now.map(r => { const w = bitsToWarn(r.e.w); return <li key={r.e.s} className={r.dark <= PASS ? 'ok' : 'no'}>
      <div><h3>{longDate(r.t)}</h3><p className="quiet">{w.length ? w.slice(0, 2).map(q => WARN_LABEL[q]).join(', ') : 'No storm warning in force'}. {compact.format(r.e.v[r.e.p])} customers out, {pct(Math.min(1, r.e.v[r.e.p] / county.customers))} of the county.</p></div>
      <MiniTide v={r.curve} R={r.R} maxH={120} label={`${Math.round(r.dark * 100)} percent of homes still dark after ${dur(r.R)}`} />
      <p className="res"><b>{pct(r.dark)}</b> still dark when it ran out, {dur(Math.round(r.R))} in</p></li>; })}</ol>
  </Page>;
}

function Ladder({ data, total, at, pick }: { data: { wh: number; n: number }[]; total: number; at: number; pick: (i: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(), H = 150, L = 28, B = 26, bw = w ? (w - L) / data.length : 0, y = (n: number) => 14 + (1 - n / Math.max(total, 1)) * (H - 14 - B);
  return <div ref={ref} className="laddersvg">{w > 0 && <svg width={w} height={H} role="img" aria-label="Outages survived for each size of extra battery">
    {[0, Math.round(total / 2), total].map(n => <g key={n}><line x1={L} x2={w} y1={y(n)} y2={y(n)} className="grid" /><text x={L - 6} y={y(n) + 4} textAnchor="end" className="ax">{n}</text></g>)}
    {data.map((d, i) => <g key={i} onClick={() => pick(i)} className="hit"><title>{`${nf.format(d.wh)} Wh extra: ${d.n} of ${total}`}</title><rect x={L + i * bw} y={0} width={bw} height={H - B} fill="transparent" /><path d={bar(L + i * bw + 1, y(d.n), Math.max(2, bw - 2), y(0) - y(d.n))} className={i === at ? 'col on' : 'col'} /></g>)}
    {data.map((d, i) => d.wh % 4096 === 0 && <text key={i} x={i === data.length - 1 ? w : L + (i + .5) * bw} y={H - 8} textAnchor={i === data.length - 1 ? 'end' : 'middle'} className="ax">{d.wh === 0 ? 'now' : `+${Math.round(d.wh / 1024)} kWh`}</text>)}
  </svg>}</div>;
}
export const bar = (x: number, y: number, w: number, h: number) => { const r = Math.min(4, w / 2, h); return h <= 0 ? '' : `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`; };
