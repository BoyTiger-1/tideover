import { useMemo, useState } from 'react';
import { fetchShelters, loadCounties, loadHospitals, loadNear, useAsync } from '../data';
import { driveMin, keptTable, kmBetween, suggest, type Place } from '../engine/places';
import type { County } from '../engine/features';
import { active, updateHousehold, useStore } from '../store';
import { Blank, CountyPicker, Failed, Loading } from '../ui/bits';
import { over, phone, Stage, useMap } from '../ui/Night';
import { world } from '../ui/sky';
import { tel } from '../ui/download';
import { dur, placeName } from '../ui/format';

const mi = (km: number) => Math.round(km * .621);
/** The map is lit by reliability: the share of this county's worst outages in which each neighbor kept its lights. */
export function Places() {
  const h = active(useStore()), [here, setHere] = useState<County | null>(null), cs = useAsync(loadCounties, []);
  const home = cs.data?.find(c => c.fips === h?.fips) ?? here;
  if (cs.error) return <Blank title="Where to go"><Failed what="county data" error={cs.error} /></Blank>;
  if (!cs.data) return <Blank title="Where to go"><Loading what="county data" /></Blank>;
  if (!home) return <Blank title="Where would you go?" body="Some towns lose power whenever you do. Others keep their lights. Tell us where you live and we will look at what happened next door in your county’s worst outages."><CountyPicker value={null} onPick={setHere} /></Blank>;
  return <Map_ key={home.fips} home={home} all={cs.data} />;
}

