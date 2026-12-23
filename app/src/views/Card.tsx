import { useEffect, useMemo, useState } from 'react';
import { renderSVG } from 'uqr';
import { MARGIN } from '../engine/decide';
import { runway } from '../engine/kit';
import { pack } from '../engine/share';
import { active, useStore, type Household } from '../store';
import { Blank, useCounty } from '../ui/bits';
import { over, useNight } from '../ui/Night';
import { dur, placeName } from '../ui/format';

const site = () => location.href.split('#')[0];
export function Card() {
  const s = useStore(), h = active(s), { county } = useCounty(h?.fips), [phones, setPhones] = useState(true), [code, setCode] = useState(''), [msg, setMsg] = useState('');
  useEffect(() => { if (h) pack(h, s.outage, Date.now(), phones).then(setCode, () => setCode('')); }, [h, s.outage, phones]);
  useNight(() => county ? { ...over(county, 240, .5), off: [-.5, -.55], amber: true } : null, [county]);
  const link = code && `${site()}#/plan/${code}`, qr = useMemo(() => { try { return link ? renderSVG(link, { border: 1 }) : ''; } catch { return ''; } }, [link]);
  if (!h) return <Blank title="One page for the fridge, one link for a phone" body="Set up a household and we make both: a card anyone can follow, and a link that shows the plan with a live countdown."><a className="btn" href="#/kit">Set up my home</a></Blank>;
  const send = async () => { try { if (navigator.share) await navigator.share({ title: 'Tideover plan for ' + (h.name || 'home'), url: link }); else { await navigator.clipboard.writeText(link); setMsg('Link copied.'); } } catch (e) { if ((e as Error).name !== 'AbortError') setMsg('Copying was blocked. Select the link below and copy it.'); } };
  return <div className="page cardpage"><div className="head noprint"><h1>Give the plan to someone</h1>
      <p className="lead">The link holds the whole plan{s.outage && !s.outage.practice ? ', and tonight’s outage' : ''}. Whoever opens it sees what is running, when it stops, who to call and where to go. Nothing is uploaded: the plan is inside the link itself.</p>
      <div className="row"><button className="btn" onClick={send} disabled={!link}>Send or copy the link</button><button className="btn ghost" onClick={() => print()}>Print the card</button>{link && <a className="btn ghost" href={'#/plan/' + code}>See what they see</a>}</div>
      <label className="check"><input type="checkbox" checked={phones} onChange={e => setPhones(e.target.checked)} />Include phone numbers in the link</label>
      {msg && <p className="notice" role="status">{msg}</p>}{msg.startsWith('Copying') && <textarea readOnly rows={3} value={link} aria-label="Plan link" onFocus={e => e.target.select()} />}
      <p className="quiet">Anyone with the link can read it, so send it only to people you trust. It is a snapshot. If the kit changes, send it again.</p></div>
    <Paper h={h} place={county ? placeName(county) : ''} qr={qr} /></div>;
}

export function Paper({ h, place, qr }: { h: Household; place: string; qr: string }) {
  // Printed once and used at any hour, so quote the worst start time.
  const R = Math.min(...Array.from({ length: 24 }, (_, i) => runway(h.devices, h.sources, i))), leave = Math.max(0, R * MARGIN - h.travelMin / 60 - h.reserveH), crit = h.devices.filter(d => d.critical);
  return <article className="card"><header><div><h2>If the power is out</h2><p>{h.name}{place && `, ${place}`}</p></div>{qr && <figure><div dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="QR code that opens this plan" /><figcaption>Scan for the live plan</figcaption></figure>}</header>
      {crit.length > 0 && R < 168 ? <p className="rule">Leave within <b>{dur(leave)}</b> of the power failing, unless it is back. Equipment is worked out to stop after {dur(R)}, and 10% is taken off to be safe.</p> : <p className="rule">Add essential equipment to the kit to work out a leave-by time.</p>}
      <div className="cardcols"><section><h3>Must keep running</h3><ul>{crit.map(d => <li key={d.id}>{d.name}, {d.watts} W{d.tankH > 0 && `, ${d.tankH} h backup without power`}</li>)}{!crit.length && <li className="blank" />}</ul>
        <h3>Backup power</h3><ul>{h.sources.map(s => <li key={s.id}>{s.qty > 1 && `${s.qty} × `}{s.name}, {s.kind === 'battery' ? `${s.wh} Wh` : `${s.fuelH} h of fuel, outdoors only`}</li>)}{!h.sources.length && <li className="blank" />}</ul>
        <h3>Switch off first</h3><ul>{h.devices.filter(d => !d.critical).map(d => <li key={d.id}>{d.name}</li>)}</ul></section>
        <section><h3>Go to</h3><p>{h.destination || <span className="blank" />}{h.destination && `, ${h.travelMin} min`}</p><h3>Call</h3><ul><li>Emergency: <b>911</b></li>{h.contacts.map(c => <li key={c.id}>{c.role && c.role + ': '}{c.name} <b>{c.phone}</b></li>)}<li>Utility outage line: <span className="blank" /></li></ul>{h.notes && <><h3>Notes</h3><p>{h.notes}</p></>}</section></div>
      <footer>Ask your electric company to add this address to its medical-needs list. Being on the list gets you notices. It does not guarantee faster repair.</footer></article>;
}
