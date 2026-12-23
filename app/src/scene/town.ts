/**
 * Draws the street once into pictures the shader can relight: a daylight painting, and a matching data picture that says
 * which house each window belongs to (red), where the glass is (green) and how far away it is (blue).
 */
import { ORDER } from './order';

export interface Lamp { x: number; y: number; size: number; rank: number }
export interface Plate { art: HTMLCanvasElement; data: HTMLCanvasElement; lamps: Lamp[] }
export const HOME = 200, NEVER = 255;
const rnd = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const hex = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const tint = (s: string, k: number) => 'rgb(' + hex(s).map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)).join() + ')';
const WALL = ['#F6E7D0', '#EFB58C', '#DE8B6B', '#A9C4AE', '#86ABC6', '#F0CD72', '#D9A3AE', '#F4F2EC', '#B9A7CC'], ROOF = ['#6E4B52', '#4C5674', '#84523F', '#3E6066', '#5B4A6B', '#A0614C'];
const LEAF = ['#4F8F5B', '#3E7F62', '#6BA05A', '#87AF57', '#356E5C'], GRASS = ['#8DBB67', '#7DB165', '#6CA564', '#5C9962', '#4D8C5F', '#407F5B', '#357256', '#2C6650', '#245A49', '#1E5043'];

type Draw = (c: CanvasRenderingContext2D) => void;
class Pen {
  art: HTMLCanvasElement; id: HTMLCanvasElement; glass: HTMLCanvasElement; a: CanvasRenderingContext2D; i: CanvasRenderingContext2D; g: CanvasRenderingContext2D; lamps: Lamp[] = []; depth = 0;
  constructor(w: number, h: number, k: number) {
    const mk = () => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d')!; x.scale(k, k); return [c, x] as const; };
    [this.art, this.a] = mk();[this.id, this.i] = mk();[this.glass, this.g] = mk();
    for (const c of [this.i, this.g]) { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); }
  }
  /** Fill a shape in all three pictures, so anything in front hides what is behind it everywhere. */
  fill(path: Draw, col: string | CanvasGradient) {
    this.a.fillStyle = col; this.a.beginPath(); path(this.a); this.a.fill();
    this.i.fillStyle = `rgb(0,0,${Math.round(this.depth * 255)})`; this.i.beginPath(); path(this.i); this.i.fill();
    this.g.fillStyle = '#000'; this.g.beginPath(); path(this.g); this.g.fill();
  }
  line(path: Draw, col: string, w: number) { for (const [c, s] of [[this.a, col], [this.g, '#000']] as const) { c.strokeStyle = s; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); path(c); c.stroke(); } }
  /** Glass: remembers whose window it is. */
  pane(x: number, y: number, w: number, h: number, rank: number, r = 0, frame = '#FFFFFF') {
    const f = Math.max(.6, w * .09), box: Draw = c => c.roundRect(x, y, w, h, r);
    this.fill(c => c.roundRect(x - f, y - f, w + 2 * f, h + 2 * f, r ? r + f : 0), frame); const g = this.a.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#6F8CA8'); g.addColorStop(1, '#3D5370'); this.a.fillStyle = g; this.a.beginPath(); box(this.a); this.a.fill();
    this.i.fillStyle = `rgb(${rank},0,${Math.round(this.depth * 255)})`; this.i.fillRect(x - 3, y - 3, w + 6, h + 6); this.g.fillStyle = '#0F0'; this.g.beginPath(); box(this.g); this.g.fill();
  }
  done(): Plate { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.globalCompositeOperation = 'lighter'; this.g.drawImage(this.id, 0, 0); return { art: this.art, data: this.glass, lamps: this.lamps }; }
}

function tree(p: Pen, x: number, y: number, s: number, r: () => number, big = false) {
  const col = LEAF[Math.floor(r() * LEAF.length)], tall = r() < .3 && !big;
  if (big) return oak(p, x, y, s, r);
  p.fill(c => c.rect(x - s * .05, y - s * .45, s * .1, s * .47), '#6A5148');
  if (tall) { p.fill(c => c.ellipse(x, y - s * .85, s * .24, s * .62, 0, 0, 7), tint(col, -.18)); p.fill(c => c.ellipse(x - s * .05, y - s * .9, s * .16, s * .52, 0, 0, 7), col); return; }
  const blobs = Array.from({ length: 5 }, (_, i) => [x + Math.cos(i * 1.26 + r()) * s * .26, y - s * (.72 + Math.sin(i * 1.26) * .2), s * (.24 + r() * .1)] as const);
  p.fill(c => blobs.forEach(([a, b, q]) => { c.moveTo(a + q, b); c.arc(a, b, q, 0, 7); }), tint(col, -.2)); p.fill(c => blobs.forEach(([a, b, q]) => { c.moveTo(a + q * .6, b - q * .22); c.arc(a - q * .14, b - q * .22, q * .74, 0, 7); }), col);
  p.fill(c => blobs.slice(0, 3).forEach(([a, b, q]) => { c.moveTo(a, b - q * .5); c.arc(a - q * .3, b - q * .5, q * .3, 0, 7); }), tint(col, .18));
}

