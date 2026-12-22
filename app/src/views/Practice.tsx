import { useMemo, useState } from 'react';
import { loadAround, loadCounties, loadReplays, loadWeights, useAsync, type Replay } from '../data';
import { forward, HORIZONS, survivalAt } from '../engine/model';
import { active, addHousehold, sampleHousehold, useStore } from '../store';
import { beginOutage } from '../live';
import { go } from '../router';
import { Blank, Failed, Loading } from '../ui/bits';
import { over, phone, Stage, useNight, wholeUS } from '../ui/Night';
import { world } from '../ui/sky';
import { compact, dur, longDate } from '../ui/format';
import { TideKey } from '../ui/TideChart';

/** Share of each surrounding county that was out at one hour of a practice storm. */
export function aroundAt(a: { fips: number[]; out: number[][] } | undefined, hour: number) {
  const m = new Map<number, number>(); a?.fips.forEach((f, i) => { const q = a.out[i][Math.min(a.out[i].length - 1, hour)]; if (q > 0) m.set(f, q / 100); }); return m;
}
export function Practice() {
  const s = useStore(), h = active(s), r = useAsync(loadReplays, []), w = useAsync(loadWeights, []), cs = useAsync(loadCounties, []), ar = useAsync(() => loadAround().catch(() => []), []), [sel, setSel] = useState<string | null>(null);
  const start = (q: Replay) => { beginOutage(h ?? addHousehold(sampleHousehold()), { practice: { id: q.id, hour: 1 } }); go('out'); };
  const spots = useMemo(() => r.data && cs.data ? r.data.map(q => { const c = cs.data!.find(z => z.fips === q.fips)!; return { q, c, xy: world(c.lon, c.lat), pk: q.v.indexOf(Math.max(...q.v)) }; }) : [], [r.data, cs.data]), cur = spots.find(q => q.q.id === sel);
  useNight(() => {
    if (cur) { const d = aroundAt(ar.data?.find(q => q.id === cur.q.id), cur.pk); d.set(cur.c.fips, Math.min(1, cur.q.v[cur.pk] / cur.c.customers)); return { ...over(cur.c, 190, .62), off: phone() ? [0, .35] : [.36, .05], dark: d, marks: [{ x: cur.xy[0], y: cur.xy[1], kind: 'place', label: cur.c.name }] }; }
    return { ...wholeUS([.38, 0], 7000), borders: true, marks: spots.map(q => ({ x: q.xy[0], y: q.xy[1], kind: 'ring' as const, r: 7 })) };
  }, [cur?.q.id, spots, ar.data]);
  if (r.error || w.error) return <Blank title="Practice"><Failed what="the storms" error={(r.error ?? w.error)!} /></Blank>;
  if (!r.data || !w.data) return <Blank title="Practice"><Loading what="storms" /></Blank>;
  return <Stage className="prac"><div className="panel">
    <h1>{cur ? cur.q.title : 'Go through a real one first'}</h1>
    {cur ? <><p className="lead">{cur.q.blurb} {compact.format(Math.max(...cur.q.v))} customers out at the worst.</p>
      <div className="row"><button className="btn" onClick={() => start(cur.q)}>Practice this one</button><button className="btn ghost" onClick={() => setSel(null)}>All storms</button></div>
      <div className="snaps">{[3, 12, 36].filter(k => k < cur.q.x.length && cur.q.elev[k]).map(k => <Snap key={k} q={cur.q} k={k} s={forward(w.data!, cur.q.x[k]).mean} />)}</div><TideKey actual /></>
      : <><p className="lead">Nine storms from 2024 and 2025, after the model’s training data ends. Live one hour by hour with your own kit, then see what really happened.</p>
        {s.outage && <p className="notice">An outage is already running. Starting a practice replaces it. <a href="#/out">Go back to it</a></p>}
        <ul className="stormlist">{spots.map(({ q }) => <li key={q.id}><button onClick={() => setSel(q.id)}><span>{q.title}</span><small>{longDate(Date.parse(q.start + ':00Z'), q.tz)}</small></button></li>)}</ul></>}</div></Stage>;
}

function Snap({ q, k, s }: { q: Replay; k: number; s: number[] }) {
  const W = 150, H = 80, x = (h: number) => (h / 120) * W, y = (p: number) => 4 + (1 - p) * (H - 8), hs = Array.from({ length: 61 }, (_, i) => i * 2);
  const act = [[0, 1], ...HORIZONS.map((h, i) => [h, q.y[k][i]])];
  return <figure><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Forecast and outcome from hour ${k}`}>
    <path className="tidefill" d={hs.map((h, i) => `${i ? 'L' : 'M'}${x(h)} ${y(survivalAt(s, h)).toFixed(1)}`).join('') + `L${W} ${y(0)}L0 ${y(0)}Z`} />
    <path className="tideline" d={hs.map((h, i) => `${i ? 'L' : 'M'}${x(h)} ${y(survivalAt(s, h)).toFixed(1)}`).join('')} />
    <path className="actual" d={act.filter(a => a[0] <= 120).map((a, i) => `${i ? 'L' : 'M'}${x(a[0])} ${y(a[1]).toFixed(1)}`).join('')} /></svg><figcaption>{dur(k)} in, next 5 days</figcaption></figure>;
}
