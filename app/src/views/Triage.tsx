import { useMemo, useState } from 'react';
import { fetchAllAlerts, fetchOdin, load, loadCounties, loadWeights, ODIN_FRESH_MS, useAsync } from '../data';
import type { PastOutage } from '../engine/decide';
import { bitsToWarn, type Warn } from '../engine/features';
import { parseCounts, rank, type Ranked } from '../engine/triage';
import { Blank, Failed, Loading } from '../ui/bits';
import { phone, Stage, useNight, wholeUS } from '../ui/Night';
import { world } from '../ui/sky';
import { longDate, nf, pct, placeName } from '../ui/format';

const SAMPLE_T = Date.UTC(2024, 6, 8, 18);
export const download = (name: string, text: string, type = 'text/csv') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const q = (s: string) => /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;

export function Triage() {
  const cs = useAsync(loadCounties, []), w = useAsync(loadWeights, []);
  const [text, setText] = useState(''), [src, setSrc] = useState<{ label: string; now: number | null; warn: Map<number, Warn[]> | null }>({ label: '', now: null, warn: null });
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [key, setKey] = useState<'at8' | 'at24' | 'people'>('at8'), [all, setAll] = useState(false), [hov, setHov] = useState<number | null>(null);
  const parsed = useMemo(() => cs.data && text ? parseCounts(text, cs.data) : null, [text, cs.data]);
  const rows = useMemo(() => parsed && w.data ? rank(parsed.rows, w.data, src.now ?? Date.now(), f => src.warn ? src.warn.get(f) ?? [] : null) : [], [parsed, w.data, src]);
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
  const sorted = [...rows].sort((a, b) => b[key] - a[key]), top = all ? sorted : sorted.slice(0, 12), maxV = Math.max(1, ...sorted.map(r => r[key]));
  const sum = (k: keyof Ranked) => Math.round(rows.reduce((a, r) => a + (r[k] as number), 0));
  const csv = () => download('tideover-triage.csv', ['fips,county,state,customers_out,customers,medicare_powered_equipment,est_people_dark_now,chance_dark_8h,chance_dark_24h,est_people_dark_8h,est_people_dark_24h', ...sorted.map(r => [r.county.fips, q(r.county.name), r.county.state, r.out, r.county.customers, r.county.dme, r.people.toFixed(1), r.s8?.toFixed(3) ?? '', r.s24?.toFixed(3) ?? '', r.at8.toFixed(1), r.at24.toFixed(1)].join(','))].join('\n'));
  const by = new Map(rows.map(r => [r.county.fips, r])), frac = (r: Ranked) => Math.min(1, r.out / r.county.customers) * (key === 'people' ? 1 : key === 'at8' ? r.s8 ?? 0 : r.s24 ?? 0);
  // Frame the counties that hold most of the people, so one stray county far away doesn't pull the camera out.
  const box = useMemo(() => {
    const p = [...rows].sort((a, b) => b.people - a.people).slice(0, 14).filter(r => r.people > 0).map(r => ({ q: world(r.county.lon, r.county.lat), w: Math.sqrt(r.people) })); if (!p.length) return null;
    const W = p.reduce((a, r) => a + r.w, 0), x = p.reduce((a, r) => a + r.q[0] * r.w, 0) / W, y = p.reduce((a, r) => a + r.q[1] * r.w, 0) / W, d = p.map(r => Math.hypot(r.q[0] - x, r.q[1] - y)).sort((a, b) => a - b);
    return { x, y, r: Math.max(75, d[Math.floor(d.length * .8)] ?? 0) };
  }, [rows]);
  useNight(() => box ? { cam: { x: box.x, y: box.y, dist: Math.min(5600, box.r * (phone() ? 3.6 : 4.6)), pitch: 1.25, yaw: 0 }, off: phone() ? [0, .4] : [-.46, 0], borders: true, amber: true, dark: new Map(rows.map(r => [r.county.fips, frac(r)])), dim: f => !by.has(f), outline: hov ? [hov] : [], marks: sorted.slice(0, 12).filter(r => r[key] > 0).map((r, i) => { const [x, y] = world(r.county.lon, r.county.lat); return { x, y, kind: 'ring' as const, r: 6 + 34 * Math.sqrt(r[key] / maxV), label: i < 3 ? r.county.name : undefined }; }) } : { ...wholeUS([.3, 0], 5600), borders: true }, [box, rows, key, hov]);
  if (cs.error || w.error) return <Blank title="Tonight’s outages"><Failed what="the model" error={(cs.error ?? w.error)!} /></Blank>;
  if (!cs.data || !w.data) return <Blank title="Tonight’s outages"><Loading what="counties" /></Blank>;
  const intake = <><label className="field"><span>County outage counts</span><textarea rows={5} spellCheck={false} value={text} onChange={e => edit(e.target.value)} placeholder={'Harris, TX, 742000, 9\nGalveston, TX, 118000, 9\n\nor FIPS code, customers out, hours since it began'} /></label>
      <div className="row"><button className="btn" onClick={sample} disabled={busy}>Load the Beryl example</button><button className="btn ghost" onClick={live} disabled={busy}>Use the live public feed</button>
        <label className="btn ghost filebtn">Open a CSV<input type="file" accept=".csv,.txt,.tsv" onChange={async e => { const f = e.target.files?.[0]; if (f) edit(await f.text()); e.target.value = ''; }} /></label>{text && !src.warn && <button className="btn ghost" onClick={addWarn} disabled={busy}>Add current weather warnings</button>}</div>
      {msg && <p className="notice" role="alert">{msg}</p>}{parsed && parsed.problems.length > 0 && <div className="notice"><b>{parsed.problems.length} {parsed.problems.length === 1 ? 'line' : 'lines'} skipped.</b> {parsed.problems.slice(0, 4).join(' ')}</div>}</>;
  if (!rows.length) return <Stage className="triage"><div className="panel"><h1>Who will still be dark in the morning?</h1><p className="lead">Give it tonight’s outage counts. It finds the counties where the most people on powered medical equipment are likely to be without power eight hours from now.</p>{intake}</div></Stage>;
  return <Stage className="triage ranked"><div className="panel right"><h1>{key === 'people' ? `About ${nf.format(sum('people'))} people on powered equipment are dark now` : `About ${nf.format(sum(key))} likely still dark in ${key === 'at8' ? 8 : 24} hours`}</h1>
      <p className="lead">{src.label}. {key !== 'people' && `${nf.format(sum('people'))} are dark now.`}</p>
      <div className="under"><fieldset className="seg"><legend className="vh">Rank by people dark</legend>{([['people', 'Now'], ['at8', 'In 8 hours'], ['at24', 'In 24 hours']] as const).map(([k, l]) => <label key={k}><input type="radio" name="rk" checked={key === k} onChange={() => setKey(k)} />{l}</label>)}</fieldset><button className="btn small ghost" onClick={csv}>Export CSV</button></div>
      <table className="rank"><thead><tr><th>Call first</th><th className="n">Customers out</th><th className="n">{key === 'at24' ? 'Dark in 24 h' : 'Dark in 8 h'}</th><th className="n">People</th></tr></thead>
        <tbody>{top.map(r => <tr key={r.county.fips} onPointerEnter={() => setHov(r.county.fips)} onPointerLeave={() => setHov(null)}><td><a href={'#/counties/' + r.county.fips}>{placeName(r.county)}</a></td><td className="n">{nf.format(r.out)} <small>{pct(Math.min(1, r.out / r.county.customers))}</small></td><td className="n">{r.s8 === null ? 'local' : pct(key === 'at24' ? r.s24! : r.s8)}</td><td className="n"><b>{r[key] > 0 && r[key] < 1 ? 'under 1' : nf.format(Math.round(r[key]))}</b></td></tr>)}</tbody></table>
      {sorted.length > 12 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show the top 12' : `Show all ${sorted.length} counties`}</button>}
      <details><summary>Change the counts</summary>{intake}</details>
      <p className="quiet">People means Medicare beneficiaries with electricity-dependent equipment (HHS emPOWER, 2026), assumed to have lost power at the same rate as everyone else. Where no start time is given, three hours is assumed. “Local” marks counts too small for the storm model. In 2024 and 2025, storms with over half a county out lasted longer than forecast, so read these as low.</p></div></Stage>;
}
