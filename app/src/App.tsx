import { useEffect } from 'react';
import { useRoute, go } from './router';
import { active, useStore, set } from './store';
import { Home } from './views/Home';
import { Kit } from './views/Kit';
import { Out } from './views/Out';
import { Past } from './views/Past';
import { Practice } from './views/Practice';
import { Counties } from './views/Counties';
import { Triage } from './views/Triage';
import { Card } from './views/Card';
import { Log } from './views/Log';
import { Method } from './views/Method';
import { Story } from './views/Story';
import { Settings } from './views/Settings';
import { beginOutage } from './live';

const NAV: [string, string][] = [['', 'Home'], ['kit', 'Kit'], ['past', 'Past outages'], ['practice', 'Practice'], ['counties', 'Counties']];
const MORE: [string, string][] = [['card', 'Emergency card'], ['log', 'Log'], ['method', 'How it works'], ['settings', 'Settings']];

export function App() {
  const s = useStore(), route = useRoute(), hh = active(s), r0 = route[0] === 'triage' ? 'counties' : route[0];
  const out = !!s.outage, dark = out || route[0] === 'story' || (route[0] === '' && !hh);
  useEffect(() => { document.documentElement.dataset.power = dark ? 'out' : 'on'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0C0A09' : '#E4E9EB'); }, [dark]);
  useEffect(() => { scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }, [route.join('/')]);
  const flip = () => {
    if (out) { go('out'); return; }
    if (hh?.fips) { beginOutage(hh); go('out'); } else go('kit/start');
  };
  const V = ({ '': Home, kit: Kit, out: Out, past: Past, practice: Practice, counties: Counties, triage: Triage, card: Card, log: Log, method: Method, settings: Settings, story: Story } as Record<string, React.ComponentType<{ route: string[] }>>)[route[0]];
  return <>
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <header className={dark && !out ? 'top over' : 'top'}>
      <a className="mark" href="#/"><svg viewBox="0 0 64 64" aria-hidden><path d="M6 34 32 9l26 25v24H6z" /><rect x="23" y="34" width="18" height="20" className="lamp" /></svg>Tideover</a>
      <nav className="nav" aria-label="Main">{NAV.map(([p, l]) => <a key={p} href={'#/' + p} aria-current={r0 === p ? 'page' : undefined}>{l}</a>)}</nav>
      {s.households.length > 1 && <select className="who" aria-label="Household" value={hh?.id} onChange={e => set(q => ({ ...q, activeId: e.target.value }))}>{s.households.map(h => <option key={h.id} value={h.id}>{h.name || 'Unnamed household'}</option>)}</select>}
      <button className="breaker" aria-pressed={out} onClick={flip}><span className="sw" aria-hidden><i /></span><span>{out ? 'Power is out' : 'Power is on'}</span></button>
    </header>
    <main id="main" tabIndex={-1}>{V ? <V route={route} /> : <section className="page"><h1>Nothing at this address</h1><p><a href="#/">Go home</a></p></section>}</main>
    <footer className="foot"><nav aria-label="More">{MORE.map(([p, l]) => <a key={p} href={'#/' + p} aria-current={r0 === p ? 'page' : undefined}>{l}</a>)}</nav>
      <p>Tideover is a planning aid. It is not a medical device and cannot see your street. If someone is in trouble, call 911.</p></footer>
  </>;
}
