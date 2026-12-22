/** How long the equipment keeps running. Energy accounting only: no clinical judgement lives here. */
export interface Device {
  id: string; kind: string; name: string; watts: number;
  /** hours per day it runs */
  hoursPerDay: number;
  /** night = its hours are centred on 2:30 am */
  when: 'any' | 'night';
  critical: boolean;
  /** hours on its own built-in battery */
  internalH: number;
  /** hours covered without electricity, e.g. an oxygen cylinder */
  tankH: number;
  on: boolean;
}
export interface Source {
  id: string; kind: 'battery' | 'generator'; name: string;
  wh: number; qty: number; chargePct: number;
  /** generator or car inverter */
  fuelH: number; maxW: number;
}
export const INVERTER_EFF = 0.85;
export const CAP_H = 168;

export const usableWh = (s: Source[]) => s.filter(q => q.kind === 'battery').reduce((a, q) => a + q.wh * q.qty * (q.chargePct / 100) * INVERTER_EFF, 0);

/** Hours of use between clock hours a and a+R for a device. `a` is local hour of day, 0-24. */
export function dutyHours(d: Device, a: number, R: number): number {
  const h = Math.min(24, Math.max(0, d.hoursPerDay));
  if (d.when === 'any' || h >= 24) return (R * h) / 24;
  const s = 2.5 - h / 2; let sum = 0;
  for (let day = -1; day <= Math.ceil((a + R) / 24); day++) {
    const x = Math.max(a, day * 24 + s), y = Math.min(a + R, day * 24 + s + h);
    if (y > x) sum += y - x;
  }
  return sum;
}

function generatorHours(devs: Device[], src: Source[]): number {
  const load = devs.reduce((a, d) => a + d.watts, 0);
  return src.filter(q => q.kind === 'generator' && q.maxW >= load).reduce((a, q) => a + q.fuelH * q.qty, 0);
}

function whNeeded(d: Device, start: number, R: number): number {
  const spare = d.critical ? d.internalH + d.tankH : d.internalH;
  return d.watts * Math.max(0, dutyHours(d, start, R) - spare);
}

/**
 * Longest R for which the shared batteries can cover every switched-on device, after each one's own
 * battery or cylinder. Stated as a budget, so it does not depend on the order things are used in.
 */
export function runway(devices: Device[], sources: Source[], startHour: number): number {
  const on = devices.filter(d => d.on && d.watts > 0);
  if (!on.some(d => d.critical)) return CAP_H;
  const G = generatorHours(on, sources), pool = usableWh(sources), step = 1 / 12;
  const fits = (R: number) => on.reduce((a, d) => a + whNeeded(d, (startHour + G) % 24, R), 0) <= pool + 1e-6;
  let n = 0;
  while (n * step < CAP_H - G && fits((n + 1) * step)) n++;
  return Math.min(CAP_H, G + n * step);
}

/** Share of the shared batteries left t hours in, and whether a device is running on its own battery, a cylinder, the wall supply or nothing. */
export function burn(devices: Device[], sources: Source[], startHour: number) {
  const on = devices.filter(d => d.on && d.watts > 0), G = generatorHours(on, sources), pool = usableWh(sources), R = runway(devices, sources, startHour), a = (startHour + G) % 24;
  return {
    R, generatorH: G,
    left: (t: number) => t <= G ? 1 : pool <= 0 ? 0 : Math.max(0, 1 - on.reduce((s, d) => s + whNeeded(d, a, t - G), 0) / pool),
    state: (d: Device, t: number): 'off' | 'idle' | 'own' | 'shared' | 'dead' => {
      if (!d.on || d.watts <= 0) return 'off';
      if (dutyHours(d, startHour, t + .5) - dutyHours(d, startHour, t) < .01) return 'idle';
      if (t >= R) return 'dead';
      return t >= G && dutyHours(d, a, t - G) < (d.critical ? d.internalH + d.tankH : d.internalH) ? 'own' : 'shared';
    },
  };
}

export interface Saving { id: string; name: string; gain: number }
/** Hours gained by switching off each thing marked as able to wait. */
export function savings(devices: Device[], sources: Source[], startHour: number): Saving[] {
  const base = runway(devices, sources, startHour);
  return devices.filter(d => d.on && !d.critical).map(d => ({
    id: d.id, name: d.name, gain: runway(devices.map(q => q.id === d.id ? { ...q, on: false } : q), sources, startHour) - base,
  })).filter(s => s.gain > 0.05).sort((a, b) => b.gain - a.gain);
}

export const withExtra = (sources: Source[], wh: number): Source[] =>
  wh > 0 ? [...sources, { id: '+', kind: 'battery', name: 'extra', wh, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 }] : sources;

/** Starting values. Watts: University of Colorado Denver CIDE backup power calculator, read 22 Dec 2026. */
export const CATALOG: { kind: string; name: string; watts: number; hoursPerDay: number; when: 'any' | 'night'; critical: boolean; group: 'Medical' | 'Household' }[] = [
  { kind: 'o2_5', name: 'Oxygen concentrator, 5 L', watts: 300, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'o2_10', name: 'Oxygen concentrator, 10 L', watts: 600, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'vent', name: 'Ventilator', watts: 50, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'vent_h', name: 'Ventilator with humidifier', watts: 100, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'cpap', name: 'CPAP or BiPAP', watts: 55, hoursPerDay: 8, when: 'night', critical: true, group: 'Medical' },
  { kind: 'cpap_h', name: 'CPAP or BiPAP, heated humidifier', watts: 150, hoursPerDay: 8, when: 'night', critical: true, group: 'Medical' },
  { kind: 'suction', name: 'Suction machine', watts: 50, hoursPerDay: 1, when: 'any', critical: true, group: 'Medical' },
  { kind: 'feed', name: 'Feeding pump', watts: 30, hoursPerDay: 12, when: 'any', critical: true, group: 'Medical' },
  { kind: 'infusion', name: 'IV infusion pump', watts: 15, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'neb', name: 'Nebulizer', watts: 125, hoursPerDay: 1, when: 'any', critical: true, group: 'Medical' },
  { kind: 'cough', name: 'Cough assist', watts: 200, hoursPerDay: 0.5, when: 'any', critical: true, group: 'Medical' },
  { kind: 'monitor', name: 'Patient monitor', watts: 50, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'mattress', name: 'Alternating pressure mattress', watts: 30, hoursPerDay: 24, when: 'any', critical: true, group: 'Medical' },
  { kind: 'chair', name: 'Power wheelchair charging', watts: 650, hoursPerDay: 1, when: 'any', critical: false, group: 'Medical' },
  { kind: 'aac', name: 'Speech (AAC) device', watts: 30, hoursPerDay: 4, when: 'any', critical: false, group: 'Medical' },
  { kind: 'minifridge', name: 'Mini fridge', watts: 45, hoursPerDay: 24, when: 'any', critical: false, group: 'Household' },
  { kind: 'fridge', name: 'Full-size fridge', watts: 75, hoursPerDay: 24, when: 'any', critical: false, group: 'Household' },
  { kind: 'fan', name: 'Table fan', watts: 60, hoursPerDay: 12, when: 'any', critical: false, group: 'Household' },
  { kind: 'router', name: 'Internet router', watts: 10, hoursPerDay: 24, when: 'any', critical: false, group: 'Household' },
  { kind: 'light', name: 'LED light', watts: 12, hoursPerDay: 5, when: 'any', critical: false, group: 'Household' },
  { kind: 'phone', name: 'Phone charging', watts: 15, hoursPerDay: 2, when: 'any', critical: false, group: 'Household' },
];
