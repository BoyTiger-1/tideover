import { useState } from 'react';
import { loadCounties, loadReplays, loadWeights, useAsync, type Replay } from '../data';
import { forward, HORIZONS, survivalAt } from '../engine/model';
import { active, addHousehold, sampleHousehold, useStore } from '../store';
import { beginOutage } from '../live';
import { go } from '../router';
import { Failed, Loading, Page, Pop } from '../ui/bits';
import { MiniNight } from '../ui/pictures';
import { TideKey } from '../ui/TideChart';
import { compact, dur, localHour, longDate } from '../ui/format';
import { mmss } from './Drill';

export function Practice() {
  const s = useStore(), h = active(s), r = useAsync(loadReplays, []), w = useAsync(loadWeights, []), cs = useAsync(loadCounties, []), [sel, setSel] = useState<Replay | null>(null), last = (s.drills ?? []).filter(d => d.householdId === h?.id).at(-1);
  const start = (q: Replay) => { beginOutage(h ?? addHousehold(sampleHousehold()), { practice: { id: q.id, hour: 1 } }); go(''); };
  return <Page title="Practice before you need it" lead="Two ways: time your own household, or live through a real storm with your own kit." look={() => ({ hour: 19.9 })}>
    <section className="cols" style={{ alignItems: 'center' }}><div className="nightcard" style={{ cursor: 'default' }}><span className="pic" style={{ aspectRatio: '5/2.900', borderRadius: 32 }}><MiniNight hour={21.500} lit={0} mine /></span></div>
      <div className="gap"><h2 style={{ fontSize: 'clamp(1.75rem,1.3rem + 1.8vw,2.75rem)' }}>The five-minute drill</h2><p>Lights off, clock on. Find the flashlight, move the battery, pack the bag, get to the door. The minutes it takes come off your leave-by time, so the app stops assuming you can leave instantly.</p><div className="row"><a className="btn big" href="#/drill">Start the drill</a>{last && <span>Last time: <b>{mmss(last.total)}</b></span>}</div></div></section>
    <section className="gap"><h2>Or live through a real one</h2><p>Nine storms from 2024 and 2025, hour by hour. The forecast model had never seen them, and you can check it against what happened.</p>
      {r.error ? <Failed what="the storms" error={r.error} /> : !r.data || !cs.data ? <Loading what="storms" /> : <div className="strip" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,240px),1fr))' }}>{r.data.map(q => { const k = q.v.indexOf(Math.max(...q.v)), c = cs.data!.find(z => z.fips === q.fips)!, t = Date.parse(q.start + ':00Z') + k * 36e5; return <button key={q.id} className="nightcard" onClick={() => setSel(q)}><span className="pic"><MiniNight hour={localHour(t, q.tz)} lit={1 - Math.min(1, q.v[k] / c.customers)} storm={.8} /></span><span><b>{q.title}</b><small>{longDate(t, q.tz)}, {compact.format(q.v[k])} customers dark</small></span></button>; })}</div>}</section>
    {sel && <Pop title={sel.title} onClose={() => setSel(null)}><p>{sel.blurb}</p>{w.data && <div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 18 }}>{[3, 12, 36].filter(k => k < sel.x.length && sel.elev[k]).map(k => <Snap key={k} q={sel} k={k} s={forward(w.data!, sel.x[k]).mean} />)}</div>}<TideKey actual />
      {s.outage && <p className="notice bad">An outage is already running. Practicing replaces it.</p>}<button className="btn" onClick={() => start(sel)}>Practice this storm</button></Pop>}
  </Page>;
}
/** The forecast at one hour of a past storm against what followed. */
function Snap({ q, k, s }: { q: Replay; k: number; s: number[] }) {
  const W = 200, H = 100, x = (h: number) => (h / 120) * W, y = (p: number) => 4 + (1 - p) * (H - 8), hs = Array.from({ length: 61 }, (_, i) => i * 2), act = [[0, 1], ...HORIZONS.map((h, i) => [h, q.y[k][i]])];
  return <figure><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Forecast and outcome from hour ${k}`}><path className="tidefill" d={hs.map((h, i) => `${i ? 'L' : 'M'}${x(h)} ${y(survivalAt(s, h)).toFixed(1)}`).join('') + `L${W} ${y(0)}L0 ${y(0)}Z`} /><path className="tideline" d={hs.map((h, i) => `${i ? 'L' : 'M'}${x(h)} ${y(survivalAt(s, h)).toFixed(1)}`).join('')} /><path className="actual" d={act.filter(a => a[0] <= 120).map((a, i) => `${i ? 'L' : 'M'}${x(a[0])} ${y(a[1]).toFixed(1)}`).join('')} /></svg><figcaption className="quiet">{dur(k)} in, next 5 days</figcaption></figure>;
}
