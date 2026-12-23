import { CATALOG, type Device, type Source } from './engine/kit';
import { uid } from './store';
export const makeBattery = (wh: number): Source => ({ id: uid(), kind: 'battery', name: 'Portable power station', wh, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 });
export const makeGenerator = (fuelH = 8): Source => ({ id: uid(), kind: 'generator', name: 'Generator', wh: 0, qty: 1, chargePct: 100, fuelH, maxW: 2000 });
export const makeDevice = (kind: string): Device => { const { group: _g, ...c } = CATALOG.find(q => q.kind === kind)!; return { ...c, id: uid(), internalH: 0, tankH: 0, on: true }; };
