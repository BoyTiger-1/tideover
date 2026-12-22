import { set, useStore } from '../store';
import { Blank } from '../ui/bits';
import { useNight, wholeUS } from '../ui/Night';
import { dur, longDate, nf } from '../ui/format';
import { survivalAt } from '../engine/model';
import { pct } from '../ui/format';
import { download } from './Triage';

export function Log() {
  const { log } = useStore();
  useNight(() => ({ ...wholeUS([.2, .4]), amber: true }), []);
  const csv = () => download('tideover-log.csv', ['household,started,ended,hours,ended_by,peak_customers_out,first_forecast_median_h,practice,note', ...log.map(e => [e.householdName, new Date(e.startedAt).toISOString(), new Date(e.endedAt).toISOString(), ((e.endedAt - e.startedAt) / 3600e3).toFixed(1), e.ended, e.peak ?? '', e.forecast?.median?.toFixed(1) ?? '', e.practice ?? '', e.note].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n'));
  if (!log.length) return <Blank title="No outages yet" body="When one ends, it is kept here next to the first forecast you were given, so you can see how good it was."><a className="btn" href="#/practice">Practice with a real storm</a></Blank>;
  return <div className="page"><div className="head"><h1>What was forecast, and what happened</h1></div><div className="row"><button className="btn ghost" onClick={csv}>Export CSV</button></div>
    <ul className="loglist">{log.map(e => { const h = (e.endedAt - e.startedAt) / 3600e3, f = e.forecast, from = f ? (e.endedAt - f.at) / 3600e3 : 0; return <li key={e.id}><h2>{longDate(e.startedAt)}</h2><p>{e.householdName}{e.practice && `, practice: ${e.practice}`}. {e.ended === 'power' ? `Dark for ${dur(h)}` : `Left after ${dur(h)}`}{e.peak ? `, ${nf.format(e.peak)} customers out in the county at most` : ''}.</p>
      <div className="logbar" aria-hidden>{Array.from({ length: 48 }, (_, i) => { const t = (i + .5) * Math.max(6, h * 1.4) / 48; return <i key={i} className={t < h ? '' : 'lit'} style={f ? { opacity: .35 + .65 * survivalAt(f.curve, t) } : undefined} />; })}</div>
      {f && from >= 0 && <p className="quiet">First forecast: half of homes back within {f.median === null ? 'over 7 days' : dur(f.median)}. It gave a {pct(survivalAt(f.curve, from))} chance of being out this long or longer.</p>}
      <label className="field"><span>What to do differently</span><textarea rows={2} value={e.note} onChange={v => set(s => ({ ...s, log: s.log.map(q => q.id === e.id ? { ...q, note: v.target.value } : q) }))} /></label><button className="link" onClick={() => set(s => ({ ...s, log: s.log.filter(q => q.id !== e.id) }))}>Delete this entry</button></li>; })}</ul></div>;
}
