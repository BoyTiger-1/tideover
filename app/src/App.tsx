import { useEffect } from 'react';
import { go, useRoute } from './router';
import { active, modeOf, set, undo, useStore, useUndo, type Mode } from './store';
import { beginOutage } from './live';
import { SceneProvider } from './scene/Scene';
import { NightProvider } from './ui/Night';
import { Icon } from './ui/icons';
import { Landing } from './views/Landing';
import { Today } from './views/Today';
import { Storm } from './views/Storm';
import { Now } from './views/Now';
import { Stretch } from './views/Stretch';
import { Leave } from './views/Leave';
import { Call } from './views/Call';
import { Kit } from './views/Kit';
import { Supply } from './views/Supply';
import { Practice } from './views/Practice';
import { Drill } from './views/Drill';
import { People } from './views/People';
import { Papers } from './views/Papers';
import { History } from './views/History';
import { Past } from './views/Past';
import { Places } from './views/Places';
import { Counties } from './views/Counties';
import { Triage } from './views/Triage';
import { Plan } from './views/Plan';
import { Yes } from './views/Yes';
import { More } from './views/More';
import { HomeDetails } from './views/HomeDetails';
import { Settings } from './views/Settings';
import { Method } from './views/Method';

type Tab = [string, string, string];
/** Each state has its own app: other tabs, other colours, another first screen. */
const TABS: Record<Mode, Tab[]> = {
  on: [['', 'Today', 'home'], ['kit', 'Devices', 'plug'], ['practice', 'Practice', 'watch'], ['people', 'People', 'people'], ['more', 'More', 'more']],
  storm: [['', 'Countdown', 'storm'], ['supply', 'Charge', 'battery'], ['places', 'Where to', 'pin'], ['people', 'People', 'people'], ['more', 'More', 'more']],
  out: [['', 'Now', 'moon'], ['stretch', 'Stretch', 'battery'], ['leave', 'Leave', 'car'], ['call', 'Call', 'phone']],
};
const HOME: Record<Mode, React.ComponentType<{ route: string[] }>> = { on: Today, storm: Storm, out: Now };
const VIEWS: Record<string, React.ComponentType<{ route: string[] }>> = { kit: Kit, supply: Supply, practice: Practice, drill: Drill, people: People, papers: Papers, history: History, past: Past, places: Places, counties: Counties, triage: Triage, plan: Plan, yes: Yes, more: More, home: HomeDetails, settings: Settings, method: Method, stretch: Stretch, leave: Leave, call: Call, ready: Storm, start: Landing, night: Landing };
/** Addresses from earlier versions, so links people already have keep working. */
const OLD: Record<string, string> = { out: '', card: 'papers', log: 'history', story: 'night' };
const PARENT: Record<string, string> = { drill: 'practice', past: 'more', history: 'more', papers: 'more', home: 'more', settings: 'more', method: 'more', counties: 'more', triage: 'more' };
/** Pages that look down on the county map instead of along the street. */
const MAPS = ['places', 'counties', 'triage'];

export function powerOut() { beginOutage(null); go(''); }

export function App() {
  const s = useStore(), raw = useRoute(), route = raw[0] in OLD ? [OLD[raw[0]], ...raw.slice(1)] : raw, h = active(s), mode = modeOf(s), page = route[0];
  const guest = page === 'plan' || page === 'yes', landing = page === 'start' || page === 'night' || (page === '' && !h && mode === 'on'), bare = guest || landing, shown: Mode = guest || page === 'night' ? 'on' : page === 'ready' ? 'storm' : mode;
  useEffect(() => { document.documentElement.dataset.mode = shown; document.querySelector('meta[name=theme-color]')?.setAttribute('content', { on: '#4C9BE0', storm: '#25224F', out: '#070B1E' }[shown]); }, [shown]);
  useEffect(() => { document.documentElement.toggleAttribute('data-map', MAPS.includes(page)); }, [page]);
  useEffect(() => { scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }, [route.join('/')]);
  const V = landing ? Landing : page === '' ? HOME[mode] : VIEWS[page], tabs = TABS[mode], here = tabs.some(t => t[0] === page) ? page : PARENT[page] ?? page;
  const tab = ([p, l, i]: Tab) => <a key={p} href={'#/' + p} aria-current={here === p ? 'page' : undefined}><Icon n={i} /><span>{l}</span></a>;
  return <SceneProvider hidden={MAPS.includes(page)}>
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    {!bare && <nav className={'bar ' + mode} aria-label="Main">
      <a className="mark" href="#/" aria-label="Tideover home"><Mark /></a>
      {mode === 'out' ? tabs.map(tab) : <>{tabs.slice(0, 2).map(tab)}<button className="oops" onClick={powerOut}><i><Icon n="bolt" s={28} /></i><span>Power’s out</span></button>{tabs.slice(2).map(tab)}</>}
    </nav>}
    <main id="main" tabIndex={-1} className={bare ? 'bare' : undefined}>{V ? MAPS.includes(page) ? <NightProvider><V route={route} key={page} /></NightProvider> : <V route={route} key={landing ? 'landing' : page === '' ? mode : page} /> : <div className="hero"><div className="say"><h1>Nothing lives at this address</h1><p><a className="btn" href="#/">Go home</a></p></div></div>}</main>
    <Toast />
  </SceneProvider>;
}
export const Mark = () => <svg viewBox="0 0 48 48" width={40} height={40} aria-hidden><path d="M7 23 24 8l17 15v16a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z" fill="#D7604F" /><path d="M10 25h28v14a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="#FFE1A8" /><rect x={17} y={27} width={14} height={11} rx={2.5} fill="#FFB020" /><path d="M5 24 24 7l19 17" fill="none" stroke="#A63F3C" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Toast() {
  const u = useUndo(); return <div className="toastbox" aria-live="polite">{u && <div className="toast"><span>{u.label}</span><button onClick={undo}>Undo</button></div>}</div>;
}
/** The big three-way switch. It is the first thing on every home screen. */
export function Modes({ onEnd }: { onEnd?: () => void }) {
  const s = useStore(), m = modeOf(s), to = (n: Mode) => {
    if (n === m) return; if (n === 'out') return powerOut();
    if (m === 'out') return onEnd?.();
    set(q => ({ ...q, storm: n === 'storm' ? { since: Date.now(), done: [] } : null })); go('');
  };
  return <div className="modes" role="group" aria-label="What is happening">{([['on', 'Power on', 'sun'], ['storm', 'Storm coming', 'storm'], ['out', 'Power out', 'moon']] as const).map(([k, l, i]) => <button key={k} aria-pressed={m === k} onClick={() => to(k)}><Icon n={i} s={22} /><span>{l}</span></button>)}</div>;
}
