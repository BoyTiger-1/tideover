import { useEffect, useRef } from 'react';

export interface GulfData { t0: string; per: number; fips: number[]; out: number[][]; x: number[]; y: number[]; c: number[] }
export interface Cam { x: number; y: number; dist: number; pitch: number; yaw: number }
export interface Scene { hour: number; cam: Cam; home: 'grid' | 'battery' | 'dark' }

const VS = `attribute vec4 a;uniform float o[64];uniform vec3 eye;uniform mat3 rot;uniform vec2 f;uniform float px;uniform vec2 off;uniform mediump float halo;varying float b;varying float d;
void main(){vec3 p=rot*(vec3(a.xy,0.)-eye);float z=max(-p.z,.01);gl_Position=vec4(p.xy*f/z+off,0.,1.);if(-p.z<.4)gl_Position=vec4(9.,9.,9.,1.);
float dark=0.;for(int i=0;i<64;i++){if(abs(float(i)-a.z)<.5)dark=o[i];}
b=smoothstep(dark-.012,dark+.012,a.w);d=z;float s=clamp(px*(.55+.5*fract(a.w*37.))/z,1.7,24.);gl_PointSize=halo>0.?s*7.*b:s*mix(.8,1.,b);}`;
const FS = `precision mediump float;uniform float halo;varying float b;varying float d;void main(){vec2 q=gl_PointCoord-.5;float r=dot(q,q)*4.;if(r>1.)discard;
float g=halo>0.?pow(1.-r,3.)*halo:pow(1.-r,1.3);float fog=clamp(1.3-d/300.,.16,1.);vec3 c=mix(vec3(.31,.26,.24),vec3(1.,.93,.84),b);gl_FragColor=vec4(c*g*fog*mix(.42,1.,b),1.);}`;

/** Eye position and view rotation for a camera circling a point on the ground. Units are kilometres. */
export function view(c: Cam) {
  const sp = Math.sin(c.pitch), cp = Math.cos(c.pitch), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
  const eye = [c.x - sy * cp * c.dist, c.y - cy * cp * c.dist, sp * c.dist];
  const r = [cy, -sy, 0], u = [sy * sp, cy * sp, cp], b = [-sy * cp, -cy * cp, sp]; // right, up, back
  return { eye, rot: [r, u, b] };
}
export function project(c: Cam, x: number, y: number, w: number, h: number, off: [number, number]): [number, number, number] {
  const { eye, rot } = view(c), p = [x - eye[0], y - eye[1], -eye[2]], q = rot.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), z = Math.max(-q[2], .01), f = focal(w, h);
  return [((q[0] * f[0]) / z + off[0] + 1) / 2 * w, (1 - ((q[1] * f[1]) / z + off[1])) / 2 * h, z];
}
const focal = (w: number, h: number): [number, number] => w > h ? [1.75, 1.75 * w / h] : [2.1 * h / w * .62, 2.1 * .62];

/** Southeast Texas from the air, July 2024. Every point is 120 customers; it is lit when they have power. */
export function Gulf({ data, scene, off, onFrame }: { data: GulfData; scene: React.RefObject<Scene>; off: [number, number]; onFrame: (home: [number, number, number], w: number, h: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), offR = useRef(off), cb = useRef(onFrame); offR.current = off; cb.current = onFrame;
  useEffect(() => {
    const cv = ref.current!, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, n = data.x.length;
    const rank = (i: number) => ((i * 0.6180339887) % 1), gl = cv.getContext('webgl', { antialias: false, alpha: false }), ctx = gl ? null : cv.getContext('2d');
    let raf = 0, on = true, last = '', cur: Cam = { ...scene.current.cam }, mx = 0, my = 0, tx = 0, ty = 0, W = 0, H = 0;
    const frac = new Float32Array(64);
    const setFrac = (h: number) => data.out.forEach((s, i) => { const k = Math.floor(h), a = (s[k] ?? 0) / 1000, b = (s[k + 1] ?? 0) / 1000; frac[i] = s.length ? a + (b - a) * (h - k) - .013 : -.05; });
    let U: Record<string, WebGLUniformLocation | null> = {};
    if (gl) {
      const sh = (t: number, s: string) => { const q = gl.createShader(t)!; gl.shaderSource(q, s); gl.compileShader(q); return q; }, p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
      const buf = new Float32Array(n * 4); for (let i = 0; i < n; i++) buf.set([data.x[i], data.y[i], data.c[i], rank(i)], i * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
      const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0);
      for (const u of ['o', 'eye', 'rot', 'f', 'px', 'off', 'halo']) U[u] = gl.getUniformLocation(p, u);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(.047, .039, .035, 1);
    }
    const size = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; last = ''; };
    const ro = new ResizeObserver(size); ro.observe(cv); size();
    const draw = () => {
      raf = on ? requestAnimationFrame(draw) : 0;
      const s = scene.current, e = calm ? 1 : .09; for (const k of ['x', 'y', 'dist', 'pitch', 'yaw'] as const) cur[k] += (s.cam[k] - cur[k]) * e;
      mx += (tx - mx) * .06; my += (ty - my) * .06;
      const c = { ...cur, yaw: cur.yaw + mx * .07, pitch: cur.pitch + my * .03 }, key = [c.x, c.y, c.dist, c.pitch, c.yaw].map(q => q.toFixed(3)).join() + s.hour.toFixed(2) + s.home + offR.current;
      if (key === last || !W) return; last = key; setFrac(s.hour);
      const o = offR.current, f = focal(W, H), { eye, rot } = view(c);
      if (gl) {
        gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1fv(U.o, frac); gl.uniform3fv(U.eye, eye); gl.uniformMatrix3fv(U.rot, false, [0, 1, 2].flatMap(j => rot.map(r => r[j])));
        gl.uniform2fv(U.f, f); gl.uniform2fv(U.off, o); gl.uniform1f(U.px, 210 * (cv.width / W) * Math.min(1.25, Math.max(.75, H / 800)) * Math.min(1, Math.max(.45, W / 1100))); gl.uniform1f(U.halo, 0); gl.drawArrays(gl.POINTS, 0, n); gl.uniform1f(U.halo, W < 620 ? .035 : .075); gl.drawArrays(gl.POINTS, 0, Math.floor(n * .5));
      } else if (ctx) {
        const d = cv.width / W; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = '#0C0A09'; ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < n; i += 2) { const [x, y, z] = project(c, data.x[i], data.y[i], W, H, o); if (z < .4) continue; ctx.fillStyle = rank(i) > frac[data.c[i]] ? '#E8D9C8' : '#2A2320'; const q = Math.min(5, Math.max(1.2, 150 / z)); ctx.fillRect(x, y, q, q); }
      }
      cb.current(project(c, 0, 0, W, H, o), W, H);
    };
    const move = (e: PointerEvent) => { if (!calm && e.pointerType === 'mouse') { tx = e.clientX / innerWidth - .5; ty = e.clientY / innerHeight - .5; } };
    const io = new IntersectionObserver(q => { on = q[0].isIntersecting; if (on && !raf) raf = requestAnimationFrame(draw); }); io.observe(cv); addEventListener('pointermove', move);
    return () => { on = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('pointermove', move); gl?.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, [data, scene]);
  return <canvas ref={ref} className="gulf" aria-hidden />;
}
