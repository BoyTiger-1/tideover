import { useState } from 'react';
import { CATALOG, runway, savings, usableWh, type Device, type Source } from '../engine/kit';
import { active, addHousehold, newHousehold, sampleHousehold, uid, updateHousehold, useStore } from '../store';
import { CountyPicker, Num, Text, useCounty } from '../ui/bits';
import { Burn } from '../ui/Burn';
import { over, Stage, useNight, wholeUS } from '../ui/Night';
import { world } from '../ui/sky';
import { dur, localHour, nf } from '../ui/format';
import type { County } from '../engine/features';

const SIZES: [string, string, number][] = [['none', 'nothing yet', 0], ['500', 'a small power station, 500 Wh', 500], ['1000', 'a power station, 1,000 Wh', 1000], ['2000', 'a big power station, 2,000 Wh', 2000], ['4000', 'two big power stations, 4,000 Wh', 4000], ['gen', 'a generator and a day of fuel', -1]];
const battery = (wh: number): Source => ({ id: uid(), kind: 'battery', name: 'Portable power station', wh, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 });
const generator = (fuelH = 8): Source => ({ id: uid(), kind: 'generator', name: 'Generator', wh: 0, qty: 1, chargePct: 100, fuelH, maxW: 2000 });
const device = (kind: string): Device => { const { group: _g, ...c } = CATALOG.find(q => q.kind === kind)!; return { ...c, id: uid(), internalH: 0, tankH: 0, on: true }; };

export function Kit({ route }: { route: string[] }) {
  const s = useStore(), h = active(s);
  return h ? <Editor key={h.id} needPlace={route[1] === 'start'} /> : <First />;
}

/** First run: one sentence with three blanks. */
function First() {
  const [c, setC] = useState<County | null>(null), [kind, setKind] = useState('o2_5'), [size, setSize] = useState('1000');
  useNight(() => c ? { ...over(c, 170), amber: true, marks: [{ x: world(c.lon, c.lat)[0], y: world(c.lon, c.lat)[1], kind: 'home', label: c.name }] } : { ...wholeUS([.38, -.02], 7000), amber: true }, [c]);
  const make = () => { const wh = SIZES.find(q => q[0] === size)![2]; addHousehold({ ...newHousehold('Home'), fips: c?.fips ?? null, devices: [device(kind)], sources: wh > 0 ? [battery(wh)] : wh < 0 ? [generator(24)] : [] }); };
  return <Stage className="first"><div className="panel"><h1>Three blanks, then you know.</h1>
    <form className="mad" onSubmit={e => { e.preventDefault(); make(); }}>
      <CountyPicker value={c} onPick={setC} label="We live in" />
      <label className="field"><span>What can’t stop is</span><span className="inp"><select value={kind} onChange={e => setKind(e.target.value)}>{CATALOG.filter(q => q.critical).map(q => <option key={q.kind} value={q.kind}>{q.name}</option>)}</select></span></label>
      <label className="field"><span>For backup we have</span><span className="inp"><select value={size} onChange={e => setSize(e.target.value)}>{SIZES.map(q => <option key={q[0]} value={q[0]}>{q[1]}</option>)}</select></span></label>
      <div className="row"><button className="btn">Show me how long it lasts</button><button type="button" className="btn ghost" onClick={() => addHousehold(sampleHousehold())}>Fill in a sample household</button></div></form>
    <p className="quiet">It stays on this device. Amber lights are homes on powered medical equipment, at each county’s real rate.</p></div></Stage>;
}

