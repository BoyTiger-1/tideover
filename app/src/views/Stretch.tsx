import { useState } from 'react';
import { savings } from '../engine/kit';
import { updateHousehold, updateOutage } from '../store';
import { useNight } from '../tonight';
import { Art } from '../ui/art';
import { Blank, Page } from '../ui/bits';
import { Burn } from '../ui/Burn';
import { clock, dur, localHour } from '../ui/format';

/** Tonight's version of the plug board: big switches, hours gained, and the number off the battery's own display. */
export function Stretch() {
  const n = useNight(), [g, setG] = useState(n?.o.gauge?.pct ?? 100), [full, setFull] = useState(n?.o.gauge?.dedicatedFull ?? false);
  if (!n) return <Blank title="The power is on" body="This page is for making a battery last during an outage."><a className="btn" href="#/kit">See what’s plugged in</a></Blank>;
  const { raw, h, o } = n, start = o.gauge && !o.practice ? o.gauge.at : n.startedAt, src = h.sources.map(q => q.kind === 'battery' && o.gauge && !o.practice ? { ...q, chargePct: o.gauge.pct } : q), save = savings(h.devices, src, localHour(start, n.tz)), dev = (id: string, on: boolean) => updateHousehold(raw.id, { devices: raw.devices.map(d => d.id === id ? { ...d, on } : d) }), soft = raw.devices.filter(d => !d.critical), bat = raw.sources.some(q => q.kind === 'battery');
  return <Page title={n.left >= 168 ? 'Over a week left' : `${dur(n.left)} left`} lead={n.left < 168 && n.left > 0 ? `Plan on it stopping at ${clock(n.stopAt, n.tz)}. That is the sum below with a tenth taken off, to be safe.` : undefined} look={() => ({ hour: localHour(n.now, n.tz), lit: 0, home: n.left > 0 ? 'battery' : 'dark', level: Math.min(1, n.left / 10), still: true })} deps={[n.left]}>
    <section className="cols"><div className="gap"><h2>Unplug what can wait</h2>{soft.length ? <ul className="gap">{soft.map(d => { const q = save.find(z => z.id === d.id); return <li key={d.id}><label className="pack" style={{ gridTemplateColumns: '70px 1fr auto', alignItems: 'center', cursor: 'pointer', padding: '10px 18px' }}><Art k={d.kind} on={d.on} s={66} /><span><b style={{ font: '700 1.25rem var(--d)' }}>{d.name}</b><br /><small>{d.on ? q ? `unplug to gain ${dur(q.gain)}` : 'running' : 'unplugged'}</small></span><input type="checkbox" className="sw" checked={d.on} aria-label={`${d.name} plugged in`} onChange={e => dev(d.id, e.target.checked)} /></label></li>; })}</ul> : <p>Everything in the plan can’t stop, so there is nothing to unplug.</p>}<p className="quiet">Keep the fridge shut: it stays cold for about four hours. Don’t change a prescribed setting to save power unless the care team tells you to.</p></div>
      {bat && !o.practice && <div className="gap"><h2>What the battery’s display says</h2><div className="level"><i className="fill" style={{ width: `calc((100% - 12px) * ${g / 100})` }} /><strong style={{ color: g > 34 ? '#14214A' : '#fff', left: g > 34 ? 22 : `calc(${g}% + 18px)` }}>{g}%</strong><input type="range" min={0} max={100} value={g} aria-label="Battery display, percent" onChange={e => setG(+e.target.value)} /></div>
        <label className="check"><input type="checkbox" checked={full} onChange={e => setFull(e.target.checked)} />Cylinders and built-in batteries are untouched</label><div className="row"><button className="btn" onClick={() => updateOutage({ gauge: { pct: g, at: Date.now(), dedicatedFull: full } })}>Use this reading</button>{o.gauge && <button className="link" onClick={() => updateOutage({ gauge: undefined })}>Go back to our estimate</button>}</div><p className="quiet">{o.gauge ? `Last read at ${clock(o.gauge.at)}. After three hours we stop trusting it and take 10% off.` : 'The display beats our sum. Read it every hour if you can.'}</p></div>}</section>
    <section className="gap"><h2>Hour by hour</h2><Burn devices={h.devices} sources={src} startHour={localHour(start, n.tz)} from={start} tz={n.tz} open={null} onOpen={() => {}} onToggle={dev}>{() => null}</Burn></section></Page>;
}
