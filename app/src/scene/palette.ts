/** The sky's colours by the clock. Hand-picked, then blended; the town is lit by whatever the sky is doing. */
export type RGB = [number, number, number];
const hex = (s: string): RGB => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i] - v) * t) as RGB;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export interface Light { top: RGB; mid: RGB; low: RGB; amb: RGB; night: number; cloudLit: RGB; cloudShade: RGB }
const K: [number, string, string, string, string, number, string, string][] = [
  [0, '#060A20', '#101A42', '#2A3368', '#38427A', 1, '#2C3768', '#0C1230'],
  [4.6, '#0A1030', '#1E2658', '#5A4882', '#434A80', 1, '#4B4684', '#141A40'],
  [6, '#31458C', '#9A78B0', '#FFAC8A', '#B09AB4', .5, '#FFC0A4', '#6B5F98'],
  [7.4, '#3F82CF', '#A4CBEC', '#FFE0B4', '#F6E2D2', .06, '#FFF4E4', '#B4C4DE'],
  [12, '#2380DB', '#6CB9F1', '#D3EFFC', '#FFFFFF', 0, '#FFFFFF', '#B9D6EE'],
  [16.4, '#2F85D6', '#86C4EC', '#FFE9BE', '#FFF7E6', 0, '#FFFDF4', '#B7CDE4'],
  [18.6, '#3D62B4', '#C98FB2', '#FFB970', '#F2C0A8', .2, '#FFD2A6', '#8A6FA0'],
  [19.8, '#252F78', '#84589F', '#FF9368', '#947FA8', .7, '#F29A86', '#4A3D80'],
  [21, '#0C1342', '#272B70', '#614688', '#4A4C86', 1, '#46438A', '#151A48'],
  [24, '#060A20', '#101A42', '#2A3368', '#38427A', 1, '#2C3768', '#0C1230'],
];
const DAYSTORM = ['#25224F', '#574C8A', '#FFCF6B', '#9A92BE', '#7F73AE', '#2A2654'].map(hex), NIGHTSTORM = ['#090A1E', '#1A1A40', '#3A3568', '#36386A', '#34336A', '#0C0D26'].map(hex);

export function lightAt(hour: number, storm: number, dark: number): Light {
  const h = ((hour % 24) + 24) % 24; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= h) i++;
  const a = K[i], b = K[i + 1], t = (h - a[0]) / (b[0] - a[0]), s = t * t * (3 - 2 * t), c = (k: number) => mix(hex(a[k] as string), hex(b[k] as string), s), night = a[5] + (b[5] - a[5]) * s;
  const st = DAYSTORM.map((q, k) => mix(q, NIGHTSTORM[k], night)), w = clamp(storm) * .94, o = 1 - .38 * dark * night;
  const dim = (q: RGB): RGB => q.map(v => v * o) as RGB;
  return { top: dim(mix(c(1), st[0], w)), mid: dim(mix(c(2), st[1], w)), low: dim(mix(c(3), st[2], w)), amb: dim(mix(c(4), st[3], w)), night, cloudLit: mix(c(6), st[4], w), cloudShade: mix(c(7), st[5], w) };
}
const lin = (v: number) => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
export const luminance = (c: RGB) => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
/** Whether writing on this sky should be dark or light. Judged on the middle of the sky, where the words go. */
export const inkOn = (l: Light): 'dark' | 'light' => { const L = luminance(mix(l.top, l.mid, .5)); return (L + .05) / .06 > 1.05 / (L + .05) ? 'dark' : 'light'; };
