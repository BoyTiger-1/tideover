import { describe, expect, it } from 'vitest';
import { runway } from '../src/engine/kit';
import { CAN, pack, packReply, unpack, unpackReply } from '../src/engine/share';
import { alarmIcs, cylinderHours, effective, findDevices, oxygenHours, readLabel, reminderIcs, tasks, testShare } from '../src/engine/supply';
import { newHousehold, parseState, sampleHousehold, type Household, type Outage, type State } from '../src/store';
import { plain, summarise } from '../src/tonight';
import { drillSteps } from '../src/views/Drill';

const D = 864e5, now = Date.UTC(2026, 11, 22, 18), none: State = { v: 1, households: [], activeId: null, outage: null, log: [] };
const o = (h: Household, p: Partial<Outage> = {}): Outage => ({ id: 'o', householdId: h.id, startedAt: now, scope: 'wide', readings: [], warnings: null, ...p });

describe('oxygen cylinders', () => {
  it('stops counting while there is still pressure', () => { expect(cylinderHours('E', 500, 2)).toBe(0); expect(cylinderHours('E', 200, 2)).toBe(0); expect(cylinderHours('E', 2000, 2)).toBeCloseTo(3.5, 2); });
  it('has no hours without a flow, and never more than a week', () => { expect(oxygenHours({ cylinders: [{ id: 'a', size: 'E', psi: 2000, count: 1 }], flow: 0 })).toBe(0); expect(oxygenHours({ cylinders: [{ id: 'a', size: 'H', psi: 2200, count: 99 }], flow: .5 })).toBe(168); });
});
describe('battery tests', () => {
  it('works out what really came out', () => { const r = testShare(1000, 85, 2, 100, 80)!; expect(r.wh).toBe(850); expect(r.share).toBeLessThanOrEqual(1); });
  it('refuses a reading too small to trust', () => { expect(testShare(1000, 60, 1, 100, 97)).toBeNull(); expect(testShare(1000, 60, .1, 100, 50)).toBeNull(); expect(testShare(1000, 0, 1, 100, 50)).toBeNull(); });
  it('never counts a battery for more than its label', () => expect(testShare(1000, 500, 5, 100, 50)!.share).toBe(1));
});
describe('what the forecast is given', () => {
  const h = { ...sampleHousehold(), cylinders: [] };
  it('a poor test shortens the time, a drill lengthens the trip', () => {
    const s = { tests: [{ id: 't', householdId: h.id, sourceId: h.sources[0].id, at: now, wh: 900, share: .6 }] }, e = effective({ ...h, packMin: 9 }, s);
    expect(runway(e.devices, e.sources, 12)).toBeLessThan(runway(h.devices, h.sources, 12)); expect(e.travelMin).toBe(h.travelMin + 9); });
  it('only the newest test counts', () => { const t = (at: number, share: number) => ({ id: 't' + at, householdId: h.id, sourceId: h.sources[0].id, at, wh: 1, share }); expect(effective(h, { tests: [t(1, .5), t(2, .8)] }).sources[0].wh).toBeCloseTo(h.sources[0].wh * .8); });
  it('cylinders are given to one oxygen device, once', () => { const two = { ...h, flow: 2, cylinders: [{ id: 'c', size: 'E' as const, psi: 2000, count: 1 }], devices: [...h.devices, { ...h.devices[0], id: 'x' }] }; expect(effective(two, none).devices.filter(d => d.tankH > 0)).toHaveLength(1); });
});
describe('reading a label', () => {
  it.each([['120V~ 60Hz 2.9A', 348], ['350 W', 350], ['Input 100-240V 1.5-0.7A', 180], ['120 V 500 mA', 60], ['120V 2,9A', 348], ['400VA', 400]])('%s', (s, w) => expect(readLabel(s)?.watts).toBe(w));
  it.each(['', '60Hz', '120V', 'IP21 class II', '99999 W'])('will not guess from “%s”', s => expect(readLabel(s)).toBeNull());
});
describe('finding a device', () => {
  it('knows what people call things', () => { expect(findDevices('sleep apnea').map(c => c.kind)).toContain('cpap'); expect(findDevices('tube feeding')[0].kind).toBe('feed'); expect(findDevices('oxygen').some(c => c.kind === 'o2_5')).toBe(true); });
  it('says so when there is nothing', () => expect(findDevices('zzzz')).toHaveLength(0));
});
describe('calendar files', () => {
  it('repeat on the first Saturday of the month', () => { const s = reminderIcs(now, { name: '', cylinders: [] }); expect(s).toContain('RRULE:FREQ=MONTHLY;BYDAY=1SA'); const d = /DTSTART:(\d{4})(\d\d)(\d\d)/.exec(s)!; const q = new Date(+d[1], +d[2] - 1, +d[3]); expect(q.getDay()).toBe(6); expect(q.getDate()).toBeLessThanOrEqual(7); });
  it('ring half an hour before and at the time to leave', () => { const s = alarmIcs(now + 36e5, now, 'Leave now, for Katy'); expect(s.match(/BEGIN:VALARM/g)).toHaveLength(2); expect(s).toContain('Leave now\\, for Katy'); expect(s).toContain('DTSTART:20261222T190000Z'); });
});
describe('what to do next', () => {
  it('starts with the equipment and works down', () => { expect(tasks(newHousehold('x'), none, now).find(t => !t.done)!.id).toBe('device'); expect(tasks(sampleHousehold(), none, now).find(t => !t.done)!.id).toBe('people'); });
  it('brings the battery test back after a month and the drill after six', () => {
    const h = sampleHousehold(), s = (ago: number) => ({ tests: [{ id: 't', householdId: h.id, sourceId: h.sources[0].id, at: now - ago, wh: 1, share: .9 }], drills: [{ id: 'd', householdId: h.id, at: now - ago, steps: [], total: 1, out: 1 }] }), done = (ago: number) => tasks(h, s(ago), now).filter(t => t.done).map(t => t.id);
    expect(done(10 * D)).toEqual(expect.arrayContaining(['test', 'drill'])); expect(done(50 * D)).not.toContain('test'); expect(done(50 * D)).toContain('drill'); expect(done(200 * D)).not.toContain('drill'); });
});
describe('asking for help by link', () => {
  it('carries who it was for, and the answer finds its way home', async () => {
    const h = sampleHousehold(), c = h.contacts[0], got = await unpack(await pack(h, null, now, true, c.id)); expect(got.to).toEqual({ household: h.id, contact: c.id, name: c.name });
    const r = await unpackReply(await packReply({ household: h.id, contact: c.id, name: c.name, can: [CAN[0], 'send money'], note: 'evenings', at: now })); expect(r.can).toEqual([CAN[0]]); expect(r.contact).toBe(c.id); });
  it('an old link without a name still opens', async () => expect((await unpack(await pack(sampleHousehold(), null, now))).to).toBeUndefined());
  it('refuses a broken answer', async () => { await expect(unpackReply('nonsense')).rejects.toThrow(); await expect(pack(sampleHousehold(), null, now).then(unpackReply)).rejects.toThrow(); });
});
describe('no forecast', () => {
  const h = { ...sampleHousehold(), fips: null, cylinders: [] };
  it('assumes the power stays out, so it never says wait', () => { const d = plain(h, o(h), now); expect(d.level).not.toBe('hold'); expect(d.leaveIn).toBeLessThan(d.runway); });
  it('gives a leave-by time before the equipment stops, and says leave once it is too late', () => {
    const a = summarise(none, h, o(h), now, null, null, 'county'); expect(a.leaveAt).toBeLessThan(a.stopAt - h.travelMin * 6e4 + 1); expect(summarise(none, h, o(h, { startedAt: now - 9 * 36e5 }), now, null, null, 'county').level).toBe('go'); });
  it('knows when there is nothing to time yet', () => expect(summarise(none, newHousehold(), o(newHousehold()), now, null, null, 'county').empty).toBe(true));
});
describe('the drill', () => { it('is built from the household and always ends at the door', () => { const s = drillSteps(sampleHousehold()); expect(s).toHaveLength(6); expect(s.at(-1)!.out).toBe(true); expect(s.some(q => /Daughter/.test(q.name))).toBe(true); expect(drillSteps(newHousehold()).length).toBeGreaterThan(3); }); });
describe('saved files', () => { it('from the first version still open, damaged ones do not', () => { expect(parseState(JSON.stringify(none)).households).toEqual([]); expect(() => parseState(JSON.stringify({ ...none, tests: 5 }))).toThrow(); }); });