function Map_({ home, all }: { home: County; all: County[] }) {
  const h = active(useStore()), near = useAsync(() => loadNear(home.fips), [home.fips]), hosp = useAsync(loadHospitals, []), sh = useAsync(() => fetchShelters(home.lat, home.lon), [home.fips]);
  const by = useMemo(() => new Map(all.map(c => [c.fips, c])), [all]), table = useMemo(() => near.data ? keptTable(near.data) : [], [near.data]), km = (f: number) => kmBetween(home, by.get(f)!);
  const good = useMemo(() => suggest(table, km), [table]), [sel, setSel] = useState<number | null>(h?.destFips ?? null), [hov, setHov] = useState<number | null>(null);
  const first = sel ?? good[0]?.fips ?? null, cur = table.find(p => p.fips === first), c = first ? by.get(first) : undefined, self = first === home.fips, hv = hov ? table.find(p => p.fips === hov) : undefined;
  const hs = useMemo(() => c && hosp.data ? hosp.data.map(q => ({ q, d: kmBetween({ lat: q[4], lon: q[5] }, c), home: kmBetween({ lat: q[4], lon: q[5] }, home) })).filter(q => q.d < 45).sort((a, b) => a.home - b.home).slice(0, 3) : [], [c, hosp.data, home]);
  const open = useMemo(() => sh.data?.map(q => ({ q, d: kmBetween(q, home) })).filter(q => q.d < 250).sort((a, b) => a.d - b.d) ?? [], [sh.data, home]);
  useMap(() => {
    const [x, y] = world(home.lon, home.lat), dark = new Map<number, number>([[home.fips, 1]]); for (const p of table) if (p.storms) dark.set(p.fips, 1 - p.kept / p.storms);
    const known = new Set([home.fips, ...table.filter(p => p.storms >= 4).map(p => p.fips)]), mid = c && !self ? { lon: (home.lon + c.lon) / 2, lat: (home.lat + c.lat) / 2 } : home, o = over(mid, 400, 1.25, 0);
    return { ...o, tint: new Map(table.filter(p => p.storms >= 4).map(p => [p.fips, .06 + .5 * (p.kept / p.storms) ** 2])), off: phone() ? [0, .42] : [.13, .02], dark, dim: f => table.length > 0 && !known.has(f), outline: c ? [c.fips] : [], hover: hov, marks: [{ x, y, kind: 'home', label: 'You' }, ...(c && !self ? [{ x: world(c.lon, c.lat)[0], y: world(c.lon, c.lat)[1], kind: 'place' as const, label: c.name }] : [])] };
  }, [home, table, first, hov]);
  const save = () => { if (h && c) updateHousehold(h.id, { destFips: c.fips, travelMin: Math.max(driveMin(km(c.fips)), 15), destination: h.destFips === c.fips ? h.destination : h.destination && h.destFips === undefined ? h.destination : `Somewhere in ${placeName(c)}` }); };
  const say = (p: Place) => `kept its lights in ${p.kept} of ${p.storms}`;
  return <><Stage className="places" onHover={setHov} onPick={f => table.some(p => p.fips === f) && setSel(f)} label="Map of nearby counties, brighter where the lights stayed on">
    <div className="panel"><h1>When {home.name} goes dark, who keeps their lights?</h1>
      {near.loading ? <Loading what="nearby records" /> : near.error ? <Failed what="nearby records" error={near.error} /> : !table.length ? <p className="lead">There aren’t enough records for {placeName(home)} to say. Choose somewhere at least an hour away, and ring first.</p> : <>
        <p className="lead">{good.length ? `Nearest counties that usually did, out of your ${near.data!.hit.length} worst outages since 2018.` : 'No county within 160 miles kept its lights in even half of your worst outages. Plan for a longer trip, or go before the storm.'} The brighter a county, the more often it stayed on. Tap one to check it.</p>
        <ul className="picks">{good.map(p => <li key={p.fips}><button aria-pressed={p.fips === first} onClick={() => setSel(p.fips)}><span>{placeName(by.get(p.fips)!)}</span><Dots hits={p.hits} /><small>{mi(km(p.fips))} mi</small></button></li>)}</ul>
        <div><CountyPicker value={null} onPick={q => setSel(q.fips)} label="Where does your friend or relative live?" /></div></>}</div>
    {c && <aside className="panel right" aria-live="polite"><h2>{placeName(c)}</h2>
      {self ? <p>This is your own county. If you both lose power together, it can’t help you.</p> : cur ? <><p className={cur.storms && cur.kept / cur.storms < .5 ? 'bad' : ''}>{cur.storms < 4 ? 'Too few records to judge.' : `It ${say(cur)} of your county’s worst outages.${cur.worst >= 20 ? ` In the worst of them, ${cur.worst} of 100 customers there were out too.` : ''}`}</p><Dots hits={cur.hits} big />
        <p className="quiet">About {mi(km(c.fips))} miles in a straight line. Allow {dur(driveMin(km(c.fips)) / 60)} in storm traffic, and check the route yourself.</p></> : <p>{Math.round(km(c.fips)) > 260 ? `It is ${mi(km(c.fips))} miles away, too far for the two to usually share a storm.` : 'No records to compare.'}</p>}
      {h && !self && <button className="btn" onClick={save} disabled={h.destFips === c.fips}>{h.destFips === c.fips ? 'This is your plan' : 'Make this the plan'}</button>}
      <h3>Emergency departments nearby</h3>{hs.length ? <ul className="calls plainlist">{hs.map(({ q }) => <li key={q[0] + q[1]}><a href={tel(q[3])}>{q[0]}</a><small>{q[1]}, {q[2]}, {q[3]}</small></li>)}</ul> : <p className="quiet">{hosp.loading ? 'Looking…' : 'None on Medicare’s list within 28 miles of the county’s center.'}</p>}</aside>}
    {hv && hov !== first && <p className="hovtip">{placeName(by.get(hov!)!)} {hv.storms < 4 ? 'has too few records' : say(hv)}</p>}
  </Stage>
  <div className="sheet cols"><section className="gap"><h2>Shelters open right now</h2>{sh.loading ? <Loading what="FEMA’s list" /> : sh.error ? <p>FEMA’s shelter list can’t be reached. Call 211, or text SHELTER and your ZIP code to 43362.</p> : open.length ? <ul className="calls plainlist">{open.slice(0, 6).map(({ q, d }) => <li key={q.name + q.city}><span>{q.name}</span><small>{q.address}, {q.city}, {mi(d)} miles away</small></li>)}</ul> : <p>None within 150 miles on FEMA’s list. Call 211 to ask about shelters that take people on medical equipment.</p>}</section>
    <section className="gap"><h2>Before you count on a place</h2><p>Ring first and ask whether they have power, a generator, and a free outlet for medical equipment. Most shelters are not set up for it.</p><p className="quiet">A county kept its lights if fewer than 5 in 100 customers there were out at any hour of the 12 after your county’s peak. Records are county-wide, so one street can still be dark. Hospitals are from Medicare’s list of those with an emergency department. An emergency department is for emergencies. If someone is struggling to breathe, call 911.</p></section></div></>;
}
/** One window per storm: lit if the place kept its lights, dark if it went out too. */
const Dots = ({ hits, big }: { hits: (number | null)[]; big?: boolean }) => <span className={'dots' + (big ? ' big' : '')} aria-hidden>{hits.map((q, i) => <i key={i} className={q === null ? 'na' : q < 5 ? 'lit' : ''} />)}</span>;
