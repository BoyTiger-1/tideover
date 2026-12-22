import { useMemo, useState } from 'react';
import { fetchAllAlerts, fetchOdin, load, loadCounties, loadWeights, ODIN_FRESH_MS, useAsync } from '../data';
import type { PastOutage } from '../engine/decide';
import { bitsToWarn, type Warn } from '../engine/features';
import { parseCounts, rank, type Ranked } from '../engine/triage';
import { Failed, Loading, Page } from '../ui/bits';
import { longDate, nf, pct, placeName } from '../ui/format';

const SAMPLE_T = Date.UTC(2024, 6, 8, 18);
export const download = (name: string, text: string, type = 'text/csv') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const q = (s: string) => /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;

export function Triage() {
  const cs = useAsync(loadCounties, []), w = useAsync(loadWeights, []);
  const [text, setText] = useState(''), [src, setSrc] = useState<{ label: string; now: number | null; warn: Map<number, Warn[]> | null }>({ label: '', now: null, warn: null });
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [key, setKey] = useState<'at8' | 'at24' | 'people'>('at8'), [all, setAll] = useState(false);
  const parsed = useMemo(() => cs.data && text ? parseCounts(text, cs.data) : null, [text, cs.data]);
  const rows = useMemo(() => parsed && w.data ? rank(parsed.rows, w.data, src.now ?? Date.now(), f => src.warn ? src.warn.get(f) ?? [] : null) : [], [parsed, w.data, src]);
  if (cs.error || w.error) return <Page title="Triage"><Failed what="the model" error={(cs.error ?? w.error)!} /></Page>;
  if (!cs.data || !w.data) return <Page title="Triage"><Loading what="counties" /></Page>;
  const sample = async () => {
    setBusy(true); setMsg('');
    try {
      const ev = await load<PastOutage[]>('history/48.json'), lines: string[] = ['fips,customers_out,hours_out'], warn = new Map<number, Warn[]>();
      for (const e of ev) { const s = Date.parse(e.s + ':00Z'), i = (SAMPLE_T - s) / 3600e3; if (i >= 2 && i < e.v.length && e.v[i] > 0) { lines.push(`${e.f},${e.v[i]},${i - 2}`); warn.set(e.f, bitsToWarn(e.w)); } }
      setText(lines.join('\n')); setSrc({ label: 'Texas, 1 pm on July 8, 2024, nine hours after Hurricane Beryl’s landfall', now: SAMPLE_T, warn });
    } catch (e) { setMsg('Could not load the sample: ' + (e as Error).message); } finally { setBusy(false); }
  };
  const live = async () => {
    setBusy(true); setMsg('');
    try {
      const o = await fetchOdin();
      if (Date.now() - o.updated > ODIN_FRESH_MS) { setMsg(`Oak Ridge’s public outage feed last updated on ${longDate(o.updated)}, so it is too old to rank tonight’s outages. Paste counts from your utilities instead.`); return; }
      const warn = await fetchAllAlerts().catch(() => null);
      setText(['fips,customers_out', ...[...o.rows].map(([f, n]) => `${f},${n}`)].join('\n')); setSrc({ label: `Oak Ridge ODIN feed, updated ${new Date(o.updated).toLocaleTimeString()}. Covers participating utilities only`, now: null, warn });
    } catch (e) { setMsg('Could not reach the public feed (' + (e as Error).message + ').'); } finally { setBusy(false); }
  };
  const edit = (t: string) => { setText(t); setSrc({ label: 'Pasted counts, without weather warnings', now: null, warn: null }); };
  const addWarn = async () => { setBusy(true); try { const m = await fetchAllAlerts(); setSrc(s => ({ ...s, label: 'Pasted counts, with current weather warnings', warn: m })); } catch { setMsg('Could not reach the Weather Service.'); } finally { setBusy(false); } };
  const sorted = [...rows].sort((a, b) => b[key] - a[key]), top = all ? sorted : sorted.slice(0, 15), maxV = Math.max(1, ...sorted.map(r => r[key]));
  const sum = (k: keyof Ranked) => Math.round(rows.reduce((a, r) => a + (r[k] as number), 0));
  const csv = () => download('tideover-triage.csv', ['fips,county,state,customers_out,customers,medicare_powered_equipment,est_people_dark_now,chance_dark_8h,chance_dark_24h,est_people_dark_8h,est_people_dark_24h', ...sorted.map(r => [r.county.fips, q(r.county.name), r.county.state, r.out, r.county.customers, r.county.dme, r.people.toFixed(1), r.s8?.toFixed(3) ?? '', r.s24?.toFixed(3) ?? '', r.at8.toFixed(1), r.at24.toFixed(1)].join(','))].join('\n'));
  return <Page wide title="Who will still be dark in the morning?" lead="For emergency managers and home-care agencies. Give it tonight’s outage counts by county. It ranks them by how many people on powered medical equipment are likely to still be out eight hours from now.">
    <section className="block intake"><label className="field"><span>County outage counts</span><textarea rows={6} spellCheck={false} value={text} onChange={e => edit(e.target.value)} placeholder={'Harris, TX, 742000, 9\nGalveston, TX, 118000, 9\n\nor FIPS code, customers out, hours since it began'} /></label>
      <div className="row"><button className="btn" onClick={sample} disabled={busy}>Load the Beryl example</button><button className="btn ghost" onClick={live} disabled={busy}>Use the live public feed</button>
        <label className="btn ghost filebtn">Open a CSV<input type="file" accept=".csv,.txt,.tsv" onChange={async e => { const f = e.target.files?.[0]; if (f) edit(await f.text()); e.target.value = ''; }} /></label>{text && !src.warn && <button className="btn ghost" onClick={addWarn} disabled={busy}>Add current weather warnings</button>}</div>
      {msg && <p className="notice" role="alert">{msg}</p>}{parsed && parsed.problems.length > 0 && <div className="notice"><b>{parsed.problems.length} {parsed.problems.length === 1 ? 'line' : 'lines'} skipped.</b> {parsed.problems.slice(0, 4).join(' ')}</div>}</section>
    {rows.length > 0 && <section><p className="quiet">{src.label}.</p>
      <dl className="facts wide3"><div><dt>On powered equipment and dark now</dt><dd>{nf.format(sum('people'))}</dd></div><div><dt>Likely still dark in 8 hours</dt><dd>{nf.format(sum('at8'))}</dd></div><div><dt>In 24 hours</dt><dd>{nf.format(sum('at24'))}</dd></div></dl>
      <div className="under"><label className="sort">Rank by <select value={key} onChange={e => setKey(e.target.value as 'at8')}><option value="at8">people still dark in 8 hours</option><option value="at24">people still dark in 24 hours</option><option value="people">people dark now</option></select></label><button className="btn small ghost" onClick={csv}>Export CSV</button></div>
      <div className="scroll"><table className="rank"><thead><tr><th>County</th><th className="n">Customers out</th><th className="n">Dark in 8 h</th><th className="n">Dark in 24 h</th><th>People on equipment, {key === 'people' ? 'dark now' : key === 'at8' ? 'in 8 h' : 'in 24 h'}</th></tr></thead>
        <tbody>{top.map(r => <tr key={r.county.fips}><td><a href={'#/counties/' + r.county.fips}>{placeName(r.county)}</a></td><td className="n">{nf.format(r.out)} <small>{pct(Math.min(1, r.out / r.county.customers))}</small></td><td className="n">{r.s8 === null ? 'local' : pct(r.s8)}</td><td className="n">{r.s24 === null ? 'local' : pct(r.s24)}</td><td><span className="rbar"><i style={{ width: (r[key] / maxV) * 100 + '%' }} /></span>{r[key] > 0 && r[key] < 1 ? 'under 1' : nf.format(Math.round(r[key]))}</td></tr>)}</tbody></table></div>
      {sorted.length > 15 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show the top 15' : `Show all ${sorted.length} counties`}</button>}
      <p className="quiet">People means Medicare beneficiaries with electricity-dependent equipment (HHS emPOWER, 2026), assumed to have lost power at the same rate as everyone else in the county. People without Medicare are not counted. Where no start time is given, three hours is assumed. “Local” marks counts too small for the storm model.</p></section>}
  </Page>;
}
