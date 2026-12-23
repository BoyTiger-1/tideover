import { active, set, useStore } from '../store';
import { Page } from '../ui/bits';
import { go } from '../router';

const L: [string, string, string][] = [['papers', 'Card and letter', 'For the fridge, a wallet, and the electric company.'], ['places', 'Where you’d go', 'Nearby towns that keep their lights.'], ['past', 'Worst nights on record', 'Your kit against your county’s ten worst outages.'], ['history', 'Your history', 'Outages, drills and battery tests.'], ['supply', 'Battery and oxygen', 'What it all runs on, and the monthly test.'], ['home', 'About this home', 'County, where you’d go, how careful to be.'], ['counties', 'County desk', 'For emergency planners: who to call first.'], ['method', 'How the forecast works', 'The tests, and where it fails.'], ['settings', 'Backup and settings', 'Everything stays on this device.']];
export function More() {
  const s = useStore(), h = active(s);
  return <Page title="Everything else" show={140}>{s.households.length > 1 && <fieldset className="seg"><legend>Showing</legend>{s.households.map(q => <label key={q.id}><input type="radio" name="hh" checked={h?.id === q.id} onChange={() => { set(z => ({ ...z, activeId: q.id })); go(''); }} />{q.name || 'Unnamed'}</label>)}</fieldset>}
    <div className="links">{L.map(([p, t, d]) => <a key={p} href={'#/' + p}><b>{t}</b><span>{d}</span></a>)}</div><p className="quiet">Tideover is a planning aid. It is not a medical device and cannot see your street. Follow your clinician’s and supplier’s advice over anything here. If someone is in trouble, call 911.</p></Page>;
}
