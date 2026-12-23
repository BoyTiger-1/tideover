/** The street: a sky that follows the clock and the weather, and a hundred homes under it, plus yours. */
import { inkOn, lightAt, type Light } from './palette';
import { buildHome, buildTown, HOME, type Plate } from './town';

export interface Look {
  hour: number; /** 0 clear, 1 the storm is here */ storm: number; /** 0 to 1, drives rain and cloud speed */ wind: number;
  /** how many of the hundred have power */ lit: number; home: 'grid' | 'battery' | 'dark'; /** battery left, 0 to 1 */ level: number;
  /** pixels between the bottom of the window and the bottom of the street */ lift: number;
  /** 0 to 1, how much the street is pushed back so words can sit over it */ hush: number;
  /** hold still, to save a phone's battery */ still?: boolean; /** jump rather than ease */ fast?: boolean;
}
export const DAY: Look = { hour: 10, storm: 0, wind: .15, lit: 100, home: 'grid', level: 1, lift: 0, hush: 0 };

const QUAD = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const SKY = `precision highp float;varying vec2 uv;uniform vec3 T,M,L,CL,CS;uniform float asp,hz,night,cover,t,wind,stars;uniform vec2 sun,moon;uniform sampler2D N;
float f(vec2 p){return texture2D(N,p).r*.62+texture2D(N,p*3.1+.37).r*.26+texture2D(N,p*8.7+.11).r*.12;}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){float g=clamp((uv.y-hz)/(1.-hz),0.,1.);vec3 c=g<.42?mix(L,M,smoothstep(0.,.42,g)):mix(M,T,smoothstep(.42,1.,g));
vec2 q=vec2(uv.x*asp,uv.y);
if(night>.02){vec2 s=q*46.,i=floor(s);float r=h(i);vec2 o=vec2(h(i+7.3),h(i+3.1))*.7+.15;float d=length(fract(s)-o);float b=smoothstep(.075*(.4+r),0.,d)*step(1.-.42*stars,h(i+1.7));c+=vec3(.95,.93,1.)*b*night*smoothstep(.05,.4,g)*(1.-cover*.9)*(.5+.5*r)*1.4;}
float ds=distance(q,vec2(sun.x*asp,sun.y));float day=1.-night;c+=vec3(1.,.78,.45)*(exp(-ds*5.)*.5*day+smoothstep(.052,.046,ds)*day*1.2)*(1.-cover);
vec2 mq=q-vec2(moon.x*asp,moon.y);float dm=length(mq);float disc=smoothstep(.041,.038,dm);float cres=disc*(1.-smoothstep(.036,.04,length(mq-vec2(.02,.012)))*0.)*smoothstep(.026,.034,length(mq-vec2(.021,.013)));c+=vec3(1.,.95,.82)*(cres*1.05+exp(-dm*9.)*.16)*night*(1.-cover);
float k=1./(g+.34);vec2 p=vec2((uv.x-.5)*asp*k*.16,k*.21)+vec2(t*(.0022+.012*wind),t*.0009);
float n=f(p),lo=mix(.62,.24,cover),d=smoothstep(lo,lo+.2,n);float l=f(p+vec2(-.018,.03));vec3 cc=mix(CS,CL,clamp(.55+(n-l)*4.2+(1.-d)*.45,0.,1.));
d*=mix(.88,.97,cover)*smoothstep(-.02,.2,g);c=mix(c,cc,d);c+=(h(gl_FragCoord.xy)-.5)*.012;gl_FragColor=vec4(c,1.);}`;
const PLATE_V = 'attribute vec2 p;uniform vec4 box;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(box.xy+(p*.5+.5)*box.zw,0.,1.);}';
const PLATE_F = `precision highp float;varying vec2 uv;uniform sampler2D A,D;uniform vec3 amb,haze;uniform float lit,night,storm,own,level,hush;
void main(){vec4 a=texture2D(A,uv);if(a.a<.004)discard;vec3 col=a.rgb/a.a;vec4 d=texture2D(D,uv);float id=floor(d.r*255.+.5);
float yours=step(${HOME}.5,id)*step(id,${HOME + 1}.5);float on=yours>.5?own:id>.5?clamp(lit-(id-1.),0.,1.):0.;
vec3 c=col*amb;c=mix(c,vec3(dot(c,vec3(.3,.55,.15))),storm*.3);c=mix(c,haze,d.b*d.b*mix(.42,.62,storm)*mix(1.,.55,night));
vec3 warm=yours>.5?mix(vec3(1.,.50,.12),vec3(1.,.74,.30),level):vec3(1.,.86,.60);float gl=d.g;
vec3 off=mix(col*amb,vec3(.03,.04,.09),night*.75);vec3 onc=warm*mix(.98,1.05,night);c=mix(c,mix(off,onc,on),gl);
c*=1.-hush*.62*(1.-gl*on*.5);gl_FragColor=vec4(c*a.a,a.a);}`;
const GLOW_V = `attribute vec4 a;uniform vec4 box;uniform float lit,own,px,night;varying float b;varying float y;void main(){y=step(${HOME}.5,a.w);float on=y>.5?own:clamp(lit-(a.w-1.),0.,1.);b=on*night;gl_Position=vec4(box.x+a.x*box.z,box.y+(1.-a.y)*box.w,0.,1.);gl_PointSize=b>.001?a.z*px*mix(2.7,2.9,y):0.;}`;
const GLOW_F = 'precision mediump float;varying float b;varying float y;uniform float level;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float g=pow(1.-r,2.4)*b*mix(.46,.62,y);gl_FragColor=vec4(mix(vec3(1.,.72,.36),vec3(1.,.56,.14),y)*g,g*.12);}';
const RAIN = `precision highp float;varying vec2 uv;uniform float t,storm,wind,asp,night;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float lay(float s,float v,float w){vec2 p=vec2(uv.x*asp,uv.y);p.x+=p.y*(.12+wind*.55);p*=vec2(s,s*.11);p.y+=t*v;vec2 i=floor(p),f=fract(p);float r=h(i);float x=.2+.6*h(i+3.);return smoothstep(w,0.,abs(f.x-x))*smoothstep(0.,.25,f.y)*smoothstep(1.,.5,f.y)*step(1.-storm*.62,r);}
void main(){float a=lay(26.,2.6,.045)*.34+lay(46.,3.1,.06)*.22+lay(80.,3.6,.09)*.13;a*=mix(.8,.55,night);gl_FragColor=vec4(vec3(.86,.89,1.)*a,a);}`;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function program(gl: WebGLRenderingContext, v: string, f: string) {
  const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const q = gl.createShader(t)!; gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q) ?? 'shader'); gl.attachShader(p, q); }
  gl.linkProgram(p); const loc = new Map<string, WebGLUniformLocation | null>(); const u = (n: string) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n)!; };
  return { p, u, a: (n: string) => gl.getAttribLocation(p, n) };
}
type Prog = ReturnType<typeof program>;
/** Tiling cloud noise, four octaves, baked once. */
function noise(): Uint8Array {
  const S = 256, out = new Float32Array(S * S); let seed = 9; const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const [c, amp] of [[6, .5], [12, .27], [24, .15], [48, .08]]) { const g = Array.from({ length: c * c }, R); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * c, v = y / S * c, i = Math.floor(u), j = Math.floor(v), s = (q: number) => q * q * (3 - 2 * q), a = s(u - i), b = s(v - j), G = (m: number, n: number) => g[(n % c) * c + m % c]; out[y * S + x] += amp * ((G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b); } }
  return Uint8Array.from(out, v => Math.round(clamp((v - .18) / .64) * 255));
}

