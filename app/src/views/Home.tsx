import { fetchAlerts, loadHistory, useAsync } from '../data';
import { darkAfter, PASS } from '../engine/decide';
import { runway } from '../engine/kit';
import { active, useStore } from '../store';
import { useCounty } from '../ui/bits';
import { dur, localHour, placeName } from '../ui/format';
import { Story } from './Story';

const Rows = ({ rows }: { rows: [string, string, React.ReactNode][] }) => <ul className="rows">{rows.map(([to, t, d]) => <li key={to}><a href={'#/' + to}><h2>{t}</h2><p>{d}</p></a></li>)}</ul>;

export function Home() {
  const s = useStore(), h = active(s), { county } = useCounty(h?.fips);
  const hist = useAsync(() => h?.fips ? loadHistory(h.fips) : Promise.resolve(null), [h?.fips]);
  const al = useAsync(() => county && navigator.onLine ? fetchAlerts(county) : Promise.resolve(null), [county?.fips]);
  if (!h) return <><Story /><div className="page"><Rows rows={[
    ['kit', 'Before', 'List what has to stay on and what backs it up. Then run that kit through your county’s ten worst outages since 2018.'],
    ['practice', 'During', 'Flip the switch at the top. You get the odds hour by hour and one time to be out of the door. It works with no signal.'],
    ['triage', 'For the county desk', 'Paste tonight’s outage counts. See where the most people on powered equipment are likely to be dark by morning.']]} /></div></>;
  const R = runway(h.devices, h.sources, localHour(Date.now())), crit = h.devices.some(d => d.critical && d.on), n = hist.data?.length ?? 0, passes = hist.data?.filter(e => darkAfter(e, R) <= PASS).length ?? 0;
  const weather = !county ? 'Set a county to see its warnings.' : al.loading ? 'Checking the Weather Service…' : al.error || !al.data ? 'Could not reach the Weather Service.' : al.data.names.length ? `${al.data.names.join(', ')} in ${placeName(county)} right now.` : `No weather alerts for ${placeName(county)} right now.`;
  return <div className="page"><p className="meta">{h.name || 'This household'}</p>
    <h1 className="xl">{!h.fips ? 'Add the county to get started.' : !crit ? 'Add what has to stay on.' : `${dur(R)} without the grid.`}</h1>
    <p className="lead">{weather}</p>
    <Rows rows={[
      [h.fips ? 'kit' : 'kit/start', 'Kit', crit ? `${h.devices.length} devices and ${h.sources.length} ${h.sources.length === 1 ? 'source' : 'sources'} of backup power.` : 'Nothing essential listed yet.'],
      ['past', 'Past outages', n && crit ? `This kit gets through ${passes} of the ${n} worst outages ${county?.name ?? ''} has had since 2018.` : 'Test the kit against what your county has been through.'],
      ['practice', 'Practice', 'Live through a real storm hour by hour before you have to.'],
      ['card', 'Emergency card', 'One printed page for the fridge door.'],
      ['log', 'Log', s.log.length ? `${s.log.length} so far. The last one took ${dur((s.log[0].endedAt - s.log[0].startedAt) / 3600e3)}.` : 'Outages you go through are kept here with the forecast you were given.'],
      ['story', 'The Beryl story', 'One home, one battery, one real hurricane.']]} /></div>;
}