/** A tree close enough to see its leaves. */
function oak(p: Pen, x: number, y: number, s: number, r: () => number) {
  p.fill(c => { c.moveTo(x - s * .05, y); c.quadraticCurveTo(x - s * .02, y - s * .4, x - s * .16, y - s * .66); c.lineTo(x - s * .09, y - s * .68); c.lineTo(x, y - s * .46); c.lineTo(x + s * .12, y - s * .68); c.lineTo(x + s * .17, y - s * .64); c.quadraticCurveTo(x + s * .04, y - s * .36, x + s * .06, y); }, '#5B4540');
  const top = y - s * .82, puff = Array.from({ length: 15 }, (_, i) => { const a = i * 2.4, q = Math.sqrt(i / 15); return [x + Math.cos(a) * q * s * .4, top + Math.sin(a) * q * s * .27, s * (.15 + r() * .07)] as const; });
  for (const [col, dx, dy, k, m] of [['#23564A', 0, .03, 1.08, 9], ['#2F6F54', -.01, 0, .96, 9], ['#458A58', -.045, -.04, .8, .3], ['#64A65E', -.075, -.075, .62, .02]] as const) p.fill(c => puff.filter(q => (q[0] - x) / s + (q[1] - top) / s < m * .5).forEach(([a, b, q]) => { const u = a + dx * s, v = b + dy * s; c.moveTo(u + q * k, v); c.arc(u, v, q * k, 0, 7); }), col);
  p.a.fillStyle = 'rgba(190,225,130,.5)'; for (let i = 0; i < 90; i++) { const [a, b, q] = puff[Math.floor(r() * 15)], t = r() * 6.3, z = q * Math.sqrt(r()) * .9; p.a.beginPath(); p.a.ellipse(a + Math.cos(t) * z - s * .05, b + Math.sin(t) * z - s * .06, s * .011, s * .006, t, 0, 7); p.a.fill(); }
}

/** One of the hundred. w is the front's width. */
function house(p: Pen, x: number, y: number, w: number, rank: number, r: () => number) {
  const wall = WALL[Math.floor(r() * WALL.length)], roof = ROOF[Math.floor(r() * ROOF.length)], two = r() < .38, h = w * (two ? .95 : .6), d = w * .3, gable = r() < .55, up = w * .42, o = w * .07, t = y - h;
  p.fill(c => c.ellipse(x + d * .5, y, w * .78, w * .09, 0, 0, 7), 'rgba(20,50,50,.35)');
  p.fill(c => c.rect(x + w / 2, t, d, h), tint(wall, -.24)); p.fill(c => c.rect(x - w / 2, t, w, h), wall);
  if (r() < .6) { const cx = x + w * (.12 + r() * .2); p.fill(c => c.rect(cx, t - up * 1.05, w * .1, up), tint('#B0705C', -.1)); p.fill(c => c.rect(cx - w * .015, t - up * 1.09, w * .13, w * .04), '#7E4B40'); }
  if (gable) {
    p.fill(c => { c.moveTo(x, t - up); c.lineTo(x + d, t - up); c.lineTo(x + w / 2 + d + o, t + o * .7); c.lineTo(x + w / 2 + o, t + o * .7); }, tint(roof, -.12));
    p.fill(c => { c.moveTo(x - w / 2, t); c.lineTo(x, t - up); c.lineTo(x + w / 2, t); }, tint(wall, .1));
    p.line(c => { c.moveTo(x - w / 2 - o, t + o * .7); c.lineTo(x, t - up); c.lineTo(x + w / 2 + o, t + o * .7); }, roof, Math.max(1, w * .075));
    if (w > 26) p.pane(x - w * .07, t - up * .5, w * .14, w * .15, rank, w * .07);
  } else {
    p.fill(c => { c.moveTo(x + w / 2, t); c.lineTo(x + w / 2 + d, t); c.lineTo(x + w / 2 + d * .5, t - up * .85); }, tint(wall, -.24));
    p.fill(c => { c.moveTo(x - w / 2 - o, t + o * .5); c.lineTo(x - w / 2 + d * .45, t - up * .9); c.lineTo(x + w / 2 + d * .52, t - up * .9); c.lineTo(x + w / 2 + o, t + o * .5); }, roof);
    p.line(c => { c.moveTo(x - w / 2 + d * .45, t - up * .9); c.lineTo(x + w / 2 + d * .52, t - up * .9); }, tint(roof, .22), Math.max(.6, w * .025));
  }
  const g = w * .23, wy = y - w * .42, big = r() < .4, left = r() < .5, dx = left ? x - w * .34 : x + w * .15;
  p.fill(c => c.roundRect(dx, y - w * .36, w * .19, w * .36, w * .03), tint(roof, .05));
  if (big) p.pane(left ? x - w * .06 : x - w * .38, wy, w * .43, g, rank, w * .015); else { p.pane(left ? x - w * .06 : x - w * .39, wy, w * .18, g, rank, w * .015); p.pane(left ? x + w * .22 : x - w * .12, wy, w * .18, g, rank, w * .015); }
  if (two) for (const q of [-.34, -.08, .18]) p.pane(x + q * w, y - w * .82, w * .16, w * .2, rank, w * .015);
  p.lamps.push({ x: big ? (left ? x + w * .15 : x - w * .16) : x, y: wy + g / 2 - (two ? w * .15 : 0), size: w, rank });
}

