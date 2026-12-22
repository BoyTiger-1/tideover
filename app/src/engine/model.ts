/**
 * Forward pass of the Tideover restoration network, written out by hand so the whole
 * thing (weights included) fits in a phone cache and runs with the network down.
 *
 *   x -> silu(a) -> x + silu(b) -> x + silu(c) -> 3 x 15 hazards -> survival curves
 *
 * Hazards are non-negative, so every curve can only fall. tests/model.test.ts checks this
 * code against PyTorch outputs saved at training time.
 */
export const HORIZONS = [1, 2, 3, 4, 6, 8, 12, 18, 24, 36, 48, 72, 96, 120, 168];
const K = HORIZONS.length;

export interface Weights { [name: string]: { shape: number[]; data: Float32Array } }

export interface Forecast {
  /** expected share of homes dark now that are still dark at each horizon */
  mean: number[];
  /** a storm in the kindest tenth */
  low: number[];
  /** a storm in the worst tenth */
  high: number[];
}

export function parseWeights(buf: ArrayBuffer, manifest: { name: string; shape: number[] }[]): Weights {
  const all = new Float32Array(buf);
  const out: Weights = {};
  let o = 0;
  for (const { name, shape } of manifest) {
    const n = shape.reduce((a, b) => a * b, 1);
    out[name] = { shape, data: all.subarray(o, o + n) };
    o += n;
  }
  if (o !== all.length) throw new Error(`weight file has ${all.length} values, manifest wants ${o}`);
  return out;
}

const silu = (x: number) => x / (1 + Math.exp(-x));
const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

function linear(w: Weights, name: string, x: ArrayLike<number>): Float64Array {
  const W = w[name + '.weight'], b = w[name + '.bias'].data;
  const [rows, cols] = W.shape, d = W.data;
  const y = new Float64Array(rows);
  for (let i = 0; i < rows; i++) {
    let s = b[i];
    const r = i * cols;
    for (let j = 0; j < cols; j++) s += d[r + j] * x[j];
    y[i] = s;
  }
  return y;
}

export function forward(w: Weights, x: ArrayLike<number>): Forecast {
  let h = linear(w, 'a', x).map(silu);
  for (const layer of ['b', 'c']) {
    const r = linear(w, layer, h);
    h = h.map((v, i) => v + silu(r[i]));
  }
  const o = linear(w, 'o', h);
  const mean: number[] = [], low: number[] = [], high: number[] = [];
  let cm = 0, cl = 0, ch = 0;
  for (let k = 0; k < K; k++) {
    const m = softplus(o[k]);
    cm += m;
    cl += m + softplus(o[K + k]);
    ch += m * sigmoid(softplus(o[2 * K + k]) - 1);
    mean.push(Math.exp(-cm)); low.push(Math.exp(-cl)); high.push(Math.exp(-ch));
  }
  return { mean, low, high };
}

/** Share still dark after `h` hours. Constant hazard between horizons; beyond a week the last value is held. */
export function survivalAt(curve: number[], h: number): number {
  if (h <= 0) return 1;
  let h0 = 0, s0 = 1;
  for (let k = 0; k < K; k++) {
    if (h <= HORIZONS[k]) {
      const f = (h - h0) / (HORIZONS[k] - h0);
      return Math.exp(Math.log(s0) * (1 - f) + Math.log(Math.max(curve[k], 1e-9)) * f);
    }
    h0 = HORIZONS[k]; s0 = Math.max(curve[k], 1e-9);
  }
  return s0;
}

/** First hour at which the share still dark falls to `p`, or null if that is more than a week away. */
export function hoursUntil(curve: number[], p: number): number | null {
  if (curve[K - 1] > p) return null;
  let lo = 0, hi = 168;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (survivalAt(curve, m) > p) lo = m; else hi = m;
  }
  return hi;
}