function Editor({ needPlace }: { needPlace: boolean }) {
  const s = useStore(), h = active(s)!, up = (p: Parameters<typeof updateHousehold>[1]) => updateHousehold(h.id, p);
  const { county } = useCounty(h.fips), [open, setOpen] = useState<string | null>(null), [at, setAt] = useState<'now' | 'evening' | 'morning'>('now');
  const dev = (id: string, p: Partial<Device>) => up({ devices: h.devices.map(d => d.id === id ? { ...d, ...p } : d) });
  const src = (id: string, p: Partial<Source>) => up({ sources: h.sources.map(d => d.id === id ? { ...d, ...p } : d) });
  const day0 = new Date(), hr = (x: number) => { const d = new Date(day0); d.setHours(x, 0, 0, 0); if (+d < Date.now()) d.setDate(d.getDate() + 1); return +d; };
  const from = at === 'now' ? Date.now() : at === 'evening' ? hr(22) : hr(8), hour = localHour(from), R = runway(h.devices, h.sources, hour), crit = h.devices.some(d => d.critical && d.on), save = savings(h.devices, h.sources, hour);
  useNight(() => county ? { ...over(county, 210, .5), off: [.3, .35], amber: true, marks: [{ x: world(county.lon, county.lat)[0], y: world(county.lon, county.lat)[1], kind: R > 0 ? 'home' : 'dead' }] } : { ...wholeUS([.2, 0]), amber: true }, [county, R > 0]);
  return <div className="page kit">
    <header className="kithead"><div><h1>{!crit ? 'What has to stay on?' : R >= 168 ? 'Over a week without the grid' : `${dur(R)} without the grid`}</h1>
      <p className="lead">{!crit ? 'Add the equipment nobody here can go without.' : save[0] ? `Unplugging the ${save[0].name.toLowerCase()} adds ${dur(save[0].gain)}.` : 'Every light below is a stretch of time something keeps running.'}</p>{crit && h.fips && <p className="onward"><a href="#/past">Would that have been enough last time?</a></p>}</div>
      <fieldset className="seg"><legend>If the power failed</legend>{([['now', 'now'], ['evening', 'at 10 pm'], ['morning', 'at 8 am']] as const).map(([k, l]) => <label key={k}><input type="radio" name="at" checked={at === k} onChange={() => setAt(k)} />{l}</label>)}</fieldset></header>
    {h.devices.length > 0 ? <Burn devices={h.devices} sources={h.sources} startHour={hour} from={from} open={open} onOpen={setOpen} onToggle={(id, on) => dev(id, { on })}>
      {d => <><div className="edit"><Text label="Name" value={d.name} onChange={name => dev(d.id, { name })} /><Num label="Draws" unit="W" value={d.watts} max={5000} onChange={watts => dev(d.id, { watts })} hint="the label on it has the real figure" />
        <Num label="Runs" unit="h a day" value={d.hoursPerDay} max={24} step={0.5} onChange={hoursPerDay => dev(d.id, { hoursPerDay })} />
        <label className="field"><span>At</span><span className="inp"><select value={d.when} onChange={e => dev(d.id, { when: e.target.value as Device['when'] })}><option value="any">any time</option><option value="night">night</option></select></span></label>
        <Num label="Its own battery" unit="h" value={d.internalH} max={72} step={0.5} onChange={internalH => dev(d.id, { internalH })} />
        {d.critical && <Num label="Works without power" unit="h" value={d.tankH} max={168} step={0.5} onChange={tankH => dev(d.id, { tankH })} hint="oxygen cylinders, manual backup" />}</div>
        <div className="itemfoot"><label className="check"><input type="checkbox" checked={d.critical} onChange={e => dev(d.id, { critical: e.target.checked })} />Can’t go without it</label><button className="link" onClick={() => up({ devices: h.devices.filter(q => q.id !== d.id) })}>Remove {d.name}</button></div></>}</Burn> : <p className="quiet empty">Nothing plugged in yet.</p>}
    <div className="under"><ul className="key"><li><i className="k-lamp" />essential, on the shared battery</li><li><i className="k-own" />on its own battery or cylinder</li><li><i className="k-lit" />can wait</li><li><i className="k-off" />stopped</li></ul>
      <label className="addsel"><span className="vh">Add a device</span><select aria-label="Add a device" value="" onChange={e => { if (e.target.value) { const d = device(e.target.value); up({ devices: [...h.devices, d] }); } }}><option value="">+ Add a device</option>{(['Medical', 'Household'] as const).map(g => <optgroup key={g} label={g}>{CATALOG.filter(c => c.group === g).map(c => <option key={c.kind} value={c.kind}>{c.name} ({c.watts} W)</option>)}</optgroup>)}</select></label></div>

    <section className="block"><h2>Backup power</h2>
      {h.sources.map(q => <div key={q.id} className="srcrow"><Text label="What it is" value={q.name} onChange={name => src(q.id, { name })} />
        {q.kind === 'battery' ? <><Num label="Capacity" unit="Wh" value={q.wh} max={50000} onChange={wh => src(q.id, { wh })} /><Num label="How many" value={q.qty} min={1} max={20} onChange={qty => src(q.id, { qty })} /><Num label="Usually charged to" unit="%" value={q.chargePct} max={100} onChange={chargePct => src(q.id, { chargePct })} hint={`${nf.format(Math.round(usableWh([q])))} Wh reaches the plug`} /></>
          : <><Num label="Fuel on hand lasts" unit="h" value={q.fuelH} max={168} onChange={fuelH => src(q.id, { fuelH })} /><Num label="Can supply" unit="W" value={q.maxW} max={20000} onChange={maxW => src(q.id, { maxW })} /><p className="quiet">Run it outdoors, at least 20 feet from doors and windows.</p></>}
        <button className="link" onClick={() => up({ sources: h.sources.filter(z => z.id !== q.id) })}>Remove<span className="vh"> {q.name}</span></button></div>)}
      <div className="row"><button className="btn ghost" onClick={() => up({ sources: [...h.sources, battery(1024)] })}>Add a battery</button><button className="btn ghost" onClick={() => up({ sources: [...h.sources, generator()] })}>Add a generator</button></div></section>

    <section className="block"><h2>Who and where</h2>
      {needPlace && !h.fips && <p className="notice">Add the county first. The forecast depends on it.</p>}
      <div className="cols4"><Text label="Name for this household" value={h.name} onChange={name => up({ name })} /><CountyPicker value={county} onPick={c => up({ fips: c.fips })} />
        <Text label="If you have to go, where to?" value={h.destination} onChange={destination => up({ destination })} placeholder="Somewhere with power" /><Num label="Time to get there" unit="min" value={h.travelMin} max={1440} onChange={travelMin => up({ travelMin })} />
        <Num label="Arrive with at least" unit="h to spare" value={h.reserveH} max={48} step={0.5} onChange={reserveH => up({ reserveH })} />
        <label className="field"><span>Risk you accept</span><span className="inp"><select value={h.tolerance} onChange={e => up({ tolerance: +e.target.value })}><option value={0.02}>1 in 50</option><option value={0.05}>1 in 20</option><option value={0.1}>1 in 10</option><option value={0.2}>1 in 5</option></select></span><small>chance of still being dark when the battery ends</small></label></div>
      <p><a href="#/places">See which places near you keep their lights</a></p>
      <h3>People to call</h3>
      {h.contacts.map(c => { const uc = (p: object) => up({ contacts: h.contacts.map(q => q.id === c.id ? { ...q, ...p } : q) }); return <div className="contact" key={c.id}><Text label="Role" value={c.role} onChange={role => uc({ role })} /><Text label="Name" value={c.name} onChange={name => uc({ name })} /><Text label="Phone" type="tel" value={c.phone} onChange={phone => uc({ phone })} /><button className="link" onClick={() => up({ contacts: h.contacts.filter(q => q.id !== c.id) })}>Remove<span className="vh"> {c.name}</span></button></div>; })}
      <button className="btn ghost" onClick={() => up({ contacts: [...h.contacts, { id: uid(), role: '', name: '', phone: '' }] })}>Add a contact</button>
      <label className="field"><span>Notes for whoever is helping</span><textarea rows={3} value={h.notes} onChange={e => up({ notes: e.target.value })} /></label></section>
    {crit && <div className="nextbar"><p>{h.fips ? 'Now see how this kit would have done in your county’s worst outages.' : 'Add your county to test this kit against real outages.'}</p><a className="btn" href="#/past">Test it against real outages</a><a className="btn ghost" href="#/card">Make the emergency card</a></div>}
  </div>;
}
