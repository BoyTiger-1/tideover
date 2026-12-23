/**
 * The country at night, as one WebGL scene that stays mounted behind every page. Pages describe a shot (where to look,
 * how much of each county is dark, what to mark) and the camera flies there.
 *
 * World units are kilometres on the same Albers projection as the us-atlas county shapes, north up.
 */
import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { load, loadBin, loadCounties } from '../data';
import type { County } from '../engine/features';

export const KM = 6371 / 1300;
const albers = geoAlbersUsa().scale(1300).translate([487.5, 305]);
/** Longitude and latitude to world kilometres. Puerto Rico, which the projection leaves out, is drawn off Florida. */
export function world(lon: number, lat: number): [number, number] {
  const p = albers([lon, lat]); if (p) return [p[0] * KM, -p[1] * KM];
  return [4640 + (lon + 66.4) * 104, -2900 + (lat - 18.2) * 111];
}
export type Topo = Topology<{ counties: GeometryCollection; states: GeometryCollection; nation: GeometryCollection }>;
export interface Cam { x: number; y: number; dist: number; pitch: number; yaw: number }
export interface Mark { x: number; y: number; label?: string; kind: 'home' | 'dead' | 'place' | 'ring'; r?: number; under?: boolean }
export interface Shot {
  cam: Cam; /** where the camera target sits on screen, -1 to 1 */ off: [number, number];
  /** share of each county without power, 0 to 1; anything missing is lit */
  dark?: Map<number, number>;
  /** counties to push back because there is nothing to say about them */
  dim?: (fips: number) => boolean;
  /** show homes on powered equipment in amber */
  amber?: boolean;
  outline?: number[]; hover?: number | null; borders?: boolean; marks?: Mark[]; fast?: boolean;
 /** counties washed in gold, 0 to 1 */ tint?: Map<number, number>; }
export const US: Cam = { x: 487.5 * KM, y: -315 * KM, dist: 5900, pitch: 1.42, yaw: 0 };

interface Places { n: number; x: Float32Array; y: Float32Array; cust: Uint16Array; county: Uint16Array; rad: Float32Array }
interface Base { cs: County[]; idx: Map<number, number>; cx: Float32Array; cy: Float32Array; places: Places }
let baseP: Promise<Base> | null = null;
export const loadBase = () => (baseP ??= Promise.all([loadCounties(), loadBin('lights.bin')]).then(([cs, b]) => {
  const u = new Uint16Array(b), n = u.length / 5, x = new Float32Array(n), y = new Float32Array(n), rad = new Float32Array(n);
  for (let i = 0; i < n; i++) { [x[i], y[i]] = world(u[i] / 65535 * 115 - 180, u[n + i] / 65535 * 55 + 17); rad[i] = u[4 * n + i] / 100; }
  const cx = new Float32Array(cs.length), cy = new Float32Array(cs.length); cs.forEach((c, i) => { [cx[i], cy[i]] = world(c.lon, c.lat); });
  return { cs, idx: new Map(cs.map((c, i) => [c.fips, i])), cx, cy, places: { n, x, y, rad, cust: u.subarray(2 * n, 3 * n), county: u.subarray(3 * n, 4 * n) } };
}).catch(e => { baseP = null; throw e; }));

export interface Shapes { path: Map<number, Path2D>; states: Path2D; box: Map<number, [number, number, number, number]>; d: Map<number, string> }
let shapeP: Promise<Shapes> | null = null;
export const loadShapes = () => (shapeP ??= load<Topo>('counties-albers-10m.json').then(t => {
  const p = geoPath(), path = new Map<number, Path2D>(), box = new Map<number, [number, number, number, number]>(), dd = new Map<number, string>();
  for (const f of feature(t, t.objects.counties).features) { const d = p(f); if (!d) continue; const [[a, b], [c, e]] = p.bounds(f); path.set(+f.id!, new Path2D(d)); dd.set(+f.id!, d); box.set(+f.id!, [a, b, c, e]); }
  return { path, box, d: dd, states: new Path2D(p(mesh(t, t.objects.states)) ?? '') };
}).catch(e => { shapeP = null; throw e; }));

