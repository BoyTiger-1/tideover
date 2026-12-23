import { useEffect, useMemo, useRef, useState } from 'react';
import { renderSVG } from 'uqr';
import { MARGIN } from '../engine/decide';
import { runway } from '../engine/kit';
import { pack } from '../engine/share';
import { effective } from '../engine/supply';
import { active, markHousehold, updateHousehold, useStore, type Household, type Letter } from '../store';
import { Blank, Page, Text, useCounty } from '../ui/bits';
import { Icon } from '../ui/icons';
import { site } from '../ui/download';
import { dur, longDate, placeName } from '../ui/format';

const print1 = (el: HTMLElement | null) => { document.querySelectorAll('[data-print]').forEach(q => q.removeAttribute('data-print')); el?.setAttribute('data-print', ''); print(); };
/** The fridge door: one card for whoever is standing there, one for a wallet, one letter for the electric company. */
export function Papers({ route }: { route: string[] }) {
  const s = useStore(), h = active(s), { county } = useCounty(h?.fips), [code, setCode] = useState(''), a = useRef<HTMLElement>(null), b = useRef<HTMLElement>(null), c = useRef<HTMLElement>(null), e = h && effective(h, s);
  useEffect(() => { if (e) pack(e, null, Date.now()).then(setCode, () => setCode('')); }, [h, s.tests]);
  useEffect(() => { if (route[1] === 'letter') setTimeout(() => c.current?.scrollIntoView({ block: 'start' }), 250); }, [route[1]]);
  const link = code && `${site()}#/plan/${code}`, qr = useMemo(() => { try { return link ? renderSVG(link, { border: 1 }) : ''; } catch { return ''; } }, [link]);
  if (!h || !e) return <Blank title="Nothing on the fridge yet" body="Set up a home and we make the card, the wallet card and the letter."><a className="btn" href="#/">Set up my home</a></Blank>;
  const L = h.letter ?? {}, set = (p: Partial<Letter>) => updateHousehold(h.id, { letter: { ...L, ...p } });
  return <Page plain title="On the fridge" lead="Paper works when the phone is flat. Print these once, and again when the kit changes." look={() => ({ hour: 9 })}>
    <div className="fridge"><span className="handle" aria-hidden /><div className="papers">
      <section><article className="pinned efcard" ref={a}><FridgeCard h={e} place={county ? placeName(county) : ''} qr={qr} /></article><div className="row paperact noprint"><button className="btn" onClick={() => { print1(a.current); markHousehold(h.id, 'card'); }}><Icon n="print" />Print the card</button><Stamp t={h.marks?.card} what="Printed" /></div></section>
      <section className="gap" style={{ gap: 34 }}><div><article className="pinned g wallet" ref={b}><Wallet h={e} /></article><div className="row paperact noprint"><button className="btn ghost small" onClick={() => { print1(b.current); markHousehold(h.id, 'card'); }}>Print the wallet card</button></div></div>
        <div className="noprint gap"><h2>Fill in the letter</h2><p>These blanks stay on this device.</p><div className="edit" style={{ gap: 12 }}><Text label="Electric company" value={L.utility ?? ''} onChange={utility => set({ utility })} /><Text label="Account number" value={L.account ?? ''} onChange={account => set({ account })} /><Text label="Name on the account" value={L.customer ?? ''} onChange={customer => set({ customer })} /><Text label="Your phone" type="tel" value={L.phone ?? ''} onChange={phone => set({ phone })} /><Text label="Service address" value={L.address ?? ''} onChange={address => set({ address })} /><Text label="Who uses the equipment" value={L.patient ?? ''} onChange={patient => set({ patient })} /><Text label="Clinician who can confirm it" value={L.clinician ?? ''} onChange={clinician => set({ clinician })} /></div></div></section>
      <section style={{ gridColumn: '1/-1', maxWidth: 860 }}><article className="pinned b letter" ref={c} id="letter"><LetterText h={e} L={L} /></article><div className="row paperact noprint"><button className="btn" onClick={() => { print1(c.current); markHousehold(h.id, 'letter'); }}><Icon n="print" />Print the letter</button><button className="btn ghost" onClick={async () => { await navigator.clipboard.writeText(c.current!.innerText).catch(() => {}); markHousehold(h.id, 'letter'); }}>Copy it into an email</button><Stamp t={h.marks?.letter} what="Done" /></div><p className="noprint" style={{ marginTop: 14, maxWidth: '64ch' }}>Company programmes have different names and rules, and many need a clinician’s signature. Being registered can bring early warnings of planned shutoffs. It does not promise that the power stays on or comes back sooner.</p></section>
    </div></div></Page>;
}
const Stamp = ({ t, what }: { t?: number; what: string }) => t ? <span style={{ color: '#0F6E50' }}>{what} {longDate(t)}</span> : null;

