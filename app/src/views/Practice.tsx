import { loadReplays, loadWeights, useAsync, type Replay } from '../data';
import { forward, HORIZONS, survivalAt } from '../engine/model';
import { active, addHousehold, sampleHousehold, useStore } from '../store';
import { beginOutage } from '../live';
import { go } from '../router';
import { Failed, Loading, Page } from '../ui/bits';
import { compact, dur } from '../ui/format';
import { TideKey } from '../ui/TideChart';

export function Practice() {
  const s = useStore(), h = active(s), r = useAsync(loadReplays, []), w = useAsync(loadWeights, []);
  const start = (q: Replay) => { beginOutage(h ?? addHousehold(sampleHousehold()), { practice: { id: q.id, hour: 1 } }); go('out'); };
  if (r.error || w.error) return <Page title="Practice"><Failed what="the storms" error={(r.error ?? w.error)!} /></Page>;
  if (!r.data || !w.data) return <Page title="Practice"><Loading what="storms" /></Page>;
  return <Page wide title="Practice with a storm that already happened" lead="These all come from 2024 and 2025, after the model’s training data ends. Pick one, live through it hour by hour with your own kit, and check the forecast against what really happened.">
    {s.outage && <p className="notice">An outage is already running. Starting a practice replaces it. <a href="#/out">Go back to it</a></p>}
    <TideKey actual />
    <div className="storms">{r.data.map(q => { const pk = Math.max(...q.v); return <article key={q.id} className="storm"><div><h2>{q.title}</h2><p>{q.blurb} {compact.format(pk)} customers out at the worst.</p><button className="btn small" onClick={() => start(q)}>Practice this one</button></div>
      <div className="snaps">{[3, 12, 36].filter(k => k < q.x.length && q.elev[k]).map(k => <Snap key={k} q={q} k={k} s={forward(w.data!, q.x[k]).mean} />)}</div></article>; })}</div>
  </Page>;
}

function Snap({ q, k, s }: { q: Replay; k: number; s: number[] }) {
  const W = 150, H = 80, x = (h: number) => (h / 120) * W, y = (p: number) => 4 + (1 - p) * (H - 8), hs = Array.from({ length: 61 }, (_, i) => i * 2);
  const act = [[0, 1], ...HORIZONS.map((h, i) => [h, q.y[k][i]])];
  return <figure><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Forecast and outcome from hour ${k}`}>
    <path className="tidefill" d={hs.map((h, i) => `${i ? 'L' : 'M'}${x(h)} ${y(survivalAt(s, h)).toFixed(1)}`).join('') + `L${W} ${y(0)}L0 ${y(0)}Z`} />
    <path className="tideline" d={hs.map((h, i) => `${i ? 'L' : 'M'}${x(h)} ${y(survivalAt(s, h)).toFixed(1)}`).join('')} />
    <path className="actual" d={act.filter(a => a[0] <= 120).map((a, i) => `${i ? 'L' : 'M'}${x(a[0])} ${y(a[1]).toFixed(1)}`).join('')} /></svg><figcaption>{dur(k)} in, next 5 days</figcaption></figure>;
}
