import { setUndo, set, active, useStore } from '../store';
import { lastTest } from '../engine/supply';
import { survivalAt } from '../engine/model';
import { Blank, Page } from '../ui/bits';
import { MiniNight } from '../ui/pictures';
import { download } from '../ui/download';
import { dur, localHour, longDate, nf, pct } from '../ui/format';
import { mmss } from './Drill';

/** Everything this household has been through, and what it wrote down about it. */
export function History() {
  const s = useStore(), h = active(s), log = s.log, dr = (s.drills ?? []).filter(d => d.householdId === h?.id).slice(-7), top = Math.max(1, ...dr.map(d => d.total)), tests = (s.tests ?? []).filter(t => t.householdId === h?.id);
  const csv = () => download('tideover-log.csv', ['household,started,ended,hours,ended_by,peak_customers_out,first_forecast_median_h,practice,note', ...log.map(e => [e.householdName, new Date(e.startedAt).toISOString(), new Date(e.endedAt).toISOString(), ((e.endedAt - e.startedAt) / 36e5).toFixed(1), e.ended, e.peak ?? '', e.forecast?.median?.toFixed(1) ?? '', e.practice ?? '', e.note].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n'));
  if (!log.length && !dr.length && !tests.length) return <Blank title="Nothing has happened yet" body="Outages, drills and battery tests are kept here, so next time you know what worked."><a className="btn" href="#/practice">Run a drill</a><a className="btn ghost" href="#/past">See your county’s worst nights</a></Blank>;
  return <Page title="What you’ve been through" lead="What was forecast, what happened, and what to do differently." look={() => ({ hour: 18.3 })}>
    {(dr.length > 0 || tests.length > 0) && <div className="cols">{dr.length > 0 && <section className="gap"><h2>Drills</h2><ul className="bars">{dr.map((d, i) => <li key={d.id}><b>{mmss(d.total)}</b><i style={{ height: Math.round(d.total / top * 110), background: i === dr.length - 1 ? 'var(--sun)' : 'var(--soft2)' }} />{new Date(d.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</li>)}</ul><p className="quiet">Start to front door. Your leave-by time allows for the last one.</p></section>}
      {tests.length > 0 && <section className="gap"><h2>Batteries</h2><ul className="todo">{h!.sources.filter(q => q.kind === 'battery').map(q => { const t = lastTest(s, q.id); return <li key={q.id} style={{ padding: '12px 0' }}><b style={{ font: '700 1.125rem var(--d)' }}>{q.name}</b><small>{t ? `${Math.round(t.share * 100)}% of its label on ${longDate(t.at)}` : 'not tested yet'}</small></li>; })}</ul><p><a href="#/supply">Test one now</a></p></section>}</div>}
    <section><div className="under"><h2>Outages</h2>{log.length > 0 && <button className="btn small ghost" onClick={csv}>Export CSV</button>}</div>{!log.length && <p className="quiet" style={{ marginTop: 10 }}>None logged. When one ends, it is kept here next to the first forecast you were given.</p>}
      <ul style={{ marginTop: 20 }}>{log.map(e => { const d = (e.endedAt - e.startedAt) / 36e5, f = e.forecast, from = f ? (e.endedAt - f.at) / 36e5 : 0; return <li key={e.id} className="entry cols" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))', gap: 26 }}><div className="nightcard" style={{ cursor: 'default' }}><span className="pic"><MiniNight hour={localHour(e.startedAt)} lit={.25} storm={.5} mine={e.ended === 'power'} /></span></div><div className="gap"><div><h3 style={{ fontSize: '1.5rem' }}>{longDate(e.startedAt)}</h3><p>{e.practice ? `Practice: ${e.practice}. ` : ''}{e.ended === 'power' ? `Dark for ${dur(d)}` : `Left after ${dur(d)}`}{e.peak ? `, ${nf.format(e.peak)} customers out in the county at most` : ''}.</p></div>
        {f && from >= 0 && <p className="quiet">First forecast: half of homes back within {f.median === null ? 'over 7 days' : dur(f.median)}. It gave a {pct(survivalAt(f.curve, from))} chance of being out this long or longer.</p>}
        <label className="field"><span>What to do differently</span><textarea rows={2} value={e.note} onChange={v => set(z => ({ ...z, log: z.log.map(q => q.id === e.id ? { ...q, note: v.target.value } : q) }))} /></label><button className="link" style={{ justifySelf: 'start' }} onClick={() => setUndo('Entry deleted', z => ({ ...z, log: z.log.filter(q => q.id !== e.id) }))}>Delete this entry</button></div></li>; })}</ul></section></Page>;
}
