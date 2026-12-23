import { useEffect, useRef, useState } from 'react';
import { active, set, uid, updateHousehold, useStore, type Household } from '../store';
import { useLook } from '../scene/Scene';
import { Art } from '../ui/art';
import { Blank } from '../ui/bits';
import { useBoxes } from './Today';
import { go } from '../router';

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export interface DrillStep { name: string; how: string; art: string; /** part of getting out of the door */ out?: boolean }
export function drillSteps(h: Household): DrillStep[] {
  const crit = h.devices.filter(d => d.critical && d.on), bat = h.sources.find(q => q.kind === 'battery'), gen = h.sources.some(q => q.kind === 'generator'), main = crit[0], who = h.contacts.find(c => c.phone) ?? h.contacts[0];
  return [
    { name: 'Find a light you can carry', how: 'A flashlight or a headlamp. Not a candle: oxygen and flames don’t mix.', art: 'light' },
    ...(main ? [{ name: `Get ${bat ? `the ${bat.name.toLowerCase()}` : h.cylinders?.length ? 'the oxygen cylinder' : gen ? 'to the generator' : 'the backup your supplier gave you'} ${gen && !bat && !h.cylinders?.length ? 'and check the fuel' : `next to the ${main.name.toLowerCase()}`}`, how: 'Bring them together and touch the plug to the socket. Don’t unplug anything someone is using.', art: bat ? 'battery' : h.cylinders?.length ? 'tank' : gen ? 'generator' : main.kind }] : []),
    { name: 'Point at everything you’d switch off', how: h.devices.some(d => !d.critical) ? h.devices.filter(d => !d.critical).map(d => d.name).join(', ') + '.' : 'Lights, television, chargers.', art: 'fridge' },
    { name: who ? `Find ${who.name || who.role}’s number without your phone` : 'Find your emergency numbers without your phone', how: 'It should be on the card on the fridge.', art: 'phone' },
    { name: 'Pack the bag', how: 'Equipment, chargers, spare tubing or masks, medicines, the emergency card.', art: main?.kind ?? 'box', out: true },
    { name: 'Everyone to the door', how: 'Shoes on, person and equipment at the door, the way you would really go.', art: 'chair', out: true },
  ];
}
export function Drill() {
  const s = useStore(), h = active(s), B = useBoxes(), [t0, setT0] = useState<number | null>(null), [marks, setMarks] = useState<number[]>([]), [now, setNow] = useState(0), steps = h ? drillSteps(h) : [], i = marks.length, done = t0 !== null && i >= steps.length, saved = useRef(false);
  const past = (s.drills ?? []).filter(d => d.householdId === h?.id), sec = t0 === null ? 0 : ((done ? marks.at(-1)! : now) - t0) / 1000, secs = marks.map((m, k) => Math.round((m - (k ? marks[k - 1] : t0!)) / 1000)), out = steps.reduce((a, q, k) => a + (q.out ? secs[k] ?? 0 : 0), 0);
  useEffect(() => { if (t0 === null || done) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [t0, done]);
  useEffect(() => { if (!done || saved.current || !h) return; saved.current = true; set(z => ({ ...z, drills: [...(z.drills ?? []), { id: uid(), householdId: h.id, at: Date.now(), steps: steps.map((q, k) => [q.name, secs[k]]), total: Math.round(sec), out }] })); updateHousehold(h.id, { packMin: Math.max(1, Math.ceil(out / 60)) }); }, [done]);
  useLook(() => ({ lift: B.lift, hour: 22, lit: t0 !== null && !done ? 0 : 100, home: t0 !== null && !done ? 'battery' : 'grid' }), [B.lift, t0 === null, done]);
  if (!h) return <Blank title="Set up your home first" body="The drill is built from what you have to keep running."><a className="btn" href="#/">Set up my home</a></Blank>;
  const prev = past.at(done ? -2 : -1), q = steps[i];
  return <div className="hero"><div className="say" ref={B.say}>{t0 === null ? <><h1>Imagine the lights just went out.</h1><p>Six short steps. The clock starts when you press go. If it was real, you would press “Power’s out” instead.</p></> : <><h1 className="vh">{done ? 'Drill finished' : 'Drill running'}</h1><div className="stopw" role="timer">{mmss(sec)}</div></>}</div>
    <div className="dock" ref={B.dock}>{t0 === null ? <div className="gap"><p className="notice bad"><b>Practice the moves, not the unplugging.</b> Never disconnect equipment someone is using. If anyone feels unwell, stop.</p><div className="row"><button className="btn big" onClick={() => { setT0(Date.now()); setNow(Date.now()); }}>Go</button><a className="btn ghost" href="#/practice">Not now</a>{prev && <span className="quiet">Last time {mmss(prev.total)}</span>}</div></div>
      : !done ? <div className="step1"><header><span>{i + 1} of {steps.length}</span><span className="pips" aria-hidden>{steps.map((_, k) => <i key={k} className={k < i ? 'on' : k === i ? 'at' : ''} />)}</span></header><div className="nextcard" aria-live="polite"><Art k={q.art} /><div><h2>{q.name}</h2><p>{q.how}</p></div><button className="btn big green" onClick={() => setMarks([...marks, Date.now()])}>Done</button></div><button className="link" style={{ justifySelf: 'start' }} onClick={() => go('practice')}>Stop the drill</button></div>
      : <div className="gap"><h2>{prev ? sec < prev.total ? `${mmss(prev.total - sec)} faster than last time` : sec > prev.total ? `${mmss(sec - prev.total)} slower than last time. That is worth knowing.` : 'The same as last time' : 'That is your first time on record'}</h2><p>Getting out of the door took <b>{mmss(out)}</b>. Your leave-by time now allows {Math.max(1, Math.ceil(out / 60))} {Math.ceil(out / 60) <= 1 ? 'minute' : 'minutes'} for it, on top of the drive.</p><ul className="facts" style={{ gap: 4 }}>{steps.map((z, k) => <li key={z.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}><span>{z.name}</span><b className="num">{mmss(secs[k])}</b></li>)}</ul><div className="row"><a className="btn" href="#/">Done</a><a className="btn ghost" href="#/history">See all drills</a></div></div>}</div></div>;
}