/** How tall the painted street is for a window this size. */
export const townH = (W: number, H: number) => W / H > 1 ? Math.min(H * .48, W * .36) : Math.min(H * .36, W * 1.05);
export class Street {
  want: Look = { ...DAY }; private cur: Look = { ...DAY }; private own = 1; private raf = 0; private W = 0; private H = 0; private k = 1; private t = 0; private last = 0; private started = false;
  private gs: WebGLRenderingContext | null; private gt: WebGLRenderingContext | null; private c2: CanvasRenderingContext2D | null = null;
  private sky?: Prog; private plate?: Prog; private glow?: Prog; private rain?: Prog; private tex: WebGLTexture[] = []; private lampBuf: WebGLBuffer[] = []; private lampN: number[] = []; private quad?: WebGLBuffer;
  private town?: Plate; private home?: ReturnType<typeof buildHome>; private Th = 0; private built = ''; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private mx = 0; private tx = 0; private off: () => void;
  constructor(private skyC: HTMLCanvasElement, private townC: HTMLCanvasElement, private onInk: (ink: 'dark' | 'light', l: Light) => void, private at = .7) {
    this.gs = skyC.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); this.gt = this.gs && townC.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    try { if (this.gs && this.gt) this.setup(this.gs, this.gt); } catch (e) { console.warn(e); this.gs = this.gt = null; }
    if (!this.gt) { const c = townC.cloneNode() as HTMLCanvasElement; townC.replaceWith(c); this.townC = c; this.c2 = c.getContext('2d'); }
    const ro = new ResizeObserver(() => this.size()); ro.observe(this.townC); const move = (e: PointerEvent) => { if (!this.calm && e.pointerType === 'mouse') { this.tx = e.clientX / innerWidth - .5; this.wake(); } }, vis = () => { if (!document.hidden) this.wake(); };
    addEventListener('pointermove', move, { passive: true }); document.addEventListener('visibilitychange', vis);
    this.off = () => { ro.disconnect(); removeEventListener('pointermove', move); document.removeEventListener('visibilitychange', vis); cancelAnimationFrame(this.raf); for (const g of [this.gs, this.gt]) g?.getExtension('WEBGL_lose_context')?.loseContext(); }; this.size();
  }
  destroy() { this.off(); }
  set(l: Look, homeAt = this.at) { if (homeAt !== this.at) { this.at = homeAt; this.built = ''; } this.want = l; if (!this.started || this.calm || l.fast) { const keep = this.started && !this.calm ? this.cur.lift : l.lift, hush = this.started && !this.calm ? this.cur.hush : l.hush; this.cur = { ...l, lift: keep, hush }; this.own = l.home === 'dark' ? 0 : 1; } this.started = true; this.wake(); }
  private setup(a: WebGLRenderingContext, b: WebGLRenderingContext) {
    const full = (gl: WebGLRenderingContext) => { const q = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); return q; };
    this.sky = program(a, QUAD, SKY); a.useProgram(this.sky.p); full(a); a.enableVertexAttribArray(this.sky.a('p')); a.vertexAttribPointer(this.sky.a('p'), 2, a.FLOAT, false, 0, 0);
    a.bindTexture(a.TEXTURE_2D, a.createTexture()); a.texImage2D(a.TEXTURE_2D, 0, a.LUMINANCE, 256, 256, 0, a.LUMINANCE, a.UNSIGNED_BYTE, noise()); a.texParameteri(a.TEXTURE_2D, a.TEXTURE_MIN_FILTER, a.LINEAR); a.texParameteri(a.TEXTURE_2D, a.TEXTURE_MAG_FILTER, a.LINEAR);
    this.plate = program(b, PLATE_V, PLATE_F); this.glow = program(b, GLOW_V, GLOW_F); this.rain = program(b, QUAD, RAIN); this.quad = b.createBuffer()!; b.bindBuffer(b.ARRAY_BUFFER, this.quad); b.bufferData(b.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1, -1, -1, 3, -1, -1, 3]), b.STATIC_DRAW); b.enable(b.BLEND);
  }
  private size() {
    const W = this.townC.clientWidth, H = this.townC.clientHeight; if (!W || !H) return; this.W = W; this.H = H; this.k = Math.min(1.5, devicePixelRatio || 1); const s = Math.min(1, this.k);
    this.skyC.width = Math.round(W * s); this.skyC.height = Math.round(H * s); this.townC.width = Math.round(W * this.k); this.townC.height = Math.round(H * this.k); this.wake();
  }
  /** Paint the plates. Phones fire resize when the address bar hides, so small height changes keep the old picture. */
  private build() {
    const key = [this.W, Math.round(this.H / 160), this.at].join(); if (key === this.built) return; this.built = key; const { W, H, k } = this; this.Th = Math.round(townH(W, H));
    this.town = buildTown(W, this.Th, k); this.home = buildHome(W, this.Th, k, this.at); const gl = this.gt; if (!gl) return;
    this.tex.forEach(t => gl.deleteTexture(t)); this.lampBuf.forEach(t => gl.deleteBuffer(t)); this.tex = []; this.lampBuf = [];
    for (const p of [this.town, this.home]) {
      for (const c of [p.art, p.data]) { const t = gl.createTexture()!, f = c === p.art ? gl.LINEAR : gl.NEAREST; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, c === p.art); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); this.tex.push(t); }
      const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p.lamps.flatMap(l => [l.x / W, l.y / this.Th, l.size, l.rank])), gl.STATIC_DRAW); this.lampBuf.push(b); this.lampN.push(p.lamps.length);
    }
    this.lampN = [this.town.lamps.length, this.home.lamps.length];
    if (gl) for (const p of [this.town, this.home]) { p.art.width = p.art.height = p.data.width = p.data.height = 1; } // the pictures live on the graphics card now
  }
  private wake() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } }
  private frame = () => {
    this.raf = 0; if (!this.W || document.hidden) return; const now = performance.now(), dt = Math.min(100, now - this.last || 16), w = this.want, c = this.cur, live = !this.calm && !w.still;
    if (live && now - this.last < 28) { this.raf = requestAnimationFrame(this.frame); return; } // clouds do not need 60 frames a second
    this.last = now; this.build(); const e = this.calm ? 1 : 1 - Math.exp(-dt / 260); let moving = false;
    let dh = ((w.hour - c.hour) % 24 + 36) % 24 - 12; if (Math.abs(dh) > .01) { c.hour += dh * e; moving = true; } else c.hour = w.hour;
    for (const q of ['storm', 'wind', 'lit', 'level', 'lift', 'hush'] as const) { const d = w[q] - c[q]; if (Math.abs(d) > (q === 'lit' || q === 'lift' ? .15 : .003)) { c[q] += d * e; moving = true; } else c[q] = w[q]; }
    const o = w.home === 'dark' ? 0 : 1; if (Math.abs(o - this.own) > .01) { this.own += (o - this.own) * e; moving = true; } else this.own = o;
    if (Math.abs(this.tx - this.mx) > .002) { this.mx += (this.tx - this.mx) * .08; moving = true; } if (live) this.t += dt / 1000;
    this.draw(); if (moving || live) this.raf = requestAnimationFrame(this.frame);
  };
  private draw() {
    const c = this.cur, { W, H, k, Th } = this, l = lightAt(c.hour, c.storm, 1 - c.lit / 100), base = c.lift, hz = clamp((base + Th * .72) / H, .05, .9), a = this.gs, b = this.gt; this.onInk(inkOn(l), l);
    if (a && this.sky) {
      const u = this.sky.u, h = ((c.hour % 24) + 24) % 24, sp = (h - 6) / 13.4, mp = ((h + 5.5) % 24) / 11; a.viewport(0, 0, this.skyC.width, this.skyC.height);
      a.uniform3fv(u('T'), l.top); a.uniform3fv(u('M'), l.mid); a.uniform3fv(u('L'), l.low); a.uniform3fv(u('CL'), l.cloudLit); a.uniform3fv(u('CS'), l.cloudShade); a.uniform1f(u('asp'), W / H); a.uniform1f(u('hz'), hz); a.uniform1f(u('night'), l.night); a.uniform1f(u('cover'), clamp(.2 + c.storm * .8)); a.uniform1f(u('t'), this.t); a.uniform1f(u('wind'), c.wind); a.uniform1f(u('stars'), .35 + .65 * (1 - c.lit / 100));
      a.uniform2f(u('sun'), .08 + .84 * sp, hz + (1 - hz) * .74 * Math.sin(clamp(sp, -.1, 1.1) * Math.PI)); a.uniform2f(u('moon'), W / H > 1 ? .8 + .15 * mp : 2, hz + (1 - hz) * (W / H > 1 ? .3 + .52 * Math.sin(clamp(mp) * Math.PI) : .16 + .12 * Math.sin(clamp(mp) * Math.PI))); a.drawArrays(a.TRIANGLES, 0, 3);
    } else this.skyC.style.background = `linear-gradient(${[l.top, l.mid, l.low].map(q => `rgb(${q.map(v => Math.round(v * 255)).join()})`).join()})`;
    if (b && this.plate && this.glow && this.rain) {
      b.viewport(0, 0, this.townC.width, this.townC.height); b.clearColor(0, 0, 0, 0); b.clear(b.COLOR_BUFFER_BIT); const hs = .6 - .38 * c.storm, haze = l.low.map((v, i) => v * hs + l.mid[i] * (1 - hs));
      const box = (z: number) => { const s = 1.03, x = -s + this.mx * z * 2; return [x, base / H * 2 - 1 - .004, 2 * s, Th * s / H * 2]; }, own = this.own * (.86 + .14 * c.level), px = k;
      if (base > 0) { const g = [35, 88, 67].map((v, i) => v / 255 * l.amb[i] * (1 - c.hush * .62)); b.enable(b.SCISSOR_TEST); b.scissor(0, 0, this.townC.width, Math.ceil((base + 3) * k)); b.clearColor(g[0], g[1], g[2], 1); b.clear(b.COLOR_BUFFER_BIT); b.disable(b.SCISSOR_TEST); }
      [0, 1].forEach(i => {
        const P = this.plate!, G = this.glow!, bx = box(i ? -.012 : -.004); b.useProgram(P.p); b.blendFunc(b.ONE, b.ONE_MINUS_SRC_ALPHA); b.bindBuffer(b.ARRAY_BUFFER, this.quad!); b.enableVertexAttribArray(P.a('p')); b.vertexAttribPointer(P.a('p'), 2, b.FLOAT, false, 0, 0);
        b.activeTexture(b.TEXTURE0); b.bindTexture(b.TEXTURE_2D, this.tex[i * 2]); b.activeTexture(b.TEXTURE1); b.bindTexture(b.TEXTURE_2D, this.tex[i * 2 + 1]); b.uniform1i(P.u('A'), 0); b.uniform1i(P.u('D'), 1);
        b.uniform4fv(P.u('box'), bx); b.uniform3fv(P.u('amb'), l.amb); b.uniform3fv(P.u('haze'), haze); b.uniform1f(P.u('lit'), c.lit); b.uniform1f(P.u('night'), l.night); b.uniform1f(P.u('storm'), c.storm); b.uniform1f(P.u('own'), own); b.uniform1f(P.u('level'), c.level); b.uniform1f(P.u('hush'), c.hush); b.drawArrays(b.TRIANGLE_STRIP, 0, 4);
        const n = Math.max(l.night, c.storm * .55); if (n > .03) { b.useProgram(G.p); b.blendFunc(b.ONE, b.ONE_MINUS_SRC_ALPHA); b.bindBuffer(b.ARRAY_BUFFER, this.lampBuf[i]); b.enableVertexAttribArray(G.a('a')); b.vertexAttribPointer(G.a('a'), 4, b.FLOAT, false, 0, 0); b.uniform4fv(G.u('box'), bx); b.uniform1f(G.u('lit'), c.lit); b.uniform1f(G.u('own'), own); b.uniform1f(G.u('px'), px); b.uniform1f(G.u('night'), n * (1 - c.hush * .5)); b.uniform1f(G.u('level'), c.level); b.drawArrays(b.POINTS, 0, this.lampN[i]); }
      });
      if (c.storm > .15 && c.wind > .3) { const R = this.rain; b.useProgram(R.p); b.blendFunc(b.ONE, b.ONE_MINUS_SRC_ALPHA); b.bindBuffer(b.ARRAY_BUFFER, this.quad!); b.enableVertexAttribArray(R.a('p')); b.vertexAttribPointer(R.a('p'), 2, b.FLOAT, false, 0, 32); b.uniform1f(R.u('t'), this.t); b.uniform1f(R.u('storm'), clamp((c.storm - .15) * 1.2) * clamp((c.wind - .3) * 3)); b.uniform1f(R.u('wind'), c.wind); b.uniform1f(R.u('asp'), W / H); b.uniform1f(R.u('night'), l.night); b.drawArrays(b.TRIANGLES, 0, 3); }
    } else if (this.c2 && this.town && this.home) this.flat(this.c2, l);
  }
  /** No WebGL: the same pictures, tinted, with the lights painted on top. */
  private flat(x: CanvasRenderingContext2D, l: Light) {
    const { W, H, k, Th } = this, c = this.cur, top = H - c.lift - Th, rgb = (q: number[]) => `rgb(${q.map(v => Math.round(v * 255)).join()})`; x.setTransform(k, 0, 0, k, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.fillStyle = '#235843'; x.fillRect(0, H - c.lift - 2, W, c.lift + 2);
    for (const p of [this.town!, this.home!]) x.drawImage(p.art, 0, top, W, Th); x.globalCompositeOperation = 'source-atop'; x.fillStyle = rgb([0, 0, 0]); x.globalAlpha = 1 - Math.min(1, (l.amb[0] + l.amb[1] + l.amb[2]) / 3 * (1 - c.hush * .5)); x.fillRect(0, 0, W, H); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    for (const p of [this.town!, this.home!]) for (const q of p.lamps) { const mine = q.rank > HOME, on = mine ? this.own > .5 : c.lit > q.rank - 1; if (on) { x.fillStyle = mine ? '#FFB638' : '#FFD98A'; const s = q.size * .2; x.fillRect(q.x - s / 2, top + q.y - s / 2, s, s); } }
  }
  /** Where your window is on screen, for labels that point at it. */
  window(): [number, number] | null { if (!this.home) return null; const [x, y, w] = this.home.window; return [x + w / 2, this.H - this.cur.lift - this.Th + y]; }
}
