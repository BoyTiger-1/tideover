import { useEffect, useState } from 'react';
import type { County } from '../engine/features';
import { CATALOG, type Device, type Source } from '../engine/kit';
import { findDevices } from '../engine/supply';
import { addHousehold, newHousehold, uid, type Cylinder } from '../store';
import { loadCounties, useAsync } from '../data';
import { Art } from '../ui/art';
import { CountyPicker, Text } from '../ui/bits';
import { Icon } from '../ui/icons';
import { go } from '../router';
import { makeBattery, makeDevice, makeGenerator } from '../kitparts';

type Backup = { sources: Source[]; cylinders?: Cylinder[]; flow?: number };
export const BACKUPS: [string, string, string, string, () => Backup][] = [
  ['none', '', 'Nothing yet', 'we’ll plan around that', () => ({ sources: [] })], ['small', 'battery', 'Small power station', 'about 500 Wh', () => ({ sources: [makeBattery(500)] })], ['big', 'battery', 'Big power station', 'about 2,000 Wh', () => ({ sources: [makeBattery(2000)] })],
  ['gen', 'generator', 'A generator', 'and a day of fuel', () => ({ sources: [makeGenerator(24)] })], ['tank', 'tank', 'Oxygen cylinder', 'one E tank, 2 L a minute', () => ({ sources: [], cylinders: [{ id: uid(), size: 'E' as const, psi: 2000, count: 1 }], flow: 2 })],
];
/** Three taps from a stranger to a first answer. Used by the landing page, and when the power goes out before anything is set up. */
export function Start({ preset, onSample, onBusy, onDone }: { preset?: number | null; /** used instead of making a new household */ onDone?: (p: { devices: Device[]; fips: number | null } & Backup) => void; onSample?: () => void; onBusy?: (b: boolean) => void }) {
  const [kind, setKind] = useState<string | null>(null), [back, setBack] = useState<string | null>(null), [more, setMore] = useState(false), [q, setQ] = useState(''), [c, setC] = useState<County | null>(null), cs = useAsync(loadCounties, []);
  const step = !kind ? 0 : !back ? 1 : 2, oxy = kind?.startsWith('o2'); useEffect(() => { onBusy?.(step > 0 || more); }, [step, more]);
  useEffect(() => { if (preset && cs.data) setC(cs.data.find(z => z.fips === preset) ?? null); }, [preset, cs.data]);
  const done = (county: County | null) => { const p = { fips: county?.fips ?? null, devices: [makeDevice(kind!)], ...BACKUPS.find(z => z[0] === back)![4]() }; if (onDone) return onDone(p); addHousehold({ ...newHousehold('Home'), ...p }); go(''); };
  const head = (t: string, sub?: React.ReactNode) => <header><h2>{t}</h2>{sub}</header>, back1 = (f: () => void) => <button className="link" onClick={f}>Back</button>;
  if (step === 0 && more) return <div className="ask">{head('What can’t stop?', back1(() => { setMore(false); setQ(''); }))}<Text label="Search by name or what it does" value={q} onChange={setQ} placeholder="e.g. suction, nebulizer, sleep apnea" /><div className="found" style={{ maxHeight: '30dvh' }}>{findDevices(q).filter(z => z.group === 'Medical').map(z => <button key={z.kind} onClick={() => setKind(z.kind)}><Art k={z.kind} /><span><b>{z.name}</b><small>typically {z.watts} W</small></span><Icon n="plus" /></button>)}{!findDevices(q).some(z => z.group === 'Medical') && <p className="quiet">Nothing by that name. Pick the closest, then put in the real figure from its label.</p>}</div></div>;
  if (step === 0) return <div className="ask">{head('What can’t stop at your place?', onSample && <button className="link" onClick={onSample}>Look around a sample home</button>)}<div className="tiles">{[['o2_5', 'Oxygen concentrator'], ['vent', 'Ventilator'], ['feed', 'Feeding pump']].map(([k, l]) => <button key={k} className="tile" onClick={() => setKind(k)}><Art k={k} />{l}</button>)}<button className="tile" onClick={() => setMore(true)}><Art k="cpap" />Something else</button></div>{onSample && <p className="quiet" style={{ textAlign: 'center' }}>Or scroll down to live through one real night on this street.</p>}</div>;
  if (step === 1) return <div className="ask">{head('If the power failed, what would run it?', back1(() => setKind(null)))}<div className="tiles five">{BACKUPS.filter(z => z[0] !== 'tank' || oxy).map(([k, a, l, sub]) => <button key={k} className="tile" onClick={() => setBack(k)}>{k === 'none' ? <Art k={kind!} on={false} /> : <Art k={a} />}<span>{l}</span><small>{sub}</small></button>)}</div></div>;
  return <div className="ask">{head('Where do you live?', back1(() => setBack(null)))}<form className="where" onSubmit={e => { e.preventDefault(); if (c) done(c); }}><CountyPicker value={c} onPick={setC} label="ZIP code or county. It finds your county’s outage record." /><div className="row"><button className="btn" disabled={!c}>Show me how long I have</button><button type="button" className="btn ghost" onClick={() => done(null)}>Skip for now</button></div></form><p className="quiet">Everything you enter stays on this device. {CATALOG.find(z => z.kind === kind)?.name}: typical figure used until you read the label.</p></div>;
}