/** Printed once and used at any hour, so it quotes the worst start time and takes a margin off. */
export const cardTimes = (h: Household) => { const R = Math.min(...Array.from({ length: 24 }, (_, i) => runway(h.devices, h.sources, i))); return { R, leave: Math.max(0, R * MARGIN - h.travelMin / 60 - h.reserveH) }; };
function FridgeCard({ h, place, qr }: { h: Household; place: string; qr: string }) {
  const { R, leave } = cardTimes(h), crit = h.devices.filter(d => d.critical);
  return <><header><div><h2>If the power is out</h2><p>{h.name}{place && `, ${place}`}</p></div>{qr && <div className="qr"><div dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="QR code that opens this plan" />Scan for the plan</div>}</header>
    <p className="rule">{!crit.length ? 'Add what can’t stop, and a leave-by time appears here.' : R >= 168 ? 'The backup lasts over a week.' : leave < .5 ? <>Leave as soon as the power fails, unless it comes straight back. The equipment is worked out to stop after {dur(R)}.</> : <>Leave within <b>{dur(leave)}</b> of the power failing, unless it is back. The equipment is worked out to stop after {dur(R)}, and 10% is taken off to be safe.</>}</p>
    <p><b>Trouble breathing, confusion, blue lips, or an alarm you can’t fix: call 911 first.</b></p>
    <div className="two"><section><h3>Must keep running</h3><ul>{crit.map(d => <li key={d.id}>{d.name}, {d.watts} W{d.tankH > 0 && `, ${dur(d.tankH)} without power`}</li>)}</ul><h3>Backup</h3><ul>{h.sources.map(q => <li key={q.id}>{q.qty > 1 && `${q.qty} × `}{q.name}{q.kind === 'battery' ? `, ${Math.round(q.wh)} Wh` : `, ${q.fuelH} h of fuel, outdoors only`}</li>)}{h.cylinders?.map(q => <li key={q.id}>{q.count} × {q.size} oxygen cylinder</li>)}{!h.sources.length && !h.cylinders?.length && <li>None</li>}</ul><h3>Switch off first</h3><ul>{h.devices.filter(d => !d.critical).map(d => <li key={d.id}>{d.name}</li>)}</ul></section>
      <section><h3>Go to</h3><p>{h.destination ? `${h.destination}, ${h.travelMin} min in all` : 'Not chosen yet'}</p><h3>Call</h3><ul><li>Emergency: <b>911</b></li>{h.contacts.map(q => <li key={q.id}>{q.role && q.role + ': '}{q.name} <b>{q.phone}</b></li>)}<li>Electric company: ____________</li></ul>{h.notes && <><h3>Notes</h3><p>{h.notes}</p></>}</section></div>
    <footer>Follow your clinician’s and equipment supplier’s advice over this card. Made with Tideover on {longDate(Date.now())}.</footer></>;
}
function Wallet({ h }: { h: Household }) {
  const crit = h.devices.filter(d => d.critical), p = h.contacts.filter(q => q.phone).slice(0, 2);
  return <><h3>I depend on powered medical equipment</h3><p><b>{h.letter?.patient || 'Name: ______________________'}</b></p><p>{crit.map(d => d.name).join(', ') || 'Equipment: __________________'}{h.cylinders?.length && h.flow ? `, ${h.flow} L/min` : ''}</p><div className="two"><p><b>Call</b><br />{p.length ? p.map(q => <span key={q.id}>{q.name || q.role} {q.phone}<br /></span>) : '______________'}</p><p><b>In an outage</b><br />Backup lasts about {dur(cardTimes(h).R)}. Needs an outlet or oxygen.</p></div><p><b>If I am struggling to breathe, call 911.</b></p></>;
}
function LetterText({ h, L }: { h: Household; L: Partial<Letter> }) {
  const B = ({ v, d }: { v?: string; d: string }) => v ? <>{v}</> : <span className="blank">{d}</span>, crit = h.devices.filter(d => d.critical), R = cardTimes(h).R;
  return <><p style={{ marginTop: 0 }}>{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p><p><B v={L.utility} d="Electric company" /><br />Customer service, medical needs programme</p>
    <p><b>Please register this address as a home that depends on powered medical equipment</b><br />Account: <B v={L.account} d="account number" /><br />Service address: <B v={L.address} d="street, city, ZIP" /></p>
    <p>Hello,</p><p>Someone at this address, <B v={L.patient} d="name" />, relies on medical equipment that needs electricity{crit.length ? <>: {crit.map(d => `${d.name.toLowerCase()} (${d.watts} W)`).join(', ')}</> : ''}. {R > 0 && R < 168 ? `By our sums, our backup power lasts about ${dur(R)}.` : R <= 0 ? 'We have no backup power at the moment.' : ''}</p>
    <p>Please add this account to whatever programme you run for customers like us. It may be called medical baseline, critical care, life support or medical priority. Would you also:</p><p>1. Send any forms we need, including one for a clinician to sign. <B v={L.clinician} d="Clinician’s name" /> can confirm the equipment.<br />2. Tell us how you will warn us before a planned shutoff, and which number to call in an outage.<br />3. Tell us how long the registration lasts and how to renew it.</p>
    <p>We understand that registering does not guarantee power or a faster repair, and we keep our own backup plan.</p><p>Thank you,</p><p><B v={L.customer} d="Name on the account" /><br /><B v={L.phone} d="phone" /></p></>;
}
