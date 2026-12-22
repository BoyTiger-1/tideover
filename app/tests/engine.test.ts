import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { forward, HORIZONS, hoursUntil, parseWeights, survivalAt } from '../src/engine/model';
import { eventThreshold, explain, featurize, mask, N_FEATURES, warnFromEvent, type County } from '../src/engine/features';
import { dutyHours, runway, savings, usableWh, withExtra, type Device, type Source } from '../src/engine/kit';
import { darkAfter, decide, isSevere, realisedCurve } from '../src/engine/decide';
import { cells, parseCounts, rank } from '../src/engine/triage';
import parity from './parity.json';

const D = 'public/data/', json = (f: string) => JSON.parse(readFileSync(D + f, 'utf8')), bin = readFileSync(D + 'model.bin');
const W = parseWeights(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer, json('model.json').manifest);
const T = json('counties.json'), counties: County[] = T.rows.map((r: unknown[]) => Object.fromEntries(T.cols.map((c: string, i: number) => [c, r[i]])));
const harris = counties.find(c => c.fips === 48201)!;
const dev = (p: Partial<Device>): Device => ({ id: 'd', kind: '', name: 'x', watts: 100, hoursPerDay: 24, when: 'any', critical: true, internalH: 0, tankH: 0, on: true, ...p });
const bat = (wh: number): Source => ({ id: 's', kind: 'battery', name: 'b', wh, qty: 1, chargePct: 100, fuelH: 0, maxW: 0 });