/** The far side of the street: a hillside with exactly a hundred homes. */
export function buildTown(W: number, H: number, k: number): Plate {
  const p = new Pen(W, H, k), r = rnd(7), wide = W / H > 1.35, rows = wide ? [21, 18, 16, 14, 12, 10, 9] : [14, 14, 13, 13, 12, 12, 11, 11], n = rows.length; let id = 0;
  const hill = (row: number, x: number) => { const u = row / (n - 1), a = H * (.075 * (1 - u) + .018); return H * (.2 + .74 * u ** .92) + Math.sin(x / W * 5.2 + row * 1.7) * a + Math.sin(x / W * 11 + row * 2.9) * a * .3; };
  // blue hills behind everything
  for (const [q, col] of [[.07, '#9DB8CF'], [.13, '#86AAB0']] as const) { p.depth = q < .1 ? 1 : .9; p.fill(c => { c.moveTo(0, H); for (let x = 0; x <= W; x += 8) c.lineTo(x, H * q + Math.sin(x / W * 7 + q * 90) * H * .03 + Math.sin(x / W * 17 + q * 40) * H * .012); c.lineTo(W, H); }, col); }
  rows.forEach((m, row) => {
    p.depth = .82 * (1 - row / (n - 1)) + .04; const gap = W / m, w = gap * (wide ? .56 : .64), y = (x: number) => hill(row, x), col = GRASS[Math.round(row / (n - 1) * (GRASS.length - 1))];
    p.fill(c => { c.moveTo(0, H + 2); for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, y(x) - w * .12); c.lineTo(W, H + 2); }, col);
    p.a.strokeStyle = tint(col, .1); p.a.lineWidth = 1; for (let i = 0; i < W / 7; i++) { const x = r() * W, b = y(x) + r() * w * .5; p.a.beginPath(); p.a.moveTo(x, b); p.a.lineTo(x + 1.5, b - 2 - r() * w * .05); p.a.stroke(); }
    for (let i = 0; i < m * 1.1; i++) { const x = r() * W; tree(p, x, y(x) - w * .06, w * (.7 + r() * .5), r); }
    const off = row % 2 ? .28 : -.02;
    for (let i = 0; i < m; i++) { const x = (i + .5 + off * .8) * gap + (r() - .5) * gap * .2 - w * .12; house(p, x, y(x) + w * .06, w * (.88 + r() * .2), ORDER[id++] + 1, r); if (r() < .5) { const q = x + gap * .5; tree(p, q, y(q) + w * .13, w * (.5 + r() * .35), r); } }
  });
  p.depth = 0; p.fill(c => { c.moveTo(0, H + 2); for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, H * .965 + Math.sin(x / W * 5) * H * .012); c.lineTo(W, H + 2); }, GRASS.at(-1)!);
  return p.done();
}

