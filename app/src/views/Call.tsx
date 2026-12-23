import { useEffect, useState } from 'react';
import { pack } from '../engine/share';
import { effective } from '../engine/supply';
import { useStore } from '../store';
import { useNight } from '../tonight';
import { Blank, Page } from '../ui/bits';
import { Icon } from '../ui/icons';
import { send, site, tel } from '../ui/download';
import { dur, localHour } from '../ui/format';

export function Call() {
  const n = useNight(), s = useStore(), [code, setCode] = useState(''), [msg, setMsg] = useState(''); useEffect(() => { if (n) pack(effective(n.raw, s), n.o, Date.now()).then(setCode, () => {}); }, [n?.o, n?.raw]);
  if (!n) return <Blank title="The power is on"><a className="btn" href="#/people">See your people</a></Blank>;
  const { raw } = n, crit = raw.devices.filter(d => d.critical && d.on).map(d => d.name.toLowerCase()).join(' and ') || 'medical equipment', people = [...raw.contacts].filter(q => q.phone).sort((a, b) => Number(!!b.yes) - Number(!!a.yes));
  const share = async () => { const r = await send('Our power is out', `${site()}#/plan/${code}`, 'Our power is out. This shows how long the equipment lasts:'); setMsg(r === 'copied' ? 'Copied. Paste it into a message.' : r === 'blocked' ? 'Copying was blocked on this device.' : ''); };
  return <Page title="Call for help" lead="If someone is struggling to breathe, is confused or has blue lips, call 911 first." look={() => ({ hour: localHour(n.now, n.tz), lit: 0, home: 'battery', still: true })} show={80}>
    <div className="cols"><section className="calls"><a className="person sos" href="tel:911"><span className="face"><Icon n="phone" /></span><span><b>911</b><br /><small>danger, or equipment about to stop and no way to leave</small></span></a>{people.map(q => <a key={q.id} className="person" href={tel(q.phone)}><span className="face"><Icon n={q.yes ? 'check' : 'phone'} /></span><span><b>{q.name || q.role}</b><br /><small>{q.yes ? `Said yes: ${q.yes.can[0]?.toLowerCase()}` : q.role}</small></span><span className="num">{q.phone}</span></a>)}<a className="person" href="tel:211"><span className="face"><Icon n="phone" /></span><span><b>211</b><br /><small>shelters, rides and local help</small></span></a>{!people.length && <p>No numbers saved. <a href="#/people">Add someone</a>.</p>}</section>
      <section className="gap"><h2>What to say</h2><blockquote style={{ margin: 0, background: 'var(--soft)', borderRadius: 26, padding: 24, font: '700 1.375rem/1.35 var(--d)', letterSpacing: '-.015em' }}>“{raw.letter?.address ? `I’m at ${raw.letter.address}. ` : 'I’m at … (say the address first). '}The power is out. Someone here depends on {crit}. {n.left >= 168 ? 'The backup is holding.' : n.left > 0 ? `The backup has about ${dur(n.left)} left.` : 'The backup is empty.'}”</blockquote>
        <h2 style={{ marginTop: 14 }}>Or send everything at once</h2><p>A link with tonight’s countdown, who to call and where you’d go. If the internet is down, a text message often still gets through.</p><div className="row"><button className="btn" onClick={share} disabled={!code}><Icon n="share" />Send the link</button></div>{msg && <p className="notice" role="status">{msg}</p>}</section></div></Page>;
}
