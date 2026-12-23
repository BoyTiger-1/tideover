import { fetchAlerts, loadCounties } from './data';
import { active, newHousehold, setUndo, uid, updateOutage, type Household, type Outage } from './store';
import type { County } from './engine/features';
import { HORIZONS } from './engine/model';

/** Average minutes to restore an ordinary, non-storm interruption, U.S. (EIA Electric Power Annual, table 11.1). */
export const LOCAL_MEAN_H = 115 / 60;
export const localCurve = () => HORIZONS.map(h => Math.exp(-h / LOCAL_MEAN_H));

/** One tap. Works with no household at all: the outage starts, and the screen asks what it still needs to know. */
export function beginOutage(given: Household | null, extra: Partial<Outage> = {}) {
  let h: Household | null = given, started: Outage | null = null;
  setUndo(extra.practice ? 'Practice started' : 'Power out started', s => {
    h = given ?? active(s); const fresh = h ? null : newHousehold('Home'); h ??= fresh!;
    started = { id: uid(), householdId: h.id, startedAt: Date.now(), scope: 'unknown', readings: [], warnings: null, done: [], wasOn: h.devices.filter(d => d.on).map(d => d.id), ...extra };
    return { ...s, households: fresh ? [...s.households, fresh] : s.households, outage: started, activeId: h.id };
  });
  const fips = h!.fips; if (!extra.practice && fips) loadCounties().then(cs => refreshWarnings(cs.find(c => c.fips === fips)!)).catch(() => {});
}
export async function refreshWarnings(c: County) {
  const a = await fetchAlerts(c);
  updateOutage({ warnings: a.warnings, warningsAt: a.at });
  return a;
}