/** This side of the street: your home, with someone in the window, a big tree and the poles that carry the power. */
export function buildHome(W: number, H: number, k: number, at: number, scale = 1): Plate & { window: [number, number, number, number] } {
  const p = new Pen(W, H, k), r = rnd(21), wide = W / H > 1.35, w = (wide ? Math.min(W * .235, H * .62) : Math.min(W * .4, H * .5)) * scale, x = W * at, y = H * .93, h = w * .56, t = y - h, up = w * .3, d = w * .16; p.depth = 0;
  const gy = (q: number) => H * .9 - Math.sin((q / W - at) * 3.1 + 1.57) * H * .035;
  // poles and wires, sagging the way real ones do
  const poles = (wide ? [-.42, -.14, .14, .42, .7, .98, 1.26] : [-.7, -.2, .3, .8, 1.3]).map((a, i) => [(a + at * .3) * W, H * .9 - (wide ? H * .72 : H * .66) * (1 + (i % 2 ? .02 : -.02))] as [number, number]);
  for (let i = 0; i < poles.length - 1; i++) for (const o of [-1, 0, 1]) { const [a, b] = poles[i], [c0, e] = poles[i + 1], s = w * .11, yy = o ? H * .012 : 0; p.a.strokeStyle = '#2B2F45'; p.a.lineWidth = Math.max(.8, w * .0038); p.a.beginPath(); p.a.moveTo(a + o * s, b + yy); p.a.quadraticCurveTo((a + c0) / 2, Math.max(b, e) + H * .1, c0 + o * s, e + yy); p.a.stroke(); }
  for (const [a, b] of poles) { const q = w * .021; p.fill(c => c.rect(a - q, b - H * .03, q * 2, H), '#5A4A48'); p.fill(c => c.rect(a - q, b - H * .03, q * .8, H), '#77625C'); p.fill(c => c.roundRect(a - w * .14, b, w * .28, w * .022, 2), '#4A3E40'); for (const o of [-1, 0, 1]) p.fill(c => c.rect(a + o * w * .11 - w * .007, b - w * .026, w * .014, w * .03), '#C9D4DA'); }
  p.fill(c => { c.moveTo(0, H + 2); for (let q = 0; q <= W + 6; q += 6) c.lineTo(q, gy(q)); c.lineTo(W, H + 2); }, '#2E6B4C');
  p.fill(c => { c.moveTo(0, H + 2); for (let q = 0; q <= W + 6; q += 6) c.lineTo(q, gy(q) + H * .05 + Math.sin(q / W * 9) * 3); c.lineTo(W, H + 2); }, '#235843');
  for (let i = 0; i < W / 3; i++) { const q = r() * W, b = gy(q) + r() * H * .1; p.a.strokeStyle = r() < .5 ? '#4B8A5C' : '#1D4E3C'; p.a.lineWidth = 1.2; p.a.beginPath(); p.a.moveTo(q, b); p.a.lineTo(q + (r() - .5) * 5, b - 4 - r() * 7); p.a.stroke(); }
  tree(p, x - w * .82, y - w * .01, w * .86, r, true); tree(p, x + w * .9, y + w * .01, w * .64, r, true);
  // path to the door
  p.fill(c => { c.moveTo(x + w * .2, y); c.lineTo(x + w * .34, y); c.quadraticCurveTo(x + w * .34, y + H * .05, x + w * .5, H + 2); c.lineTo(x + w * .16, H + 2); c.quadraticCurveTo(x + w * .16, y + H * .05, x + w * .2, y); }, '#C9B79E');
  p.fill(c => c.ellipse(x + d * .3, y + 2, w * .66, w * .035, 0, 0, 7), 'rgba(10,40,38,.45)');
  p.fill(c => c.rect(x + w / 2, t, d, h), '#C79A66'); p.fill(c => c.rect(x - w / 2, t, w, h), '#F7D9A0');
  p.a.strokeStyle = 'rgba(160,110,60,.22)'; p.a.lineWidth = 1; for (let q = t + w * .05; q < y; q += w * .042) { p.a.beginPath(); p.a.moveTo(x - w / 2, q); p.a.lineTo(x + w / 2, q); p.a.stroke(); }
  p.fill(c => c.rect(x - w * .3, t - up * 1.12, w * .085, up), '#A9614C'); p.fill(c => c.rect(x - w * .312, t - up * 1.15, w * .11, w * .025), '#7A4438');
  p.fill(c => { c.moveTo(x + w / 2, t); c.lineTo(x + w / 2 + d, t); c.lineTo(x + w / 2 + d * .5, t - up * .9); }, '#C79A66');
  const roof = p.a.createLinearGradient(0, t - up, 0, t); roof.addColorStop(0, '#B4564A'); roof.addColorStop(1, '#8C3D3E');
  p.fill(c => { c.moveTo(x - w * .56, t + w * .025); c.lineTo(x - w * .44, t - up * .95); c.lineTo(x + w / 2 + d * .5, t - up * .95); c.lineTo(x + w * .55, t + w * .025); }, roof);
  p.a.strokeStyle = 'rgba(60,15,25,.22)'; for (let i = 1; i < 7; i++) { const q = t - up * .95 * i / 7; p.a.beginPath(); p.a.moveTo(x - w * .55 + w * .11 * i / 7, q); p.a.lineTo(x + w * .54 + (d * .5 - w * .05) * i / 7, q); p.a.stroke(); }
  p.fill(c => c.rect(x - w * .56, t + w * .012, w * 1.11, w * .022), '#FFF6E4');
  // the big window
  const wx = x - w * .4, wy = t + w * .13, ww = w * .5, wh = w * .27; p.pane(wx, wy, ww, wh, HOME + 1, w * .012, '#FFFDF6');
  const ink = '#2A2036', sil = (f: Draw) => { p.a.fillStyle = ink; p.a.globalAlpha = .82; p.a.beginPath(); f(p.a); p.a.fill(); p.a.globalAlpha = 1; p.g.fillStyle = '#050'; p.g.beginPath(); f(p.g); p.g.fill(); }, u = wh, b = wy + wh;
  // armchair, person, and the machine beside them
  sil(c => { c.roundRect(wx + ww * .2, b - u * .62, u * .24, u * .62, u * .1); c.roundRect(wx + ww * .2, b - u * .3, u * .74, u * .3, u * .06); c.roundRect(wx + ww * .2 + u * .62, b - u * .42, u * .15, u * .42, u * .06); });
  sil(c => { c.arc(wx + ww * .2 + u * .38, b - u * .68, u * .115, 0, 7); c.roundRect(wx + ww * .2 + u * .25, b - u * .58, u * .27, u * .36, u * .11); c.roundRect(wx + ww * .2 + u * .3, b - u * .34, u * .42, u * .12, u * .05); });
  sil(c => { c.roundRect(wx + ww * .74, b - u * .42, u * .27, u * .42, u * .05); });
  p.g.fillStyle = '#0F0'; p.g.fillRect(wx + ww * .74 + u * .07, b - u * .34, u * .13, u * .05);
  p.a.strokeStyle = ink; p.a.lineWidth = Math.max(1, u * .02); p.a.beginPath(); p.a.moveTo(wx + ww * .2 + u * .47, b - u * .65); p.a.quadraticCurveTo(wx + ww * .62, b - u * .2, wx + ww * .74 + u * .1, b - u * .42); p.a.stroke();
  p.line(c => { c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + u * .22); c.moveTo(wx, wy + u * .22); c.lineTo(wx + ww, wy + u * .22); }, '#FFFDF6', Math.max(1, w * .009));
  p.fill(c => c.roundRect(wx - w * .02, b + w * .012, ww + w * .04, w * .024, 2), '#FFF6E4');
  // door and porch light
  p.fill(c => c.roundRect(x + w * .185, t + w * .13, w * .17, h - w * .13, [w * .02, w * .02, 0, 0]), '#FFF6E4'); p.fill(c => c.roundRect(x + w * .2, t + w * .145, w * .14, h - w * .145, [w * .014, w * .014, 0, 0]), '#2F6F73');
  p.pane(x + w * .228, t + w * .18, w * .084, w * .09, HOME + 1, w * .042, '#255A5E'); p.fill(c => c.arc(x + w * .222, t + h * .72, w * .009, 0, 7), '#F5C95B');
  p.fill(c => c.rect(x + w * .17, y - w * .012, w * .2, w * .016), '#A9977F');
  for (const q of [-.47, -.33, -.18, -.05, .06]) { const bx = x + q * w, s = w * .085; p.fill(c => { c.arc(bx, y - s * .35, s * .62, 0, 7); c.arc(bx + s * .55, y - s * .2, s * .45, 0, 7); }, '#3F8258'); p.fill(c => c.arc(bx - s * .12, y - s * .5, s * .36, 0, 7), '#61A066'); }
  p.fill(c => { c.rect(x + w * .6, y - w * .13, w * .014, w * .16); }, '#6B5148'); p.fill(c => c.roundRect(x + w * .56, y - w * .18, w * .1, w * .06, [w * .03, w * .03, 2, 2]), '#3E67B0');
  p.lamps.push({ x: wx + ww / 2, y: wy + wh * .5, size: w * .8, rank: HOME + 1 }, { x: x + w * .27, y: t + w * .22, size: w * .3, rank: HOME + 1 });
  return { ...p.done(), window: [wx, wy, ww, wh] };
}