describe('model', () => {
  it('matches PyTorch on held-out rows', () => parity.x.forEach((x, i) => { const f = forward(W, x);[f.mean, f.low, f.high].forEach((c, k) => c.forEach((v, j) => expect(Math.abs(v - parity.s[i][k][j])).toBeLessThan(2e-5))); }));
  it('curves only fall and stay ordered', () => parity.x.forEach(x => { const f = forward(W, x); for (let k = 0; k < 15; k++) { expect(f.low[k]).toBeLessThanOrEqual(f.mean[k]); expect(f.mean[k]).toBeLessThanOrEqual(f.high[k]); if (k) expect(f.mean[k]).toBeLessThanOrEqual(f.mean[k - 1]); } }));
  it('interpolates and inverts', () => { const c = HORIZONS.map(h => Math.exp(-h / 10)); expect(survivalAt(c, 5)).toBeCloseTo(Math.exp(-.5), 6); expect(hoursUntil(c, .5)).toBeCloseTo(10 * Math.LN2, 3); expect(hoursUntil(HORIZONS.map(() => .9), .5)).toBeNull(); });
});
describe('features', () => {
  it('rebuilds training features from what a person knows', () => {
    const r = json('replays.json').find((q: { id: string }) => q.id === 'beryl'), k = 40, now = Date.parse(r.start + ':00Z') + k * 36e5, peak = Math.max(...r.v.slice(0, k + 1));
    const x = featurize({ county: harris, now, startedAt: now - Math.expm1(r.x[k][0]) * 36e5, readings: Array.from({ length: 30 }, (_, i) => ({ t: now - (29 - i) * 36e5, out: r.v[k - 29 + i] })), peak, warnings: [] });
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20]) expect(Math.abs(x[i] - r.x[k][i]), 'feature ' + i).toBeLessThan(.02);
  });
  it('masks and explains', () => { const x = parity.x[0]; const m = mask(x, ['count']); expect(m[46]).toBe(0); expect(m[47]).toBe(0); expect(m.length).toBe(N_FEATURES); expect(explain(W, x, 5)).toHaveLength(4); });
  it('maps Weather Service events', () => { expect(warnFromEvent('Hurricane Warning')).toBe('tropical'); expect(warnFromEvent('Dense Fog Advisory')).toBeNull(); });
  it('sets a floor for storm-sized counts', () => expect(eventThreshold(harris)).toBeGreaterThan(1000));
});
describe('kit', () => {
  it('divides usable energy by load', () => expect(runway([dev({ watts: 300 })], [bat(3072)], 12)).toBeCloseTo(3072 * .85 / 300, 0));
  it('counts cylinders before the battery', () => expect(runway([dev({ watts: 300, tankH: 5 })], [bat(3000)], 12)).toBeCloseTo(13.5, 1));
  it('fails on whichever essential cannot be covered', () => expect(runway([dev({}), dev({ watts: 50, internalH: 3 })], [], 0)).toBe(0));
  it('puts night use at night', () => { const c = dev({ hoursPerDay: 8, when: 'night' }); expect(dutyHours(c, 12, 6)).toBe(0); expect(dutyHours(c, 22, 9)).toBeCloseTo(8); expect(dutyHours(c, 12, 48)).toBeCloseTo(16); });
  it('ignores a generator too small for the load', () => { const g: Source = { ...bat(0), kind: 'generator', fuelH: 10, maxW: 200 }; expect(runway([dev({ watts: 300 })], [g], 0)).toBe(0); expect(runway([dev({ watts: 150 })], [g], 0)).toBeCloseTo(10, 1); });
  it('more battery never hurts, and switching things off helps', () => { const d = [dev({}), dev({ id: 'f', critical: false })]; expect(runway(d, withExtra([bat(1000)], 1000), 0)).toBeGreaterThan(runway(d, [bat(1000)], 0)); expect(savings(d, [bat(1000)], 0)[0].gain).toBeGreaterThan(3); expect(usableWh([bat(1000)])).toBe(850); });
});
describe('decision', () => {
  const c = HORIZONS.map(h => Math.exp(-h / 10));
  it('leaves room for the trip and the reserve', () => { const d = decide(c, 10, 1, 2, .1); expect(d.leaveIn).toBe(7); expect(d.level).toBe('ready'); expect(d.darkIfWait).toBeCloseTo(Math.exp(-.3), 5); });
  it('does not say wait in a severe storm unless the cautious edge agrees', () => {
    const hi = c.map((_, i) => i < 1 ? 1 : .5), a = decide(c, 40, 1, 2, .1, hi), b = decide(c, 40, 1, 2, .1, c);
    expect([a.level, a.cautious, b.level, b.cautious]).toEqual(['ready', true, 'hold', false]);
    expect(isSevere(600, 1000, false)).toBe(true); expect(isSevere(10, 1000, true)).toBe(true); expect(isSevere(null, 1000, false)).toBe(false);
  });
  it('says go when there is no slack and hold when the odds are good', () => { expect(decide(c, 2, 1, 2, .1).level).toBe('go'); expect(decide(c, 40, 1, 2, .1).level).toBe('hold'); });
  it('takes the running minimum', () => { expect(realisedCurve([5, 10, 8, 9, 2], 1)).toEqual([1, .8, .8, .2]); expect(darkAfter({ f: 1, s: '', p: 1, w: 0, v: [5, 10, 8, 9, 2] }, 2.5)).toBeCloseTo(.5); });
});
describe('triage', () => {
  it('reads names, codes, quotes and headers', () => { const p = parseCounts('county,state,out\nHarris County, TX, "742,000", 9\n48167,118000\n', counties); expect(p.problems).toEqual([]); expect(p.rows.map(r => [r.county.fips, r.out, r.hours])).toEqual([[48201, 742000, 9], [48167, 118000, null]]); });
  it('refuses what it cannot read', () => { const p = parseCounts('Nowhere, TX, 5\nHarris, TX, 742,000, 9\nHarris, TX, 99999999', counties); expect(p.rows).toHaveLength(0); expect(p.problems).toHaveLength(3); });
  it('ranks by people still dark', () => { const r = rank(parseCounts('48201,900000,6\n48167,60000,6\n48015,12,1', counties).rows, W, Date.UTC(2024, 6, 8, 18), () => ['tropical']); expect(r[0].county.fips).toBe(48201); expect(r[0].at8).toBeLessThanOrEqual(r[0].people); expect(r[2].s8).toBeNull(); });
  it('splits tabs', () => expect(cells('a\tb')).toEqual(['a', 'b']));
});
it('ships a history file for every state in the county table', () => { const have = new Set(readdirSync(D + 'history')); for (const s of new Set(counties.map(c => Math.floor(c.fips / 1000)))) expect(have.has(String(s).padStart(2, '0') + '.json')).toBe(true); });
