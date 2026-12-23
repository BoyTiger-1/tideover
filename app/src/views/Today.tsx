import { useEffect, useRef, useState } from 'react';
import { fetchAlerts, loadHistory, loadNear, useAsync } from '../data';
import { runway } from '../engine/kit';
import { effective, lastTest, tasks, type Task } from '../engine/supply';
import { alertKind } from '../engine/ready';
import { active, set, useStore } from '../store';
import { Modes } from '../App';
import { streetH, useLook } from '../scene/Scene';
import { Art } from '../ui/art';
import { useCounty } from '../ui/bits';
import { Icon } from '../ui/icons';
import { Big, bigLen, BigWord } from '../ui/pictures';
import { dur, localHour, longDate, placeName } from '../ui/format';
import { go } from '../router';

/** Height of the card at the bottom and where the words at the top end, so the street and the number fit between them. */
export function useBoxes(/** the page has a number in the sky */ big = false) {
  const say = useRef<HTMLDivElement>(null), dock = useRef<HTMLDivElement>(null), [b, set] = useState({ say: 170, dock: 230 });
  useEffect(() => { const f = () => { const s = say.current?.getBoundingClientRect(), d = dock.current?.getBoundingClientRect(); if (s && d) set({ say: s.bottom + scrollY, dock: innerHeight - (d.top + scrollY) }); }; f(); const o = new ResizeObserver(f); if (say.current) o.observe(say.current); if (dock.current) o.observe(dock.current); addEventListener('resize', f); return () => { o.disconnect(); removeEventListener('resize', f); }; }, []);
  return { say, dock, top: b.say, lift: Math.max(40, Math.min(b.dock - (innerWidth / innerHeight > 1 ? 70 : 12), big ? innerHeight - streetH() - b.say - (innerWidth / innerHeight > 1 ? 130 : 104) : 1e4)) };
}
export const NEXT_ART: Record<Task['id'], string> = { device: 'o2', backup: 'battery', county: 'phone', place: 'light', people: 'phone', letter: 'monitor', card: 'fridge', test: 'battery', drill: 'light' };
const VERB: Record<Task['id'], string> = { device: 'List it', backup: 'Add backup', county: 'Add my county', place: 'Find places', people: 'Ask someone', letter: 'See the letter', card: 'See the card', test: 'Test it', drill: 'Start the drill' };

