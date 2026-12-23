import { useState } from 'react';
import { burn, runway, savings, usableWh, type Device } from '../engine/kit';
import { effective, findDevices, isOxygen, readLabel } from '../engine/supply';
import { active, addHousehold, newHousehold, setUndo, updateHousehold, useStore } from '../store';
import { makeDevice } from '../kitparts';
import { Art } from '../ui/art';
import { Num, Page, Pop, Text } from '../ui/bits';
import { Burn } from '../ui/Burn';
import { Icon } from '../ui/icons';
import { Big } from '../ui/pictures';
import { clock, dur, localHour, nf } from '../ui/format';

/** Everything plugged in, plugged in. Pull a plug and the hours change. */
export function Kit() {
  const s = useStore(), h = active(s) ?? newHousehold('Home'), have = !!active(s), [open, setOpen] = useState<string | null>(null), [add, setAdd] = useState(false), [at, setAt] = useState<'now' | 'evening' | 'morning'>('now');
  const up = (p: Parameters<typeof updateHousehold>[1]) => have ? updateHousehold(h.id, p) : void addHousehold({ ...h, ...p }), dev = (id: string, p: Partial<Device>) => up({ devices: h.devices.map(d => d.id === id ? { ...d, ...p } : d) });
  const hr = (x: number) => { const d = new Date(); d.setHours(x, 0, 0, 0); if (+d < Date.now()) d.setDate(d.getDate() + 1); return +d; }, from = at === 'now' ? Date.now() : hr(at === 'evening' ? 22 : 8), hour = localHour(from), e = effective(h, s), R = runway(e.devices, e.sources, hour), crit = h.devices.some(d => d.critical && d.on), save = savings(e.devices, e.sources, hour), row = [...h.devices].sort((a, b) => Number(b.critical) - Number(a.critical)), cur = h.devices.find(d => d.id === open), B = burn(e.devices, e.sources, hour);
  return <Page title="What’s plugged in" lead="Pull a plug to see how many hours it buys. Tap a machine to put in its real figures." deps={[at, R > 0]} look={() => ({ hour, home: R > 0 || !crit ? 'grid' : 'dark' })}>
    <section><div className="wall" tabIndex={-1}><div className="wallin"><div className="shelf">
      {row.map(d => <div key={d.id} className="gear"><button onClick={() => setOpen(d.id)} aria-label={`${d.name}, ${d.watts} watts. Edit`}><Art k={d.kind || (isOxygen(d) ? 'o2' : 'box')} on={d.on} s={112} /><b>{d.name}</b><small className={d.critical ? 'ess' : ''}>{d.watts} W, {d.critical ? 'can’t stop' : 'can wait'}</small></button><Cord d={d} onToggle={() => dev(d.id, { on: !d.on })} /></div>)}
      <button className="addgear" style={row.length ? undefined : { marginBottom: 24 }} onClick={() => setAdd(true)}><Icon n="plus" s={34} />Add a device</button></div>
      <div className="station"><div className="sockets" aria-hidden>{row.map(d => <i key={d.id} />)}<i style={{ width: 130, visibility: 'hidden' }} /></div>
        <div className="lcd"><div aria-live="polite">{crit ? <><strong><Big h={R} /></strong> <span>{R >= 168 ? 'without the grid' : `until everything stops, ${at === 'now' ? 'from now' : at === 'evening' ? 'from 10 pm' : 'from 8 am'}`}</span></> : <span>Nothing here is marked “can’t stop” yet.</span>}</div><div className="cells" aria-hidden>{Array.from({ length: 16 }, (_, i) => <i key={i} className={i < Math.min(16, Math.ceil(R / 1.5)) && crit ? 'on' : ''} />)}</div></div></div></div></div>
      <div className="under" style={{ marginTop: 8 }}><fieldset className="seg"><legend>If the power failed</legend>{([['now', 'now'], ['evening', 'at 10 pm'], ['morning', 'at 8 am']] as const).map(([k, l]) => <label key={k}><input type="radio" name="at" checked={at === k} onChange={() => setAt(k)} />{l}</label>)}</fieldset><a className="btn ghost small" href="#/supply">Battery and oxygen</a></div></section>
    {crit && <div className="cols w"><section className="gap"><h2>{R >= 168 ? 'Nothing runs out within a week' : R > 0 ? `Everything stops at ${clock(from + R * 36e5)}` : 'There is nothing to run it on yet'}</h2>
      <Burn devices={e.devices} sources={e.sources} startHour={hour} from={from} open={null} onOpen={setOpen} onToggle={(id, on) => dev(id, { on })}>{() => null}</Burn>
      <ul className="key"><li><i />can’t stop, on the battery</li><li><i className="k-own" />on its own battery or a cylinder</li><li><i className="k-lit" />can wait</li><li><i className="k-off" />stopped</li></ul></section>
      <section className="gap"><h2>What each plug costs you</h2>{save.length ? <ul className="todo">{save.map(q => <li key={q.id}><a href="#/kit" onClick={ev => { ev.preventDefault(); dev(q.id, { on: false }); }}><Art k={h.devices.find(d => d.id === q.id)!.kind} s={36} /><span><b>{q.name}</b><small>unplug it and gain {dur(q.gain)}</small></span><Icon n="plug" /></a></li>)}</ul> : <p>{h.devices.some(d => !d.on) ? 'Everything that can wait is unplugged. This is as long as it lasts.' : 'Only the things that can’t stop are plugged in, or the battery is big enough not to mind.'}</p>}
        <p className="quiet">{nf.format(Math.round(usableWh(e.sources)))} Wh reaches the plugs{B.generatorH > 0 && `, after ${dur(B.generatorH)} of generator`}. Typical wattages come from a public calculator. Yours may draw more, so read the label.</p></section></div>}
    {cur && <Edit d={cur} oxygen={!!h.cylinders?.length && isOxygen(cur)} onClose={() => setOpen(null)} up={p => dev(cur.id, p)} remove={() => { setOpen(null); setUndo(`${cur.name} removed`, q => ({ ...q, households: q.households.map(z => z.id === h.id ? { ...z, devices: z.devices.filter(x => x.id !== cur.id) } : z) })); }} />}
    {add && <Add onClose={() => setAdd(false)} onPick={k => { up({ devices: [...h.devices, makeDevice(k)] }); setAdd(false); }} />}
  </Page>;
}

