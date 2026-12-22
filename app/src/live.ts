import { fetchAlerts, loadCounties } from './data';
import { set, uid, updateOutage, type Household, type Outage } from './store';
import type { County } from './engine/features';
import { HORIZONS } from './engine/model';

/** Average minutes to restore an ordinary, non-storm interruption, U.S. (EIA Electric Power Annual, table 11.1). */
export const LOCAL_MEAN_H = 115 / 60;
export const localCurve = () => HORIZONS.map(h => Math.exp(-h / LOCAL_MEAN_H));

export function beginOutage(h: Household, extra: Partial<Outage> = {}) {
  const o: Outage = { id: uid(), householdId: h.id, startedAt: Date.now(), scope: 'unknown', readings: [], warnings: null, ...extra };
  set(s => ({ ...s, outage: o, activeId: h.id }));
  if (!o.practice && h.fips) loadCounties().then(cs => refreshWarnings(cs.find(c => c.fips === h.fips)!)).catch(() => {});
}
export async function refreshWarnings(c: County) {
  const a = await fetchAlerts(c);
  updateOutage({ warnings: a.warnings, warningsAt: a.at });
  return a;
}
