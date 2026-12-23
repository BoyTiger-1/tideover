import { useEffect, useMemo, useState } from 'react';
import { renderSVG } from 'uqr';
import { pack } from '../engine/share';
import { effective } from '../engine/supply';
import { active, modeOf, setUndo, uid, updateHousehold, useStore, type Contact, type Household } from '../store';
import { Blank, Page, Pop, Text } from '../ui/bits';
import { Icon } from '../ui/icons';
import { send, site, tel } from '../ui/download';
import { longDate } from '../ui/format';

const Porch = ({ on, big, wall = '#EFB58C' }: { on: boolean; big?: boolean; wall?: string }) => <svg viewBox="0 0 96 92" width={big ? 132 : 92} aria-hidden style={{ overflow: 'visible' }}>{on && <circle cx={48} cy={54} r={46} fill="#FFC23C" opacity={.24} />}<ellipse cx={48} cy={87} rx={38} ry={4} fill="#0b1230" opacity={.16} /><path d="M16 42h64v44H16z" fill={wall} /><path d="M9 45 48 12l39 33" fill="none" stroke={big ? '#B4483F' : '#4C5674'} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" /><path d="M20 40 48 16l28 24z" fill={wall} /><rect x={24} y={50} width={20} height={17} rx={3} fill={on ? '#FFD36B' : '#4A5B80'} stroke="#fff" strokeWidth={3} /><rect x={54} y={50} width={17} height={36} rx={3} fill="#2F6F73" /><circle cx={62.500} cy={43} r={5} fill={on ? '#FFC23C' : '#8A95B0'} /></svg>;
const WALLS = ['#A9C4AE', '#86ABC6', '#F0CD72', '#D9A3AE', '#B9A7CC', '#EFB58C'];

/** The care circle. A porch light comes on when that person has said yes. */
export function People() {
  const s = useStore(), h = active(s), [sel, setSel] = useState<string | null>(null), storm = modeOf(s) === 'storm';
  if (!h) return <Blank title="Nobody here yet" body="Set up your home first, then ask the people around you what they could do."><a className="btn" href="#/">Set up my home</a></Blank>;
  const c = h.contacts, yes = c.filter(q => q.yes).length, small = innerWidth < 560, add = () => { const id = uid(); updateHousehold(h.id, { contacts: [...c, { id, role: '', name: '', phone: '' }] }); setSel(id); }, n = c.length + 1, spot = (i: number) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, r = small ? [36, 38] : [39, 38]; return [50 + r[0] * Math.cos(a), 50 + r[1] * Math.sin(a)]; }, cur = c.find(q => q.id === sel);
  return <Page title={yes ? `${yes} ${yes === 1 ? 'porch light is' : 'porch lights are'} on for you` : 'Who would come?'} lead={storm ? 'Tell them the storm is coming. A light means they have said yes.' : 'Ask a few people what they could do in an outage. Their porch light comes on when they say yes.'} look={() => ({ hour: 20.6 })} deps={[]}>
    <section className="cols w" style={{ alignItems: 'center' }}><div className="ring"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>{c.map((q, i) => { const [x, y] = spot(i); return <path key={q.id} d={`M50 50Q${(50 + x) / 2 + (y - 50) * .12} ${(50 + y) / 2 - (x - 50) * .12} ${x} ${y}`} fill="none" stroke={q.yes ? '#F0A21B' : 'var(--soft2)'} strokeWidth={q.yes ? 5 : 3} strokeDasharray={q.yes ? undefined : '2 9'} strokeLinecap="round" vectorEffect="non-scaling-stroke" />; })}</svg>
      <div className="porch" style={{ left: '50%', top: '50%', cursor: 'default', width: 150 }}><Porch on big wall="#F7D9A0" /><span>{h.name || 'Home'}</span></div>
      {c.map((q, i) => { const [x, y] = spot(i); return <button key={q.id} className="porch" style={{ left: x + '%', top: y + '%' }} onClick={() => setSel(q.id)}><Porch on={!!q.yes} wall={WALLS[i % WALLS.length]} /><span>{q.name || q.role || 'Someone'}</span><small>{q.yes ? 'said yes' : q.askedAt ? 'asked' : 'not asked yet'}</small></button>; })}
      {(() => { const [x, y] = spot(c.length); return <button className="porch" style={{ left: x + '%', top: y + '%' }} onClick={add}><span style={{ width: 66, height: 66, borderRadius: 24, border: '3px dashed var(--soft2)', display: 'grid', placeItems: 'center', color: 'var(--link)' }}><Icon n="plus" s={30} /></span><span>Add someone</span></button>; })()}</div>
      <div className="gap" style={{ gap: 20 }}><h2>How it works</h2><p>Each person gets a link with your plan in it. They see how long the equipment lasts, what to ask and where to go, and they tick what they could do. Their answer comes back to you as a link. Open it here and their light comes on.</p><p>In an outage, send it again: it then carries tonight’s countdown.</p><p className="quiet">There is no account and nothing is uploaded. The plan is inside the link itself, so send it only to people you trust.</p>{!c.length && <button className="btn" style={{ justifySelf: 'start' }} onClick={add}>Add the first person</button>}</div></section>
    {cur && <Person key={cur.id} c={cur} h={h} onClose={() => setSel(null)} />}
  </Page>;
}