function Cord({ d, onToggle }: { d: Device; onToggle: () => void }) {
  return <button className="cord" role="switch" aria-checked={d.on} aria-label={`${d.name} plugged in`} title={d.on ? 'Pull the plug' : 'Plug it back in'} onClick={onToggle}><svg viewBox="0 0 120 128" aria-hidden><path className="wire" d={d.on ? 'M60 0C60 26 34 34 44 58S60 78 60 98' : 'M60 0C60 22 24 26 40 44S76 30 80 48'} /><g className="pl"><rect x={46} y={94} width={28} height={26} rx={7} fill={d.critical ? '#E5533D' : '#F4F7FC'} stroke="#14214A" strokeWidth={3} /><path d="M54 121v13M66 121v13" stroke="#8fa0bd" strokeWidth={5} style={{ stroke: '#8fa0bd' }} /></g></svg></button>;
}

function Add({ onClose, onPick }: { onClose: () => void; onPick: (k: string) => void }) {
  const [q, setQ] = useState(''), hits = findDevices(q);
  return <Pop title="Add a device" onClose={onClose}><Text label="Search by name, or by what it does" value={q} onChange={setQ} placeholder="oxygen, sleep apnea, tube feeding, insulin fridge…" />
    <div className="found">{hits.map(c => <button key={c.kind} onClick={() => onPick(c.kind)}><Art k={c.kind} /><span><b>{c.name}</b><small>typically {c.watts} W, {c.hoursPerDay === 24 ? 'all day' : `${c.hoursPerDay} h a day`}</small></span><Icon n="plus" /></button>)}{!hits.length && <p>Nothing by that name. Pick something close, then rename it and copy the figure off its label.</p>}</div>
    <p className="quiet">“Typically” means a published average for that kind of machine, from the University of Colorado Denver’s backup power calculator. The label on yours is the one to trust.</p></Pop>;
}

function Edit({ d, up, remove, onClose, oxygen }: { d: Device; up: (p: Partial<Device>) => void; remove: () => void; onClose: () => void; oxygen: boolean }) {
  const [raw, setRaw] = useState(''), L = readLabel(raw);
  return <Pop title={d.name} onClose={onClose}>
    <section className="gap"><h3>Read its label</h3><div className="plate" aria-hidden>MODEL AC-5 &nbsp; SN 0042917<br />INPUT <mark>120V~ 60Hz 2.9A</mark> &nbsp; IP21<br />CLASS II &nbsp; TYPE BF</div><p>Look on the back or underneath for a line like the yellow one, with a <b>W</b>, or a <b>V</b> and an <b>A</b>. Type it as it is printed.</p>
      <Text label="What the label says" value={raw} onChange={setRaw} placeholder="120V 2.9A" />
      {raw && (L ? <div className="notice row" style={{ justifyContent: 'space-between' }}><span><b style={{ font: '800 1.5rem var(--d)' }}>{L.watts} W</b> at most ({L.how}). {L.watts < d.watts * .5 ? 'That is well under the typical figure. Check you copied the input line.' : 'Labels show the maximum, so this errs towards leaving sooner.'}</span><button className="btn small" onClick={() => { up({ watts: L.watts }); setRaw(''); }}>Use {L.watts} W</button></div> : <p className="quiet">Keep going: it needs watts, or volts and amps.</p>)}</section>
    <div className="edit"><Text label="Name" value={d.name} onChange={name => up({ name })} /><Num label="Draws" unit="W" value={d.watts} max={5000} onChange={watts => up({ watts })} /><Num label="Runs" unit="h a day" value={d.hoursPerDay} max={24} step={.5} onChange={hoursPerDay => up({ hoursPerDay })} />
      <label className="field"><span>At</span><span className="inp"><select value={d.when} onChange={e => up({ when: e.target.value as Device['when'] })}><option value="any">any time</option><option value="night">night</option></select></span></label>
      <Num label="Its own built-in battery" unit="h" value={d.internalH} max={72} step={.5} onChange={internalH => up({ internalH })} />{d.critical && (oxygen ? <p className="quiet">Your cylinders are counted from <a href="#/supply">Battery and oxygen</a>.</p> : <Num label="Works without power" unit="h" value={d.tankH} max={168} step={.5} onChange={tankH => up({ tankH })} hint="cylinders or a manual backup" />)}</div>
    <label className="check"><input type="checkbox" className="sw" checked={d.critical} onChange={e => up({ critical: e.target.checked })} />Someone can’t go without it</label>
    <div className="row"><button className="btn" onClick={onClose}>Done</button><button className="link" onClick={remove}>Remove it</button></div></Pop>;
}