export function Today() {
  const s = useStore(), h = active(s)!, e = effective(h, s), now = Date.now(), { county } = useCounty(h.fips), al = useAsync(() => county && navigator.onLine ? fetchAlerts(county) : Promise.resolve(null), [county?.fips]), B = useBoxes(true);
  // Fetched now so they are already on the device when the internet is not.
  useAsync(() => h.fips ? Promise.all([loadNear(h.fips).catch(() => null), loadHistory(h.fips).catch(() => null)]) : Promise.resolve(null), [h.fips]);
  const R = runway(e.devices, e.sources, localHour(now)), crit = h.devices.some(d => d.critical && d.on), T = tasks(h, s, now), next = T.find(t => !t.done), n = T.filter(t => t.done).length, harm = al.data?.list.filter(a => alertKind(a.event)) ?? [], none = crit && R <= 0;
  useLook(() => ({ lift: B.lift }), [B.lift]);
  const weather = !county ? null : al.loading ? 'Checking the Weather Service…' : al.error || !al.data ? 'Could not reach the Weather Service.' : al.data.names.length ? `${al.data.names.join(', ')} in ${placeName(county)}.` : `No weather alerts for ${placeName(county)}.`;
  const drill = (s.drills ?? []).filter(d => d.householdId === h.id).sort((a, b) => b.at - a.at)[0], test = h.sources.map(q => lastTest(s, q.id)).filter(Boolean).sort((a, b) => b!.at - a!.at)[0], last = s.log.find(l => l.householdId === h.id && !l.practice);
  return <><div className="hero"><Modes />
      <div className="say" ref={B.say}><h1>{!crit ? 'What can’t stop at your place?' : none ? 'If the power failed now, there is no backup.' : <>If the power failed now, you’d have<span className="vh"> {dur(R)}</span></>}</h1></div>
      {crit && !none && <BigWord len={bigLen(R)} top={B.top} lift={B.lift}><Big h={R} /></BigWord>}
      <div className="dock" ref={B.dock}>{harm.length > 0 ? <div className="nextcard"><Art k="light" /><div><h2>{harm[0].event}</h2><p>For {placeName(county!)}. Switch to the storm plan and count back from it.</p></div><button className="btn" onClick={() => { set(q => ({ ...q, storm: { since: Date.now(), done: [] } })); go(''); }}>Open the storm plan</button></div>
        : next ? <div className="nextcard"><Art k={NEXT_ART[next.id]} /><div><h2>{next.name}</h2><p>{next.why}</p></div><a className="btn" href={'#/' + next.go}>{VERB[next.id]}</a></div>
        : <div className="nextcard"><Art k="light" /><div><h2>You are ready.</h2><p>We will ask again when the battery test or the drill gets old.</p></div><a className="btn ghost" href="#/past">Try your kit on past storms</a></div>}
        <Bulbs T={T} /><p className="quiet" style={{ textAlign: 'center' }}>{n} of {T.length} ready{weather && <>. {weather}</>}</p></div></div>
    <div className="sheet"><div className="cols w"><section><h2>Your plan</h2><ul className="todo" style={{ marginTop: 14 }}>{T.map(t => <li key={t.id}><a className={t.done ? 'done' : ''} href={'#/' + t.go}><i>{t.done && <Icon n="check" s={22} />}</i><span><b>{t.name}</b>{!t.done && <small>{t.why}</small>}</span><span className="vh">{t.done ? 'done' : 'to do'}</span></a></li>)}</ul></section>
      <section className="gap" style={{ gap: 26 }}><div><h2>Lately</h2><dl className="facts"><div><dt>Battery tested</dt><dd>{test ? longDate(test.at).replace(/, \d+$/, '') : 'never'}</dd></div><div><dt>Last drill</dt><dd>{drill ? `${Math.floor(drill.total / 60)} min ${drill.total % 60} s` : 'none yet'}</dd></div><div><dt>Last outage</dt><dd>{last ? dur((last.endedAt - last.startedAt) / 36e5) : 'none logged'}</dd></div></dl></div>
        <div className="links" style={{ gridTemplateColumns: '1fr' }}><a href="#/past" style={{ minHeight: 0 }}><b>Would it have been enough last time?</b><span>Your kit against {county ? `${placeName(county)}’s` : 'your county’s'} worst outages.</span></a><a href="#/history" style={{ minHeight: 0 }}><b>Your history</b><span>Outages, drills and battery tests.</span></a></div></section></div></div></>;
}

/** The plan as a string of porch lights. */
function Bulbs({ T }: { T: Task[] }) {
  const W = 1000, n = T.length, x = (i: number) => 40 + i * (W - 80) / (n - 1), y = (i: number) => 16 + 14 * Math.sin(i / (n - 1) * Math.PI);
  return <div className="bulbs"><svg viewBox={`0 0 ${W} 74`} preserveAspectRatio="none" aria-hidden><path className="wire" vectorEffect="non-scaling-stroke" d={`M0 8${T.map((_, i) => `L${x(i)} ${y(i)}`).join('')}L${W} 8`} /></svg>
    {T.map((t, i) => <a key={t.id} href={'#/' + t.go} title={t.name} aria-label={`${t.name}: ${t.done ? 'done' : 'to do'}`} style={{ position: 'absolute', left: x(i) / W * 100 + '%', top: y(i) / 74 * 100 + '%', width: 44, height: 52, marginLeft: -22 }}><svg viewBox="0 0 44 52" className={t.done ? 'lit' : ''}><circle className="halo" cx={22} cy={26} r={24} /><rect x={17} y={2} width={10} height={9} rx={2} fill="var(--ink2)" /><circle className="glass" cx={22} cy={23} r={13} /><path d="M15 20a8 8 0 0 1 6-6" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={.75} /></svg></a>)}</div>;
}
