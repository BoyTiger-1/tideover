import { useState } from 'react';
import { CATALOG, runway, savings, usableWh, type Device, type Source } from '../engine/kit';
import { active, addHousehold, newHousehold, sampleHousehold, uid, updateHousehold, useStore } from '../store';
import { CountyPicker, Num, Page, Text, useCounty } from '../ui/bits';
import { dur, localHour, nf } from '../ui/format';

export function Kit({ route }: { route: string[] }) {
  const s = useStore(), h = active(s);
  if (!h) return <Page title="Set up a household" lead="Who lives there, what they plug in, and what you have for backup. It takes about three minutes and stays on this device.">
    <div className="row"><button className="btn" onClick={() => addHousehold(newHousehold('Home'))}>Start with a blank kit</button><button className="btn ghost" onClick={() => addHousehold(sampleHousehold())}>Fill in a sample household</button></div></Page>;
  return <Editor key={h.id} needPlace={route[1] === 'start'} />;
}

function Editor({ needPlace }: { needPlace: boolean }) {
  const s = useStore(), h = active(s)!, up = (p: Parameters<typeof updateHousehold>[1]) => updateHousehold(h.id, p);
  const { county } = useCounty(h.fips), [adding, setAdding] = useState('');
  const dev = (id: string, p: Partial<Device>) => up({ devices: h.devices.map(d => d.id === id ? { ...d, ...p } : d) });
  const src = (id: string, p: Partial<Source>) => up({ sources: h.sources.map(d => d.id === id ? { ...d, ...p } : d) });
  const hour = localHour(Date.now()), R = runway(h.devices, h.sources, hour), save = savings(h.devices, h.sources, hour), crit = h.devices.some(d => d.critical && d.on);
  const add = (kind: string) => { const c = CATALOG.find(q => q.kind === kind); if (!c) return; const { group: _g, ...rest } = c; up({ devices: [...h.devices, { ...rest, id: uid(), internalH: 0, tankH: 0, on: true }] }); setAdding(''); };
  return <Page title={h.name || 'This household'} lead="Everything here is saved on this device only.">
    {needPlace && !h.fips && <p className="notice">Tell us the county first. The forecast depends on it.</p>}
    <div className="kitgrid">
      <div>
        <section className="block"><h2>Place</h2><div className="cols2"><Text label="Name for this household" value={h.name} onChange={name => up({ name })} /><CountyPicker value={county} onPick={c => up({ fips: c.fips })} /></div></section>
        <section className="block"><h2>What has to stay on</h2>
          <p className="quiet">Starting wattages are typical figures. The label on the machine, or its supplier, will give you the real one.</p>
          {h.devices.map(d => <fieldset key={d.id} className={d.critical ? 'item crit' : 'item'}><legend><input aria-label="Device name" value={d.name} onChange={e => dev(d.id, { name: e.target.value })} /></legend>
            <Num label="Draws" unit="W" value={d.watts} max={5000} onChange={watts => dev(d.id, { watts })} />
            <Num label="Runs" unit="h a day" value={d.hoursPerDay} max={24} step={0.5} onChange={hoursPerDay => dev(d.id, { hoursPerDay })} />
            <label className="field"><span>At</span><span className="inp"><select value={d.when} onChange={e => dev(d.id, { when: e.target.value as Device['when'] })}><option value="any">any time</option><option value="night">night</option></select></span></label>
            <Num label="Own battery" unit="h" value={d.internalH} max={72} step={0.5} onChange={internalH => dev(d.id, { internalH })} />
            {d.critical && <Num label="Works without power" unit="h" value={d.tankH} max={168} step={0.5} onChange={tankH => dev(d.id, { tankH })} hint="cylinders, manual backup" />}
            <div className="itemfoot"><label className="check"><input type="checkbox" checked={d.critical} onChange={e => dev(d.id, { critical: e.target.checked })} />Can’t go without it</label>
              <button className="link" onClick={() => up({ devices: h.devices.filter(q => q.id !== d.id) })}>Remove<span className="vh"> {d.name}</span></button></div>
          </fieldset>)}
          <label className="field addsel"><span>Add a device</span><span className="inp"><select value={adding} onChange={e => add(e.target.value)}><option value="">Choose…</option>{(['Medical', 'Household'] as const).map(g => <optgroup key={g} label={g}>{CATALOG.filter(c => c.group === g).map(c => <option key={c.kind} value={c.kind}>{c.name} ({c.watts} W)</option>)}</optgroup>)}</select></span></label>
        </section>
        <section className="block"><h2>Backup power</h2>
          {h.sources.map(q => <fieldset key={q.id} className="item"><legend><input aria-label="Source name" value={q.name} onChange={e => src(q.id, { name: e.target.value })} /></legend>
            {q.kind === 'battery' ? <><Num label="Capacity" unit="Wh" value={q.wh} max={50000} onChange={wh => src(q.id, { wh })} /><Num label="How many" value={q.qty} min={1} max={20} onChange={qty => src(q.id, { qty })} /><Num label="Usually charged to" unit="%" value={q.chargePct} max={100} onChange={chargePct => src(q.id, { chargePct })} /></>
              : <><Num label="Fuel on hand lasts" unit="h" value={q.fuelH} max={168} onChange={fuelH => src(q.id, { fuelH })} /><Num label="Can supply" unit="W" value={q.maxW} max={20000} onChange={maxW => src(q.id, { maxW })} /></>}
            <div className="itemfoot"><span className="quiet">{q.kind === 'battery' ? `${nf.format(Math.round(usableWh([q])))} Wh reach the plug after inverter losses` : 'Run it outdoors, at least 20 feet from doors and windows'}</span><button className="link" onClick={() => up({ sources: h.sources.filter(z => z.id !== q.id) })}>Remove<span className="vh"> {q.name}</span></button></div>
          </fieldset>)}
          <div className="row"><button className="btn ghost" onClick={() => up({ sources: [...h.sources, { id: uid(), kind: 'battery', name: 'Portable power station', wh: 1024, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 }] })}>Add a battery</button>
            <button className="btn ghost" onClick={() => up({ sources: [...h.sources, { id: uid(), kind: 'generator', name: 'Generator', wh: 0, qty: 1, chargePct: 100, fuelH: 8, maxW: 2000 }] })}>Add a generator</button></div>
        </section>
        <section className="block"><h2>If you have to go</h2>
          <div className="cols2"><Text label="Where to" value={h.destination} onChange={destination => up({ destination })} placeholder="Somewhere with power" />
            <Num label="Time to get there" unit="min" value={h.travelMin} max={1440} onChange={travelMin => up({ travelMin })} />
            <Num label="Arrive with at least" unit="h to spare" value={h.reserveH} max={48} step={0.5} onChange={reserveH => up({ reserveH })} />
            <label className="field"><span>Risk you accept</span><span className="inp"><select value={h.tolerance} onChange={e => up({ tolerance: +e.target.value })}><option value={0.02}>1 in 50</option><option value={0.05}>1 in 20</option><option value={0.1}>1 in 10</option><option value={0.2}>1 in 5</option></select></span><small>chance of still being dark when the battery ends</small></label></div>
          <h3>People to call</h3>
          {h.contacts.map(c => { const uc = (p: object) => up({ contacts: h.contacts.map(q => q.id === c.id ? { ...q, ...p } : q) }); return <div className="contact" key={c.id}><Text label="Role" value={c.role} onChange={role => uc({ role })} /><Text label="Name" value={c.name} onChange={name => uc({ name })} /><Text label="Phone" type="tel" value={c.phone} onChange={phone => uc({ phone })} /><button className="link" onClick={() => up({ contacts: h.contacts.filter(q => q.id !== c.id) })}>Remove<span className="vh"> {c.name}</span></button></div>; })}
          <button className="btn ghost" onClick={() => up({ contacts: [...h.contacts, { id: uid(), role: '', name: '', phone: '' }] })}>Add a contact</button>
          <label className="field"><span>Notes for whoever is helping</span><textarea rows={3} value={h.notes} onChange={e => up({ notes: e.target.value })} /></label>
        </section>
      </div>
      <aside className="runcard" aria-live="polite">
        <h2>{crit ? 'If the power went out now' : 'Nothing marked as essential yet'}</h2>
        {crit ? <><p className="big">{dur(R)}</p><p>before something you can’t go without stops.</p>
          {save.length > 0 && <><h3>Switching off buys time</h3><ul className="gains">{save.map(g => <li key={g.id}><span>{g.name}</span><b>+{dur(g.gain)}</b></li>)}</ul></>}
          <a className="btn" href="#/past">Test it against real outages</a></> : <p>Add the equipment that has to keep running and tick “Can’t go without it”.</p>}
      </aside>
    </div>
  </Page>;
}
