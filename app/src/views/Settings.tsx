import { useState } from 'react';
import { active, addHousehold, clearAll, newHousehold, parseState, replaceAll, sampleHousehold, set, useStore } from '../store';
import { useNight, wholeUS } from '../ui/Night';
import { download } from './Triage';
import { go } from '../router';

export function Settings() {
  const s = useStore(), [msg, setMsg] = useState(''), [sure, setSure] = useState(false), cur = active(s);
  useNight(() => ({ ...wholeUS([.5, 0], 7600), amber: true }), []);
  return <div className="page settings"><div className="head"><h1>Everything stays in this browser</h1><p className="lead">There is no account and no server. Your plan leaves this device only when you export it or send a link.</p></div>
    <section className="block"><h2>Households</h2><p className="quiet">Look after more than one person? Keep a kit for each and switch at the top of the screen.</p>
      <ul className="plain">{s.households.map(h => <li key={h.id}><span>{h.name || 'Unnamed household'}{h.id === cur?.id && ' (showing)'}</span><button className="link" onClick={() => { set(q => ({ ...q, activeId: h.id })); go('kit'); }}>Open</button><button className="link" onClick={() => { if (confirm(`Remove ${h.name || 'this household'} and its kit?`)) set(q => ({ ...q, households: q.households.filter(z => z.id !== h.id), activeId: null, outage: q.outage?.householdId === h.id ? null : q.outage })); }}>Remove<span className="vh"> {h.name}</span></button></li>)}</ul>
      <div className="row"><button className="btn ghost" onClick={() => { addHousehold(newHousehold('New household')); go('kit/start'); }}>Add a household</button><button className="btn ghost" onClick={() => { addHousehold(sampleHousehold()); go('kit'); }}>Add the sample household</button></div></section>
    <section className="block"><h2>Backup</h2><div className="row"><button className="btn ghost" onClick={() => download('tideover-backup.json', JSON.stringify(s, null, 1), 'application/json')}>Save a backup file</button>
      <label className="btn ghost filebtn">Restore from a file<input type="file" accept="application/json,.json" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { replaceAll(parseState(await f.text())); setMsg('Restored.'); } catch (x) { setMsg('Could not restore: ' + (x as Error).message); } }} /></label></div>{msg && <p className="notice" role="status">{msg}</p>}</section>
    <section className="block"><h2>Erase</h2>{sure ? <div className="row"><button className="btn danger" onClick={() => { clearAll(); setSure(false); go(''); }}>Yes, erase everything</button><button className="btn ghost" onClick={() => setSure(false)}>Keep it</button></div> : <button className="btn ghost" onClick={() => setSure(true)}>Erase everything on this device</button>}</section>
  </div>;
}
