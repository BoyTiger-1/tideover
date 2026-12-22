import { fetchAlerts, loadHistory, loadNear, useAsync } from '../data';
import { darkAfter, PASS } from '../engine/decide';
import { runway } from '../engine/kit';
import { active, useStore } from '../store';
import { useCounty } from '../ui/bits';
import { over, Stage, useNight, wholeUS } from '../ui/Night';
import { world } from '../ui/sky';
import { dur, localHour, placeName } from '../ui/format';
import { Story } from './Story';

const Rows = ({ rows }: { rows: [string, string, React.ReactNode][] }) => <ul className="rows">{rows.map(([to, t, d]) => <li key={to}><a href={'#/' + to}><h2>{t}</h2><p>{d}</p></a></li>)}</ul>;

export function Home() {
  const h = active(useStore());
  if (!h) return <><Story /><div className="page body"><Rows rows={[
    ['kit', 'See how long you have', 'Three blanks: where you live, what can’t stop, what backs it up. Then run that kit through your county’s ten worst outages since 2018.'],
    ['ready', 'Check what’s coming', 'The Weather Service forecast for your county, turned into a time to have everything charged by.'],
    ['places', 'Choose where to go', 'The towns near you that kept their lights when yours went out.'],
    ['triage', 'For the county desk', 'Paste tonight’s outage counts. See where the most people on powered equipment are likely to be dark by morning.']]} /></div></>;
  return <Mine />;
}

function Mine() {
  const s = useStore(), h = active(s)!, { county } = useCounty(h.fips);
  const hist = useAsync(() => h.fips ? loadHistory(h.fips) : Promise.resolve(null), [h.fips]), al = useAsync(() => county && navigator.onLine ? fetchAlerts(county) : Promise.resolve(null), [county?.fips]);
  // Fetched here so that “Where to go” is already on the device when the internet is down.
  useAsync(() => h.fips ? loadNear(h.fips).catch(() => null) : Promise.resolve(null), [h.fips]);
  const R = runway(h.devices, h.sources, localHour(Date.now())), crit = h.devices.some(d => d.critical && d.on), n = hist.data?.length ?? 0, passes = hist.data?.filter(e => darkAfter(e, R) <= PASS).length ?? 0;
  const weather = !county ? '' : al.loading ? 'Checking the Weather Service…' : al.error || !al.data ? 'Could not reach the Weather Service.' : al.data.names.length ? `${al.data.names.join(', ')} in ${placeName(county)} right now.` : `No weather alerts for ${placeName(county)} right now.`;
  useNight(() => { if (!county) return { ...wholeUS(), amber: true }; const [x, y] = world(county.lon, county.lat); return { ...over(county, 110, .52), amber: true, marks: [{ x, y, kind: 'home', label: h.name || 'You' }] }; }, [county, h.name]);
  // The first thing still missing is the one worth doing next.
  const todo: [string, string, string][] = [
    ...(!h.fips ? [['kit/start', 'Add your county', 'Everything else depends on it.'] as [string, string, string]] : []),
    ...(!crit ? [['kit', 'Add what has to stay on', 'So we can work out how long you have.'] as [string, string, string]] : []),
    ...(crit && !h.destination ? [['places', 'Choose where you would go', 'We can show you which towns nearby keep their lights.'] as [string, string, string]] : []),
    ...(crit && !h.contacts.length ? [['kit', 'Add someone to call', 'They go on the emergency card and the link.'] as [string, string, string]] : []),
  ], next = todo[0] ?? ['past', n ? `This kit gets through ${passes} of ${n}` : 'Test this kit', `${county?.name ?? 'Your county'}’s worst outages since 2018, replayed against it.`];
  return <Stage className="mine"><div className="panel">
    <h1>{!h.fips ? 'Add the county to get started' : !crit ? 'Add what has to stay on' : R >= 168 ? 'Over a week without the grid' : `${dur(R)} without the grid`}</h1><p className="lead">{weather}</p>
    <a className="nextup" href={'#/' + next[0]}><b>{next[1]}</b><span>{next[2]}</span></a></div>
    <ul className="tiles">{([['kit', 'Kit', crit ? `${h.devices.filter(d => d.on).length} devices, ${h.sources.length} ${h.sources.length === 1 ? 'source' : 'sources'} of backup` : 'Nothing essential listed'], ['places', 'Where to go', h.destination || 'Not chosen yet'], ['ready', 'Before a storm', 'Forecast and a charge-by time'], ['practice', 'Practice', 'Nine real storms'], ['card', 'Card and link', 'For the fridge, or for a phone'], ['log', 'Log', s.log.length ? `${s.log.length} so far` : 'Empty']] as const).map(([p, t, d]) => <li key={p}><a href={'#/' + p}><b>{t}</b><span>{d}</span></a></li>)}</ul></Stage>;
}
