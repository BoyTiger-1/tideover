import { useState } from 'react';
import { endOutage } from '../store';
import { useNight } from '../tonight';
import { Art } from '../ui/art';
import { Blank, Page } from '../ui/bits';
import { clock, dur, localHour, when } from '../ui/format';
import { go } from '../router';

export function Leave() {
  const n = useNight(), [got, setGot] = useState<string[]>([]);
  if (!n) return <Blank title="The power is on" body="Choose where you would go now, while it’s easy."><a className="btn" href="#/places">Find somewhere</a></Blank>;
  const { raw, o } = n, crit = raw.devices.filter(d => d.critical && d.on), bag: [string, string][] = [...crit.map(d => [d.name, d.kind || 'box'] as [string, string]), ...(raw.cylinders?.length ? [['Oxygen cylinders, upright and strapped in', 'tank'] as [string, string]] : []), ...(raw.sources.some(q => q.kind === 'battery') ? [['The battery and its charger', 'battery'] as [string, string]] : []), ['Chargers, tubing, masks', 'router'], ['Medicines for three days', 'box'], ['Phone and the emergency card', 'phone']];
  const left = () => { const prac = !!o.practice; endOutage('left', { now: n.now, startedAt: n.startedAt, fips: n.county?.fips ?? 0, peak: Math.max(0, ...o.readings.map(r => r.out), n.view?.out ?? 0) || null, practice: n.rep?.title }); go(prac ? 'practice' : 'history'); };
  return <Page title={raw.destination ? `Go to ${raw.destination}` : 'You haven’t chosen where to go'} lead={n.level === 'go' ? 'Leave now.' : n.left >= 168 ? 'No need to leave for power. This is here if you want it.' : `Set off by ${when(n.leaveAt, n.now, n.tz)}. That allows ${dur(n.h.travelMin / 60)} to get out and get there, with ${raw.reserveH} h of backup to spare.`} look={() => ({ hour: localHour(n.now, n.tz), lit: 0, home: 'battery', still: true })}>
    <section className="gap"><h2>Pack this</h2><div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))' }}>{bag.map(([l, a]) => { const on = got.includes(l); return <button key={l} className="tile" aria-pressed={on} style={on ? { background: 'var(--goodwash)' } : undefined} onClick={() => setGot(on ? got.filter(q => q !== l) : [...got, l])}><Art k={a} /><span>{on ? 'Packed: ' : ''}{l}</span></button>; })}</div></section>
    <div className="cols"><section className="gap"><h2>Before you go</h2><ul className="gap" style={{ listStyle: 'disc', paddingLeft: 22 }}><li>Call ahead. Check they have power and a free outlet.</li><li>Tell one person you are leaving and which way.</li><li>Never drive through water, and never past a downed line.</li><li>If moving them isn’t safe, stay and call 911. Say equipment is running out.</li></ul></section>
      <section className="gap"><h2>{raw.destination ? 'If that falls through' : 'Where you could go'}</h2><p>Family or friends with power, or a hospital. For shelters that take people on medical equipment, call 211.</p><div className="row"><a className="btn ghost" href="#/places">See who keeps their lights</a><a className="btn ghost" href="tel:211">Call 211</a></div></section></div>
    <div className="row"><button className="btn big" onClick={left}>We’ve left</button><a className="btn red big" href="tel:911">Can’t travel: call 911</a><span className="quiet">Now {clock(n.now, n.tz)}</span></div></Page>;
}
