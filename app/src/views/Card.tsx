import { runway } from '../engine/kit';
import { active, useStore } from '../store';
import { Page, useCounty } from '../ui/bits';
import { dur, placeName } from '../ui/format';

export function Card() {
  const h = active(useStore()), { county } = useCounty(h?.fips);
  if (!h) return <Page title="Emergency card"><p className="notice">Set up a <a href="#/kit">household</a> first.</p></Page>;
  // Printed once and used at any hour, so quote the worst start time.
  const R = Math.min(...Array.from({ length: 24 }, (_, i) => runway(h.devices, h.sources, i))), leave = Math.max(0, R - h.travelMin / 60 - h.reserveH), crit = h.devices.filter(d => d.critical);
  return <div className="page cardpage"><div className="head noprint"><h1>Emergency card</h1><p className="lead">Print it, fill in anything that is missing by hand, and tape it where a neighbour or a paramedic would look.</p><button className="btn" onClick={() => print()}>Print</button></div>
    <article className="card"><header><h2>If the power is out</h2><p>{h.name}{county && `, ${placeName(county)}`}</p></header>
      {crit.length > 0 && R < 168 ? <p className="rule">Leave within <b>{dur(leave)}</b> of the power failing, unless it is back. Equipment stops after about {dur(R)}.</p> : <p className="rule">Add essential equipment to the kit to work out a leave-by time.</p>}
      <div className="cardcols"><section><h3>Must keep running</h3><ul>{crit.map(d => <li key={d.id}>{d.name}, {d.watts} W{d.tankH > 0 && `, ${d.tankH} h backup without power`}</li>)}{!crit.length && <li className="blank" />}</ul>
        <h3>Backup power</h3><ul>{h.sources.map(s => <li key={s.id}>{s.qty > 1 && `${s.qty} × `}{s.name}, {s.kind === 'battery' ? `${s.wh} Wh` : `${s.fuelH} h of fuel, outdoors only`}</li>)}{!h.sources.length && <li className="blank" />}</ul>
        <h3>Switch off first</h3><ul>{h.devices.filter(d => !d.critical).map(d => <li key={d.id}>{d.name}</li>)}</ul></section>
        <section><h3>Go to</h3><p>{h.destination || <span className="blank" />}{h.destination && `, ${h.travelMin} min`}</p><h3>Call</h3><ul><li>Emergency: <b>911</b></li>{h.contacts.map(c => <li key={c.id}>{c.role && c.role + ': '}{c.name} <b>{c.phone}</b></li>)}<li>Utility outage line: <span className="blank" /></li></ul>{h.notes && <><h3>Notes</h3><p>{h.notes}</p></>}</section></div>
      <footer>Ask your electric company to add this address to its medical-needs list. Being on the list gets you notices. It does not guarantee faster repair.</footer></article></div>;
}
