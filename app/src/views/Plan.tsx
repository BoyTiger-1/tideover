import { useEffect, useState } from 'react';
import { fetchAlerts, loadWeights, useAsync } from '../data';
import { unpack } from '../engine/share';
import { runway } from '../engine/kit';
import { assess } from '../situation';
import { addHousehold, uid, type Outage } from '../store';
import { Blank, Loading, useCounty } from '../ui/bits';
import { over, Stage, useNight, wholeUS } from '../ui/Night';
import { world } from '../ui/sky';
import { clock, dur, localHour, longDate, pct, placeName, when } from '../ui/format';
import { go } from '../router';

/** What a helper sees when they open a shared link: read-only, recalculated on their own phone. */
export function Plan({ route }: { route: string[] }) {
  const p = useAsync(() => unpack(route[1] ?? ''), [route[1]]), [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(t); }, []);
  const h = p.data?.h, { county } = useCounty(h?.fips), w = useAsync(loadWeights, []), al = useAsync(() => county ? fetchAlerts(county) : Promise.resolve(null), [county?.fips]), o = p.data?.outage;
  const v = h && o && county && w.data ? assess(h, { id: 's', householdId: h.id, startedAt: Math.min(o.startedAt, now), scope: o.scope, readings: o.out !== undefined && o.outAt ? [{ t: Math.min(o.outAt, now), out: o.out }] : [], warnings: al.data?.warnings ?? null, warningsAt: al.data?.at, gauge: o.gauge } satisfies Outage, county, w.data, now) : null;
  const R = h ? runway(h.devices, h.sources, localHour(now)) : 0, crit = h?.devices.filter(d => d.critical) ?? [], old = p.data ? (now - p.data.at) / 36e5 : 0, left = v ? v.decision.runway : R;
  useNight(() => { if (!county) return wholeUS(); const [x, y] = world(county.lon, county.lat); return { ...over(county, 120, .6), amber: true, dark: o ? new Map([[county.fips, Math.min(1, (o.out ?? county.customers * .35) / county.customers)]]) : undefined, marks: [{ x, y, kind: left > 0 ? 'home' : 'dead', label: h?.name || 'Home' }] }; }, [county, !!o, left > 0]);
  if (p.error) return <Blank title="This link doesn’t open" body={p.error}><a className="btn" href="#/">Go to Tideover</a></Blank>;
  if (!h || (o && !v && !w.error)) return <Blank title="Opening the plan"><Loading what="it" /></Blank>;
  const d = v?.decision, name = h.name || 'This home', leaveAt = v ? v.now + v.decision.leaveIn * 36e5 : 0;
  const keep = () => { addHousehold({ ...h, id: uid(), name: h.name || 'Shared household' }); go('kit'); };
  return <><Stage className="plan"><div className="panel">
      <h1>{!o ? `${name}: ${R >= 168 ? 'over a week' : dur(R)} without the grid` : !d ? `${name} has no power` : d.level === 'go' ? 'They need to leave now' : d.level === 'ready' ? `They should be out by ${when(leaveAt, now)}` : 'They can wait for now'}</h1>
      <p className="lead">{!o ? 'No outage was running when this was sent. If their power goes out, this is how long their equipment lasts.' : d ? <>The power went out at {clock(o.startedAt)}. {left > 0 ? `By our sum the equipment has ${dur(left)} left.` : 'By our sum the backup is empty.'} There is a {pct(d.darkAtEnd)} chance it is still out then{d.level === 'go' ? ', and no time to set off if they wait to find out' : ''}.</> : 'The forecast could not be loaded, so assume the power stays out.'}</p>
      {old > 12 && <p className="notice bad">Sent {longDate(p.data!.at)}, {dur(old)} ago. Ring them. Things may have changed.</p>}
      <div className="row">{h.contacts.filter(c => c.phone).slice(0, 1).map(c => <a key={c.id} className="btn" href={'tel:' + c.phone.replace(/[^\d+]/g, '')}>Call {c.name || c.role}</a>)}<a className="btn ghost" href="tel:911">Call 911</a><button className="btn ghost" onClick={keep}>Keep this plan on my device</button></div></div></Stage>
    <div className="page body two"><section><h2>If you are the one helping</h2><ol className="steps">
        <li><b>1</b><span>Ring them. Ask what the display on the power station says.<small>Our figure is a sum from the label. The display is the truth.</small></span></li>
        <li><b>2</b><span>Ask what is still plugged in.<small>{h.devices.some(q => !q.critical) ? `${h.devices.filter(q => !q.critical).map(q => q.name).join(', ')} can wait.` : 'Everything in this kit is essential.'}</small></span></li>
        <li><b>3</b><span>{h.destination ? `Get them to: ${h.destination}, about ${h.travelMin} minutes away.` : 'They have not chosen where to go. Offer your home if it has power.'}<small>Ring ahead to check it has power.</small></span></li>
        <li><b>4</b><span>If anyone is struggling to breathe, or is confused or blue around the lips, call 911 first.</span></li></ol></section>
      <section><h2>What can’t stop</h2><ul className="calls">{crit.map(q => <li key={q.id}><span>{q.name}</span><small>{q.watts} W{q.tankH > 0 && `, ${q.tankH} h of cylinders or manual backup`}</small></li>)}</ul>
        <h2>People to call</h2>{h.contacts.length ? <ul className="calls">{h.contacts.map(c => <li key={c.id}>{c.phone ? <a href={'tel:' + c.phone.replace(/[^\d+]/g, '')}>{c.name || c.role}</a> : <span>{c.name || c.role}</span>}<small>{c.role}{c.phone && `, ${c.phone}`}</small></li>)}</ul> : <p>None were listed.</p>}{h.notes && <><h2>Notes</h2><p>{h.notes}</p></>}
        {v && v.careful.length > 0 && <><h2>Why this leans towards leaving early</h2><ul className="tick">{v.careful.map(q => <li key={q}>{q}</li>)}</ul></>}{county && <p className="quiet">{placeName(county)}. {al.data ? al.data.names.length ? al.data.names.join(', ') + ' in force.' : 'No weather alerts right now.' : 'Weather warnings could not be checked.'}</p>}</section></div></>;
}