const VS = `attribute vec4 a;uniform sampler2D tex;uniform vec3 eye;uniform mat3 rot;uniform vec2 f;uniform vec2 off;uniform float px;uniform float near;uniform float amber;uniform mediump float halo;uniform vec4 reg;uniform mediump float gain;varying vec3 col;varying float al;
void main(){vec3 p=rot*(vec3(a.xy,0.)-eye);float z=max(-p.z,.01);gl_Position=vec4(p.xy*f/z+off,0.,1.);if(-p.z<.4)gl_Position=vec4(9.,9.,9.,1.);
vec4 t=texture2D(tex,(vec2(mod(a.z,64.),floor(a.z/64.))+.5)/64.);float dark=t.r*1.03-.015;float b=smoothstep(dark-.012,dark+.012,a.w);float h=fract(a.w*97.31+a.z*.137);
float am=amber*step(h,t.g*.25);float s=clamp(px*(.55+.5*fract(a.w*37.))/z,near,22.);float on=max(b,am*.75);
gl_PointSize=halo>0.?s*7.*on:s*mix(.8,1.,b)*(1.+am*.9);
vec3 c=mix(vec3(.31,.26,.24)*.5,vec3(1.,.93,.84),b);c=mix(c,vec3(1.,.70,.10)*mix(.62,1.,b),am);
al=gain*(1.-t.b*.72)*(reg.w>0.?1.-step(distance(a.xy,reg.xy),reg.z)*reg.w:1.);col=c;}`;
const FS = `precision mediump float;uniform mediump float halo;varying vec3 col;varying float al;void main(){vec2 q=gl_PointCoord-.5;float r=dot(q,q)*4.;if(r>1.)discard;gl_FragColor=vec4(col*al*(halo>0.?pow(1.-r,3.)*halo:pow(1.-r,1.2)),1.);}`;

const hash = (n: number) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
export const REGION_KM = 230;

