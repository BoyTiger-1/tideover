import { useEffect, useState, useRef } from 'react';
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
import { Ready } from './views/Ready';
import { Places } from './views/Places';
import { Plan } from './views/Plan';
import { NightProvider } from './ui/Night';

const NAV: [string, string][] = [['', 'Home'], ['kit', 'Kit'], ['past', 'Past outages'], ['places', 'Where to go'], ['ready', 'Before a storm'], ['practice', 'Practice'], ['counties', 'Counties']];
const MORE: [string, string][] = [['card', 'Card and link'], ['log', 'Log'], ['method', 'How it works'], ['settings', 'Settings']];

export function App() {
  const s = useStore(), route = useRoute(), hh = active(s), r0 = route[0] === 'triage' ? 'counties' : route[0];
  const out = !!s.outage, story = route[0] === 'story' || (route[0] === '' && !hh), [solid, setSolid] = useState(false);
  useEffect(() => { const f = () => setSolid(scrollY > 40); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  useEffect(() => { scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }, [route.join('/')]);
  const nav = useRef<HTMLElement>(null);
  // On a phone the menu scrolls sideways: bring the current page into view.
  useEffect(() => { const n = nav.current, c = n?.querySelector<HTMLElement>('[aria-current]'); if (n && c && n.scrollWidth > n.clientWidth) n.scrollLeft = c.offsetLeft - n.clientWidth / 2 + c.offsetWidth / 2; }, [r0]);
  const flip = () => {
    if (out) { go('out'); return; }
    if (hh?.fips) { beginOutage(hh); go('out'); } else go('kit/start');
  };
  const V = ({ '': Home, kit: Kit, out: Out, past: Past, practice: Practice, counties: Counties, triage: Triage, card: Card, ready: Ready, places: Places, plan: Plan, log: Log, method: Method, settings: Settings, story: Story } as Record<string, React.ComponentType<{ route: string[] }>>)[route[0]];
  return <NightProvider hidden={story}>
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <header className={'top' + (solid && !story ? ' solid' : '')}>
      <a className="mark" href="#/"><svg viewBox="0 0 64 64" aria-hidden><path d="M6 34 32 9l26 25v24H6z" /><rect x="23" y="34" width="18" height="20" className="lamp" /></svg>Tideover</a>
      <nav className="nav" aria-label="Main" ref={nav}>{NAV.map(([p, l]) => <a key={p} href={'#/' + p} aria-current={r0 === p ? 'page' : undefined}>{l}</a>)}</nav>
      {s.households.length > 1 && <select className="who" aria-label="Household" value={hh?.id} onChange={e => set(q => ({ ...q, activeId: e.target.value }))}>{s.households.map(h => <option key={h.id} value={h.id}>{h.name || 'Unnamed household'}</option>)}</select>}
      <button className="breaker" aria-pressed={out} onClick={flip}><span className="sw" aria-hidden><i /></span><span>{out ? 'Power is out' : 'Power is on'}</span></button>
    </header>
    <main id="main" tabIndex={-1}>{V ? <V route={route} /> : <section className="page"><h1>Nothing at this address</h1><p><a href="#/">Go home</a></p></section>}</main>
    <footer className="foot"><nav aria-label="More">{MORE.map(([p, l]) => <a key={p} href={'#/' + p} aria-current={r0 === p ? 'page' : undefined}>{l}</a>)}</nav>
      <p>Tideover is a planning aid. It is not a medical device and cannot see your street. If someone is in trouble, call 911.</p></footer>
  </NightProvider>;
}
