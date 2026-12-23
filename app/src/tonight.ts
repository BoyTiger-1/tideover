/** What the power-out screens need, whether or not the forecast is available. */
import { loadReplays, loadWeights, useAsync, type Replay } from './data';
import { decide, MARGIN } from './engine/decide';
import type { County } from './engine/features';
import { CAP_H, savings } from './engine/kit';
import { effective } from './engine/supply';
import { HORIZONS } from './engine/model';
import { assess, runwayLeft, type View } from './situation';
import { active, useStore, type Household, type Outage, type State } from './store';
import { useCounty } from './ui/bits';
import { localHour } from './ui/format';
import { useEffect, useState } from 'react';

export interface Night {
  raw: Household; h: Household; o: Outage; now: number; startedAt: number; tz?: string; county: County | null; rep?: Replay;
  /** nothing in the kit is marked as essential, so there is nothing to time yet */ empty: boolean;
  /** hours the equipment has left, and hours until the last moment to set off */ left: number; leaveIn: number; leaveAt: number; stopAt: number;
  level: 'go' | 'ready' | 'hold'; view: View | null; /** why there is no forecast, when there isn't one */ missing: 'county' | 'model' | 'loading' | null; save: ReturnType<typeof savings>;
}
/** With no forecast the only safe assumption is that the power stays out. */
export function plain(h: Household, o: Outage, now: number, tz?: string) { const R = runwayLeft(h, o, now, tz), safe = R >= CAP_H ? R : R * MARGIN; return decide(HORIZONS.map(() => 1), safe, h.travelMin / 60, h.reserveH, h.tolerance); }

export function summarise(s: State, raw: Household, o: Outage, clockNow: number, view: View | null, county: County | null, missing: Night['missing'], rep?: Replay): Night {
  const h = effective(raw, s), now = view?.now ?? clockNow, tz = view?.tz, startedAt = view?.startedAt ?? o.startedAt, d = view?.decision ?? plain(h, o, now, tz), empty = !raw.devices.some(q => q.critical && q.on);
  return { raw, h, o, now, startedAt, tz, county, rep, empty, left: d.runway, leaveIn: d.leaveIn, leaveAt: now + d.leaveIn * 36e5, stopAt: now + d.runway * 36e5, level: d.level, view, missing, save: savings(h.devices, h.sources, localHour(startedAt, tz)) };
}
export function useClock(ms: number) { const [now, set] = useState(Date.now()); useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]); return now; }
/** Recomputed on a slow tick; the seconds on screen are counted down separately. */
export function useNight(): Night | null {
  const s = useStore(), o = s.outage, raw = s.households.find(q => q.id === o?.householdId) ?? active(s), tick = useClock(15000), now = Math.max(tick, Date.now() - 1000);
  const own = useCounty(o?.practice ? undefined : raw?.fips), w = useAsync(loadWeights, []), reps = useAsync(() => o?.practice ? loadReplays() : Promise.resolve(null), [!!o?.practice]), rep = reps.data?.find(r => r.id === o?.practice?.id), pc = useCounty(rep?.fips), c = o?.practice ? pc.county : own.county;
  if (!o || !raw) return null;
  const failed = !!(w.error ?? own.error ?? reps.error), missing = failed ? 'model' : !o.practice && !raw.fips ? 'county' : !w.data || !c || (o.practice && !rep) ? 'loading' : null;
  return summarise(s, raw, o, now, missing ? null : assess(effective(raw, s), o, c!, w.data!, now, rep), c, missing, rep);
}
