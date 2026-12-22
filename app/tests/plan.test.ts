import { describe, expect, it } from 'vitest';
import type { County } from '../src/engine/features';
import { cautions, type Known } from '../src/engine/decide';
import { burn, runway, type Device, type Source } from '../src/engine/kit';
import { driveMin, keptTable, kmBetween, suggest } from '../src/engine/places';
import { afterWarning, hazardStart, ics, spread, steps, worstKind } from '../src/engine/ready';
import { pack, unpack } from '../src/engine/share';
import { stopped } from '../src/engine/triage';
import type { Household, Outage } from '../src/store';

const H = 36e5, now = Date.UTC(2026, 11, 22, 18), county = { fips: 48201, customers: 1000, dme: 50, events: 40 } as unknown as County;
const dev = (p: Partial<Device>): Device => ({ id: 'd', kind: '', name: 'Oxygen', watts: 300, hoursPerDay: 24, when: 'any', critical: true, internalH: 0, tankH: 0, on: true, ...p });
const bat: Source = { id: 's', kind: 'battery', name: 'b', wh: 2048, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 };
const home = { id: 'h', name: 'Rosa’s place, 3º', fips: 48201, destination: 'Katy', destFips: 48157, travelMin: 45, reserveH: 2, tolerance: .1, notes: 'Third floor', devices: [dev({}), dev({ id: 'x', name: 'Off', on: false })], sources: [bat], contacts: [{ id: 'c', role: 'Family', name: 'Ana', phone: '555-0142' }] } as unknown as Household;
const good: Known = { local: false, countAge: 1, warnings: [], warnAge: 1, out: 100, county, elapsed: 5, hasBattery: true, gaugeAge: 1 };

