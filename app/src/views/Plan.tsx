import { useState } from 'react';
import { fetchAlerts, loadWeights, useAsync } from '../data';
import { CAN, packReply, unpack } from '../engine/share';
import { runway } from '../engine/kit';
import { assess } from '../situation';
import { addHousehold, uid, type Outage } from '../store';
import { plain, useClock } from '../tonight';
import { useLook } from '../scene/Scene';
import { Mark } from '../App';
import { Art } from '../ui/art';
import { Blank, Loading, useCounty } from '../ui/bits';
import { Icon } from '../ui/icons';
import { Big, bigLen, BigWord } from '../ui/pictures';
import { send, site, tel } from '../ui/download';
import { clock, dur, localHour, longDate, pct, placeName, when } from '../ui/format';
import { useBoxes } from './Today';
import { go } from '../router';

/** What a relative sees when they open a shared link: read-only, recalculated on their own phone, with one thing to answer. */
export function Plan({ route }: { route: string[] }) {
  const p = useAsync(() => unpack(route[1] ?? ''), [route[1]]), now = useClock(20000), h = p.data?.h, o = p.data?.outage, { county } = useCounty(h?.fips), w = useAsync(loadWeights, []), al = useAsync(() => county ? fetchAlerts(county) : Promise.resolve(null), [county?.fips]), B = useBoxes(true), [can, setCan] = useState<string[]>([]), [note, setNote] = useState(''), [msg, setMsg] = useState('');
  const out: Outage | null = h && o ? { id: 's', householdId: h.id, startedAt: Math.min(o.startedAt, now), scope: o.scope, readings: o.out !== undefined && o.outAt ? [{ t: Math.min(o.outAt, now), out: o.out }] : [], warnings: al.data?.warnings ?? null, warningsAt: al.data?.at, gauge: o.gauge } : null;
  const v = h && out && county && w.data ? assess(h, out, county, w.data, now) : null, d = v?.decision ?? (h && out ? plain(h, out, now) : null), R = h ? runway(h.devices, h.sources, localHour(now)) : 0, crit = h?.devices.filter(q => q.critical) ?? [], old = p.data ? (now - p.data.at) / 36e5 : 0, left = d ? d.runway : R;
  useLook(() => ({ lift: B.lift, ...(o ? { lit: 0, home: left > 0 ? 'battery' as const : 'dark' as const, storm: .2, still: true } : {}) }), [B.lift, !!o, left > 0]);
  if (p.error) return <Blank title="This link doesn’t open" body={p.error}><a className="btn" href="#/">Go to Tideover</a></Blank>;
  if (!h) return <Blank title="Opening the plan"><Loading what="it" /></Blank>;
  const name = h.name || 'This home', leaveAt = now + (d?.leaveIn ?? 0) * 36e5, big = o && d ? d.leaveIn : R, to = p.data!.to;
  const keep = () => { addHousehold({ ...h, id: uid(), name: h.name || 'Shared household' }); go('kit'); };
  const answer = async (q: string[]) => { const z = await packReply({ household: to!.household, contact: to!.contact, name: to!.name, can: q, note, at: Date.now() }), r = await send('My answer', `${site()}#/yes/${z}`, q.length ? 'Yes, I can help. Tap to save my answer:' : 'I can’t help this time. Tap to save my answer:'); setMsg(r === 'copied' ? 'Copied. Paste it into a message back to them.' : r === 'blocked' ? 'Copying was blocked on this device.' : 'Sent. When they tap it, your answer is saved in their plan.'); };
  return <><div className="hero"><div className="brand"><Mark />Tideover</div>
      <div className="say" ref={B.say}><h1>{!o ? `${name}: how long the equipment lasts without power` : d!.level === 'go' ? 'They need to leave now' : left >= 168 ? 'They have more than a week' : d!.level === 'hold' ? 'They can wait for now. Leave anyway in' : 'They should be out of the door in'}{o && left < 168 && d!.level !== 'go' && <span className="vh"> {dur(big)}</span>}{!o && <span className="vh"> {dur(R)}</span>}</h1></div>
      {(!o || d!.level !== 'go') && <BigWord len={bigLen(o && left >= 168 ? 168 : big)} top={B.top} lift={B.lift}><Big h={o && left >= 168 ? 168 : big} /></BigWord>}
      <div className="dock gap" ref={B.dock}>{old > 12 && o && <p className="notice bad">Sent {longDate(p.data!.at)}, {dur(old)} ago. Call them. Things may have changed.</p>}<p>{!o ? 'The power was on when this was sent. If it goes out, this is roughly how long they have.' : <>Power went out at {clock(o.startedAt)}. {left > 0 ? `By our sum the equipment has ${dur(left)} left${left < 168 ? `, so they should leave by ${when(leaveAt, now)}` : ''}.` : 'By our sum the backup is empty.'} {v ? `There is a ${pct(v.decision.darkAtEnd)} chance it is still out when it stops.` : 'There is no forecast, so assume the power stays out.'}</>}</p>
        <div className="row">{h.contacts.filter(c => c.phone && c.id !== to?.contact && c.name !== to?.name).slice(0, 1).map(c => <a key={c.id} className="btn ghost" href={tel(c.phone)}><Icon n="phone" />Call {c.name || c.role}</a>)}<a className="btn red" href="tel:911"><Icon n="phone" />Call 911</a>{!to && <button className="btn ghost" onClick={keep}>Keep this plan on my device</button>}</div></div></div>
    <div className="sheet stack">{to && <section className="gap"><h2>{to.name ? `${to.name}, what could you do?` : 'What could you do?'}</h2><p>Tap everything you’d say yes to. It goes back as a message, not to a server.</p><div className="tiles">{CAN.map((q, i) => <button key={q} className="tile" aria-pressed={can.includes(q)} style={can.includes(q) ? { background: 'var(--goodwash)' } : undefined} onClick={() => setCan(can.includes(q) ? can.filter(z => z !== q) : [...can, q])}><Art k={['battery', 'light', 'bed', 'phone', 'tank'][i]} /><span>{can.includes(q) ? 'Yes: ' : ''}{q}</span></button>)}</div>
          <label className="field" style={{ maxWidth: 560 }}><span>Anything they should know?</span><span className="inp"><input value={note} maxLength={200} placeholder="e.g. I’m 20 minutes away, evenings only" onChange={e => setNote(e.target.value)} /></span></label><div className="row"><button className="btn big" disabled={!can.length} onClick={() => answer(can)}>Send my yes</button><button className="link" onClick={() => answer([])}>I can’t help this time</button></div>{msg && <p className="notice" role="status">{msg}</p>}</section>}
      <div className="cols"><section className="gap"><h2>If you are the one helping</h2><ol className="ladder">{[['Call them. Ask what the battery’s display says.', 'Our figure is a sum from the label. The display is the truth.'], ['Ask what is still plugged in.', h.devices.some(q => !q.critical) ? `${h.devices.filter(q => !q.critical).map(q => q.name).join(', ')} can wait.` : 'Everything on the list is essential.'], [h.destination ? `Get them to ${h.destination}, about ${h.travelMin} minutes away.` : 'They have not chosen where to go. Offer your home if it has power.', 'Call ahead to check it has power.'], ['If anyone is struggling to breathe, confused or blue around the lips, call 911 first.', '']].map(([b, m], i) => <li key={i}><b style={{ fontSize: '1.1875rem' }}><i className="lnum">{i + 1}</i>{b}</b>{m && <small>{m}</small>}</li>)}</ol></section>
        <section className="gap"><h2>What can’t stop</h2><ul className="plainlist">{crit.map(q => <li key={q.id}><span>{q.name}</span> <small>{q.watts} W{q.tankH > 0 && `, ${q.tankH} h of cylinders or manual backup`}</small></li>)}</ul>
          <h2>People to call</h2>{h.contacts.length ? <ul className="plainlist">{h.contacts.map(c => <li key={c.id}>{c.phone ? <a href={tel(c.phone)}>{c.name || c.role}</a> : <span>{c.name || c.role}</span>} <small>{c.role}{c.phone && `, ${c.phone}`}</small></li>)}</ul> : <p>None were listed.</p>}{h.notes && <><h2>Notes</h2><p>{h.notes}</p></>}
          {county && <p className="quiet">{placeName(county)}. {al.data ? al.data.names.length ? al.data.names.join(', ') + ' in force.' : 'No weather alerts right now.' : 'Weather warnings could not be checked.'}</p>}{to && <button className="link" style={{ justifySelf: 'start' }} onClick={keep}>Keep a copy of this plan on my device</button>}</section></div></div></>;
}