function Person({ c, h, onClose }: { c: Contact; h: Household; onClose: () => void }) {
  const s = useStore(), [code, setCode] = useState(''), [phones, setPhones] = useState(true), [msg, setMsg] = useState(''), up = (p: Partial<Contact>) => updateHousehold(h.id, { contacts: h.contacts.map(q => q.id === c.id ? { ...q, ...p } : q) });
  useEffect(() => { let on = true; pack(effective(h, s), s.outage, Date.now(), phones, c.id).then(z => on && setCode(z), () => {}); return () => { on = false; }; }, [h, s, phones, c.id]);
  const link = code && `${site()}#/plan/${code}`, qr = useMemo(() => { try { return link ? renderSVG(link, { border: 1 }) : ''; } catch { return ''; } }, [link]);
  const ask = async () => { const r = await send('Tideover plan', link, `Could you help if our power goes out? This shows what we’d need: `); if (r === 'copied') setMsg('Copied. Paste it into a message to them.'); if (r === 'blocked') setMsg('Copying was blocked. Select the link below and copy it.'); if (r !== 'cancelled') up({ askedAt: Date.now() }); };
  return <Pop title={c.name || 'Someone new'} onClose={onClose}>
    {c.yes && <div className="notice"><h3>Said yes, {longDate(c.yes.at)}</h3><ul style={{ listStyle: 'disc', paddingLeft: 20, marginTop: 6 }}>{c.yes.can.map(q => <li key={q}>{q}</li>)}</ul>{c.yes.note && <p>“{c.yes.note}”</p>}</div>}
    <div className="edit"><Text label="Name" value={c.name} onChange={name => up({ name })} placeholder="e.g. Ana, next door" /><Text label="Who they are" value={c.role} onChange={role => up({ role })} placeholder="Daughter, neighbour, supplier…" /><Text label="Phone" type="tel" value={c.phone} onChange={phone => up({ phone })} /></div>
    <div className="row"><button className="btn" disabled={!link} onClick={ask}><Icon n="share" />{c.yes ? 'Send the plan again' : 'Ask them'}</button>{c.phone && <a className="btn ghost" href={tel(c.phone)}><Icon n="phone" />Call</a>}{link && <a className="link" href={'#/plan/' + code}>See what they’ll see</a>}</div>
    {msg && <p className="notice" role="status">{msg}</p>}{msg.startsWith('Copying') && <textarea readOnly rows={3} value={link} aria-label="Plan link" onFocus={e => e.target.select()} />}
    <div className="row" style={{ justifyContent: 'space-between' }}><label className="check"><input type="checkbox" checked={phones} onChange={e => setPhones(e.target.checked)} />Include phone numbers in the link</label>{qr && <div style={{ width: 130, background: '#fff', borderRadius: 14, padding: 6 }} role="img" aria-label="QR code that opens this plan" dangerouslySetInnerHTML={{ __html: qr }} />}</div>
    <button className="link" style={{ justifySelf: 'start' }} onClick={() => { onClose(); setUndo(`${c.name || 'Contact'} removed`, z => ({ ...z, households: z.households.map(q => q.id === h.id ? { ...q, contacts: q.contacts.filter(x => x.id !== c.id) } : q) })); }}>Remove from the circle</button></Pop>;
}