export class NightScene {
  shot: Shot = { cam: US, off: [0, 0] };
  cur: Cam = { ...US }; private off: [number, number] = [0, 0];
  private gl: WebGLRenderingContext | null; private ctx: CanvasRenderingContext2D;
  private raf = 0; private W = 0; private H = 0; private dpr = 1; private U: Record<string, WebGLUniformLocation | null> = {};
  private usBuf: WebGLBuffer | null = null; private nUs = 0; private regBuf: WebGLBuffer | null = null; private nReg = 0; private reg: [number, number] | null = null;
  private tex = new Uint8Array(64 * 64 * 4); private f = new Float32Array(4096); private dirty = true; private base: Base | null = null; private shapes: Shapes | null = null;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private born = 0; private mx = 0; private my = 0; private tx = 0; private ty = 0;
  private stop: () => void;
  constructor(private cv: HTMLCanvasElement, private over: HTMLCanvasElement, private onReady: () => void) {
    this.gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); this.ctx = over.getContext('2d')!;
    const gl = this.gl; if (gl && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1) this.gl = null;
    if (this.gl) this.setup(this.gl);
    const ro = new ResizeObserver(() => this.size()); ro.observe(cv); this.size();
    const move = (e: PointerEvent) => { if (!this.calm && e.pointerType === 'mouse') { this.tx = e.clientX / innerWidth - .5; this.ty = e.clientY / innerHeight - .5; this.wake(); } };
    const vis = () => { if (!document.hidden) this.wake(); };
    addEventListener('pointermove', move, { passive: true }); document.addEventListener('visibilitychange', vis);
    this.stop = () => { ro.disconnect(); removeEventListener('pointermove', move); document.removeEventListener('visibilitychange', vis); cancelAnimationFrame(this.raf); };
    loadBase().then(b => { this.base = b; this.buildUs(b); this.born = performance.now(); this.dirty = true; this.region(); this.wake(); this.onReady(); }).catch(() => {});
    loadShapes().then(s => { this.shapes = s; this.dirty = true; this.wake(); }).catch(() => {});
    document.fonts?.ready.then(() => { this.dirty = true; this.wake(); });
  }
  destroy() { this.stop(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
  set(s: Shot) { const first = !this.born; this.shot = s; this.dirty = true; if (first || this.calm) { this.cur = { ...s.cam }; this.off = [...s.off]; } this.region(); this.wake(); }
  private setup(gl: WebGLRenderingContext) {
    const sh = (t: number, s: string) => { const q = gl.createShader(t)!; gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(q)); return q; }, p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
    for (const u of ['tex', 'eye', 'rot', 'f', 'off', 'px', 'near', 'amber', 'halo', 'reg', 'gain']) this.U[u] = gl.getUniformLocation(p, u);
    gl.enableVertexAttribArray(gl.getAttribLocation(p, 'a')); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(.027, .043, .102, 1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  private size() { const r = this.cv.getBoundingClientRect(); this.dpr = Math.min(2, devicePixelRatio || 1); this.W = r.width; this.H = r.height; for (const c of [this.cv, this.over]) { c.width = this.W * this.dpr; c.height = this.H * this.dpr; } this.dirty = true; this.wake(); }
  /** One light per 2,500 customers, for the whole country. */
  private buildUs(b: Base) {
    const P = b.places, out: number[] = [];
    for (let i = 0; i < P.n; i++) { const w = P.cust[i] / 2500, k = Math.floor(w) + (hash(i) < w % 1 ? 1 : 0);
      for (let j = 0; j < k; j++) { const s = i * 7 + j * 131, r = Math.min(P.rad[i], 14) * Math.sqrt(hash(s + 1)), a = hash(s + 2) * 6.283; out.push(P.x[i] + (j ? r * Math.cos(a) : 0), P.y[i] + (j ? r * Math.sin(a) : 0), P.county[i], hash(s + 3)); } }
    this.nUs = out.length / 4; if (this.gl) { this.usBuf = this.gl.createBuffer(); this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.usBuf); this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(out), this.gl.STATIC_DRAW); } else this.flat = new Float32Array(out);
  }
  private flat: Float32Array | null = null;
  /** Up close, every ZIP code gets its own streets. */
  private region() {
    const b = this.base, c = this.shot.cam; if (!b || c.dist > 700 || (this.reg && Math.hypot(this.reg[0] - c.x, this.reg[1] - c.y) < 70)) return;
    this.reg = [c.x, c.y]; const P = b.places, near: number[] = []; let tot = 0;
    for (let i = 0; i < P.n; i++) if (Math.hypot(P.x[i] - c.x, P.y[i] - c.y) < REGION_KM) { near.push(i); tot += P.cust[i]; }
    const per = Math.max(40, tot / (innerWidth < 700 ? 15000 : 36000)), out: number[] = [];
    for (const i of near) { const w = P.cust[i] / per, k = Math.floor(w) + (hash(i + .5) < w % 1 ? 1 : 0), R = Math.min(P.rad[i], 9), st = Math.max(.35, R / 9), th = (hash(i * 3.1) - .5) * .7, cs = Math.cos(th), sn = Math.sin(th);
      for (let j = 0; j < k; j++) { const s = i * 13.7 + j * 3.3, g = Math.sqrt(-2 * Math.log(1 - hash(s) * .98)) * .62, r = R * g, a = hash(s + 1) * 6.283; let u = r * Math.cos(a), v = r * Math.sin(a); if (hash(s + 2) < .5) u = Math.round(u / st) * st; else v = Math.round(v / st) * st;
        out.push(P.x[i] + u * cs - v * sn, P.y[i] + u * sn + v * cs, P.county[i], hash(s + 4)); } }
    this.nReg = out.length / 4; if (this.gl) { this.regBuf ??= this.gl.createBuffer(); this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.regBuf); this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(out), this.gl.DYNAMIC_DRAW); }
  }
  private at = 0;
  private wake() { if (!this.raf) this.at = performance.now(); if (!this.raf) this.raf = requestAnimationFrame(this.frame); }
  private frame = () => {
    this.raf = 0; if (!this.W || document.hidden) return;
    // Eased by elapsed time, so a flight takes as long on a slow phone as on a fast laptop.
    const now = performance.now(), dt = Math.min(120, now - this.at || 17); this.at = now;
    const s = this.shot, ease = (k: number) => 1 - (1 - k) ** (dt / 16.7), e = this.calm ? 1 : ease(.085), c = this.cur; let moving = false;
    // Zoom on a log scale so a flight from the whole country to one town feels even.
    for (const k of ['x', 'y', 'pitch', 'yaw'] as const) { const d = s.cam[k] - c[k]; if (Math.abs(d) > (k === 'x' || k === 'y' ? c.dist * 2e-4 : 1e-4)) { c[k] += d * e; moving = true; } else c[k] = s.cam[k]; }
    { const d = Math.log(s.cam.dist / c.dist); if (Math.abs(d) > 1e-3) { c.dist *= Math.exp(d * e); moving = true; } else c.dist = s.cam.dist; }
    for (const i of [0, 1]) { const d = s.off[i] - this.off[i]; if (Math.abs(d) > 5e-4) { this.off[i] += d * e; moving = true; } else this.off[i] = s.off[i]; }
    this.mx += (this.tx - this.mx) * .06; this.my += (this.ty - this.my) * .06; if (Math.abs(this.tx - this.mx) + Math.abs(this.ty - this.my) > .002) moving = true;
    if (this.base) { const cs = this.base.cs; for (let i = 0; i < cs.length; i++) { const t = s.dark?.get(cs[i].fips) ?? 0, d = t - this.f[i]; if (Math.abs(d) > .003) { this.f[i] += d * (s.fast ? ease(.3) : this.calm ? 1 : ease(.11)); moving = true; } else this.f[i] = t; } }
    const age = this.born ? Math.min(1, (performance.now() - this.born) / 900) : 0; if (this.born && age < 1) moving = true;
    if (moving || this.dirty) { this.dirty = false; this.draw(this.calm && this.born ? 1 : age); }
    if (moving) this.raf = requestAnimationFrame(this.frame);
  };
  private cam(): Cam { const k = this.cur.dist > 700 ? .25 : 1; return { ...this.cur, yaw: this.cur.yaw + this.mx * .05 * k, pitch: Math.min(1.55, this.cur.pitch + this.my * .03 * k) }; }
  private view() {
    const c = this.cam(), sp = Math.sin(c.pitch), cp = Math.cos(c.pitch), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), eye = [c.x - sy * cp * c.dist, c.y - cy * cp * c.dist, sp * c.dist];
    const W = this.W, H = this.H, f: [number, number] = W > H ? [1.75, 1.75 * W / H] : [2.1 * H / W * .62, 2.1 * .62];
    return { eye, rot: [[cy, -sy, 0], [sy * sp, cy * sp, cp], [-sy * cp, -cy * cp, sp]], f };
  }
  /** World kilometres to screen pixels. */
  project(x: number, y: number, v = this.view()): [number, number, number] {
    const p = [x - v.eye[0], y - v.eye[1], -v.eye[2]], q = v.rot.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), z = Math.max(-q[2], .01);
    return [(q[0] * v.f[0] / z + this.off[0] + 1) / 2 * this.W, (1 - (q[1] * v.f[1] / z + this.off[1])) / 2 * this.H, z];
  }
  /** County under a point on screen. */
  pick(sx: number, sy: number): number | null {
    if (!this.shapes) return null; const v = this.view(), a = (sx / this.W * 2 - 1 - this.off[0]) / v.f[0], b = (1 - sy / this.H * 2 - this.off[1]) / v.f[1];
    const d = [0, 1, 2].map(j => v.rot[0][j] * a + v.rot[1][j] * b - v.rot[2][j]); if (d[2] >= 0) return null; const t = -v.eye[2] / d[2], X = (v.eye[0] + d[0] * t) / KM, Y = -(v.eye[1] + d[1] * t) / KM;
    for (const [f, q] of this.shapes.box) if (X >= q[0] && X <= q[2] && Y >= q[1] && Y <= q[3] && this.ctx.isPointInPath(this.shapes.path.get(f)!, X, Y)) return f; return null;
  }
  private draw(age: number) {
    const { gl, base: b, W, H, dpr } = this, s = this.shot, v = this.view(), c = this.cur, near = Math.min(1, Math.max(0, (900 - c.dist) / 450)) * (this.reg && Math.hypot(this.reg[0] - c.x, this.reg[1] - c.y) < 160 ? 1 : 0);
    if (b) for (let i = 0; i < b.cs.length; i++) { this.tex[i * 4] = Math.round(this.f[i] * 255); this.tex[i * 4 + 1] = Math.min(255, Math.round(b.cs[i].dme / Math.max(1, b.cs[i].customers) * 1020)); this.tex[i * 4 + 2] = s.dim?.(b.cs[i].fips) ? 255 : 0; this.tex[i * 4 + 3] = 255; }
    if (gl) {
      gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
      if (b) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.tex);
        const U = this.U; gl.uniform3fv(U.eye, v.eye); gl.uniformMatrix3fv(U.rot, false, [0, 1, 2].flatMap(j => v.rot.map(r => r[j]))); gl.uniform2fv(U.f, v.f); gl.uniform2fv(U.off, this.off); gl.uniform1f(U.amber, s.amber ? 1 : 0);
        const go = (buf: WebGLBuffer, n: number, px: number, min: number, gain: number, reg: number[], halo: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.uniform4fv(U.reg, reg); gl.uniform1f(U.px, px * dpr); gl.uniform1f(U.near, min * dpr); gl.uniform1f(U.gain, gain * age); gl.uniform1f(U.halo, 0); gl.drawArrays(gl.POINTS, 0, n); if (halo) { gl.uniform1f(U.halo, halo); gl.drawArrays(gl.POINTS, 0, n >> 1); } };
        const small = Math.min(1, Math.max(.6, W / 1200));
        if (this.usBuf) go(this.usBuf, this.nUs, 1900 * Math.max(.7, 5900 / Math.max(c.dist, 900) * .12 + .9), 1.25, 1, near > 0 ? [this.reg![0], this.reg![1], REGION_KM, near] : [0, 0, 0, 0], 0);
        if (this.regBuf && near > 0) go(this.regBuf, this.nReg, 210 * Math.min(1.2, Math.max(.8, H / 800)) * small, 1, near, [0, 0, 0, 0], W < 620 ? .035 : .07);
      }
    }
    const x = this.ctx; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    if (!gl) { x.fillStyle = '#070B1A'; x.fillRect(0, 0, W, H); if (this.flat) for (let i = 0; i < this.flat.length; i += 4) { const q = this.project(this.flat[i], this.flat[i + 1], v); if (q[0] < 0 || q[0] > W || q[1] < 0 || q[1] > H) continue; x.fillStyle = this.flat[i + 3] > this.f[this.flat[i + 2]] ? '#E8D9C8' : '#26325C'; x.fillRect(q[0], q[1], 1.4, 1.4); } }
    this.lines(x, v, age);
    for (const m of s.marks ?? []) this.mark(x, m, v);
  }
  private lines(x: CanvasRenderingContext2D, v: ReturnType<NightScene['view']>, age: number) {
    const sh = this.shapes, s = this.shot; if (!sh) return; const c = this.cur;
    // County edges are straightened into the camera by an affine fit around the target, good enough at this tilt.
    const o = this.project(c.x, c.y, v), u = c.dist * .12, ax = this.project(c.x + u, c.y, v), ay = this.project(c.x, c.y + u, v), k = KM / u;
    const flat = c.pitch > 1.2; if (!flat) { for (const f of [...(s.outline ?? []), ...(s.hover ? [s.hover] : [])]) this.ring(x, f, v, f === s.hover ? '#FFC021' : '#EAF1FFB0', f === s.hover ? 2 : 1.3); return; }
    x.save(); x.transform((ax[0] - o[0]) * k, (ax[1] - o[1]) * k, -(ay[0] - o[0]) * k, -(ay[1] - o[1]) * k, o[0], o[1]); x.translate(-c.x / KM, c.y / KM);
    const px = 1 / Math.hypot((ax[0] - o[0]) * k, (ax[1] - o[1]) * k); x.globalAlpha = age;
    if (s.tint) for (const [f, a] of s.tint) { const p = sh.path.get(f); if (p) { x.fillStyle = `rgba(255,184,48,${a})`; x.fill(p); x.strokeStyle = '#070B1A'; x.lineWidth = 1.5 * px; x.stroke(p); } }
    if (s.borders) { x.fillStyle = '#4F74D21F'; x.fill(this.land(sh)); x.strokeStyle = '#9DB7FF55'; x.lineWidth = px; x.stroke(sh.states); }
    x.strokeStyle = '#EAF1FFC0'; x.lineWidth = 1.3 * px; for (const f of s.outline ?? []) { const p = sh.path.get(f); if (p) x.stroke(p); }
    if (s.hover) { const p = sh.path.get(s.hover); if (p) { x.strokeStyle = '#FFC021'; x.lineWidth = 2 * px; x.stroke(p); } } x.restore();
  }
  private ground: Path2D | null = null;
  private land(s: Shapes) { if (!this.ground) { this.ground = new Path2D(); for (const p of s.path.values()) this.ground.addPath(p); } return this.ground; }
  private pts = new Map<number, [number, number][][]>();
  private ring(x: CanvasRenderingContext2D, f: number, v: ReturnType<NightScene['view']>, col: string, w: number) {
    let r = this.pts.get(f); if (!r) { const d = this.shapes!.d.get(f); if (!d) return; r = d.split('M').filter(Boolean).map(q => q.replace('Z', '').split('L').map(z => z.split(',').map(Number) as [number, number])); this.pts.set(f, r); }
    x.strokeStyle = col; x.lineWidth = w; x.lineJoin = 'round'; x.beginPath(); for (const g of r) { let pen = false; for (const [a, b] of [...g, g[0]]) { const q = this.project(a * KM, -b * KM, v); if (q[2] < 1) { pen = false; continue; } if (pen) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); pen = true; } } x.stroke();
  }
  private mark(x: CanvasRenderingContext2D, m: Mark, v: ReturnType<NightScene['view']>) {
    const [a, b, z] = this.project(m.x, m.y, v); if (z < 1 || a < -60 || a > this.W + 60 || b < -60 || b > this.H + 60) return;
    x.save(); x.translate(a, b);
    if (m.kind === 'home') { const g = x.createRadialGradient(0, 0, 0, 0, 0, 46); g.addColorStop(0, '#FFC021'); g.addColorStop(.09, '#FFC021'); g.addColorStop(.13, '#FFC02190'); g.addColorStop(.4, '#FFC02130'); g.addColorStop(1, '#FFC02100'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 46, 0, 7); x.fill(); }
    else if (m.kind === 'dead') { x.strokeStyle = '#FFC021'; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, 6, 0, 7); x.stroke(); }
    else if (m.kind === 'ring') { x.strokeStyle = '#FFC021'; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, Math.max(3, m.r ?? 10), 0, 7); x.stroke(); }
    else { x.fillStyle = '#EAF1FF'; x.fillRect(-4, -4, 8, 8); }
    if (m.label) { x.font = '700 16px "SN Pro Variable","Atkinson Hyperlegible Next Variable",sans-serif'; const w = x.measureText(m.label).width, right = a + 24 + w > this.W - 8, lx = m.under ? -w / 2 : !right ? 16 : a - 24 - w > 8 ? -16 - w : Math.min(-w / 2, this.W - 14 - w - a), ly = m.under || (right && a - 24 - w <= 8) ? 34 : -9; x.fillStyle = '#070B1AE6'; x.fillRect(lx - 6, ly - 16, w + 12, 23); x.fillStyle = m.kind === 'place' ? '#EAF1FF' : '#FFC021'; x.fillText(m.label, lx, ly); }
    x.restore();
  }
}