describe('when to be careful', () => {
  it('trusts the forecast only when everything is fresh', () => expect(cautions(good)).toEqual({ forecast: false, gauge: false, why: [] }));
  it.each<[string, Partial<Known>, RegExp]>([
    ['no count', { countAge: null }, /not entered/], ['old count', { countAge: 5 }, /5 hours old/], ['dead count', { countAge: 14 }, /too old to use/],
    ['unknown warnings', { warnings: null }, /could not check/], ['old warnings', { warnAge: 9 }, /9 hours ago/], ['most of the county out', { out: 600 }, /too hopeful/],
    ['tropical warning', { warnings: ['tropical'] }, /too hopeful/], ['thin record', { county: { ...county, events: 5 } }, /few outages/], ['very long outage', { elapsed: 130 }, /five days/], ['a local fault', { local: true }, /never tell you to wait/],
  ])('leans early with %s and says why', (_, p, why) => { const c = cautions({ ...good, ...p }); expect(c.forecast).toBe(true); expect(c.why.join(' ')).toMatch(why); });
  it('marks down a battery nobody has looked at', () => { expect(cautions({ ...good, gaugeAge: null }).gauge).toBe(true); expect(cautions({ ...good, gaugeAge: 4 }).gauge).toBe(true); expect(cautions({ ...good, gaugeAge: null, hasBattery: false }).gauge).toBe(false); });
});
describe('plan in a link', () => {
  it('survives the round trip and leaves out what is switched off', async () => {
    const o = { householdId: 'h', startedAt: now - 3 * H, scope: 'wide', readings: [{ t: now - H, out: 700 }] } as unknown as Outage, u = await unpack(await pack(home, o, now));
    expect([u.h.name, u.h.destination, u.h.destFips, u.h.contacts[0].phone, u.at]).toEqual(['Rosa’s place, 3º', 'Katy', 48157, '555-0142', now]); expect(u.h.devices.map(d => d.name)).toEqual(['Oxygen']);
    expect(u.outage).toMatchObject({ startedAt: now - 3 * H, scope: 'wide', out: 700 }); expect(runway(u.h.devices, u.h.sources, 12)).toBeCloseTo(runway(home.devices, home.sources, 12), 6);
  });
  it('can leave the phone numbers out', async () => expect((await unpack(await pack(home, null, now, false))).h.contacts[0].phone).toBe(''));
  it('refuses damaged links and clamps hostile ones', async () => {
    const good = await pack(home, null, now); await expect(unpack(good.slice(0, 20))).rejects.toThrow(/damaged/); await expect(unpack('!!')).rejects.toThrow(/damaged/);
    const bad = await pack({ ...home, tolerance: 9, travelMin: -5, notes: 'n'.repeat(9000), sources: [{ ...bat, wh: 1e12 }] } as Household, null, now), u = await unpack(bad);
    expect([u.h.tolerance, u.h.travelMin, u.h.notes.length, u.h.sources[0].wh]).toEqual([.2, 0, 2000, 50000]);
  });
});
describe('where to go', () => {
  const t = keptTable({ near: [1, 2, 3], hit: [[0, 80, 255], [4, 5, 0], [2, 90, 255], [0, 3, 255], [9, 60, 255]].map((h, i) => ({ s: String(i), h })) });
  it('counts only the storms with a record', () => expect(t.map(p => [p.kept, p.storms, p.worst])).toEqual([[4, 5, 9], [1, 5, 90], [1, 1, 0]]));
  it('suggests the nearest that usually kept its lights, never one with a thin record', () => expect(suggest(t, f => 10 - f).map(p => p.fips)).toEqual([1]));
  it('is cautious about the drive', () => { const km = kmBetween({ lat: 29.76, lon: -95.37 }, { lat: 30.27, lon: -97.74 }); expect(km).toBeGreaterThan(230); expect(km).toBeLessThan(240); expect(driveMin(km)).toBeGreaterThan(240); });
});
describe('before a storm', () => {
  const hours = Array.from({ length: 48 }, (_, i) => ({ t: now + i * H, gust: i === 20 ? 52 : 20, ice: 0, snow: 0 }));
  it('unpacks Weather Service intervals', () => { const m = spread([{ validTime: '2026-12-22T18:00:00+00:00/PT3H', value: 6 }, { validTime: '2026-12-23T18:00:00+00:00/P1DT1H', value: null }], true); expect([...m.values()]).toEqual([2, 2, 2]); });
  it('starts from whichever hazard comes first', () => {
    expect(hazardStart([], hours.map(h => ({ ...h, gust: null })), now)).toBeNull(); expect(hazardStart([], hours, now)).toMatchObject({ t: now + 20 * H, why: 'gusts reach 52 mph' });
    expect(hazardStart([{ event: 'Hurricane Watch', onset: now + 9 * H, ends: null }], hours, now)!.t).toBe(now + 9 * H); expect(hazardStart([], hours.map((h, i) => ({ ...h, ice: i > 3 ? .04 : 0 })), now)!.t).toBe(now + 6 * H);
    expect(worstKind([{ event: 'Heat Advisory', onset: now, ends: null }, { event: 'Ice Storm Warning', onset: now, ends: null }])!.kind).toBe('ice');
  });
  it('never schedules a step in the past and writes a calendar file', () => {
    const s = steps(now + 5 * H, now, { battery: true, generator: true, tanks: true, leave: true, dest: 'Katy, TX', travelMin: 60 }); expect(s.every(q => q.t >= now && q.t <= now + 5 * H)).toBe(true);
    const f = ics(s, now); expect(f.match(/BEGIN:VEVENT/g)).toHaveLength(s.length); expect(f).toContain('Leave for Katy\\, TX'); expect(f.split('\r\n').at(-1)).toBe('END:VCALENDAR');
    const far = steps(now + 40 * H, now, { battery: true, generator: true, tanks: false, leave: true, dest: '', travelMin: 60 }); expect(far.at(-1)!.what).toMatch(/^Leave/);
  });
  it('reads between the recorded hours', () => expect(afterWarning({ n: 9, lost: .2, p5: 0, dark: { 4: .8, 8: .4 } }, 6).dark).toBeCloseTo(.6));
});
describe('kit timeline and loan planner', () => {
  it('lights go out when the battery does', () => { const b = burn(home.devices, [bat], 12); expect(b.R).toBeCloseTo(2048 * .85 / 300, 0); expect(b.state(home.devices[0], b.R - .2)).toBe('shared'); expect(b.state(home.devices[0], b.R + .1)).toBe('dead'); expect(b.left(b.R)).toBeLessThan(.02); });
  it('a longer battery never leaves more people stopped', () => { const e = { f: 48201, s: '', p: 0, w: 0, v: [500, 400, 200, 100, 0] }, v = [0, 1, 2, 3, 4].map(R => stopped(county, e, R)); expect(v[0]).toBeCloseTo(25); for (let i = 1; i < 5; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1]); expect(v[4]).toBe(0); });
});
