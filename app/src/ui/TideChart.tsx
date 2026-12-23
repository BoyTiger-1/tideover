import { useEffect, useMemo, useRef, useState } from 'react';
import { dateKey, day, clock, pct, dur, localHour } from './format';

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null); const [w, set] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(e => set(e[0].contentRect.width)); o.observe(ref.current); return () => o.disconnect();
  }, []);
  return [ref, w];
}

interface Props {
  /** share still dark h hours from now */
  share: (h: number) => number;
  band?: { low: (h: number) => number; high: (h: number) => number };
  /** what really happened, for past storms */
  actual?: (h: number) => number;
  now: number; tz?: string; maxH: number;
  runway?: number; leaveIn?: number;
  scrub: number | null; onScrub: (h: number | null) => void;
  height?: number; name: string;
}

/** Outage as a tide going out, battery as a lamp burning along the floor of the same clock. */
export function TideChart({ share, band, actual, now, tz, maxH, runway, leaveIn, scrub, onScrub, height = 300, name }: Props) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const L = 46, R = 14, T = 30, B = 58, H = height;
  const x = (h: number) => L + (h / maxH) * (w - L - R), y = (s: number) => T + (1 - s) * (H - T - B);
  const pts = useMemo(() => Array.from({ length: 121 }, (_, i) => (i / 120) * maxH), [maxH]);
  if (!w) return <div ref={ref} style={{ height: H }} />;
  const line = (f: (h: number) => number) => pts.map((h, i) => `${i ? 'L' : 'M'}${x(h).toFixed(1)} ${y(f(h)).toFixed(1)}`).join('');
  const area = line(share) + `L${x(maxH)} ${y(0)}L${x(0)} ${y(0)}Z`;
  const bandPath = band && line(band.high) + [...pts].reverse().map(h => `L${x(h).toFixed(1)} ${y(band.low(h)).toFixed(1)}`).join('') + 'Z';
  const stepH = [1, 2, 3, 6, 12, 24, 48].find(s => (maxH / s) * 62 < w - L) ?? 48;
  const ticks: number[] = [];
  { const first = now - (localHour(now, tz) % 1) * 3600e3; // whole hours in the outage's own time zone
    for (let k = 0; k <= maxH + 1; k++) { const t = Math.floor((first + k * 3600e3) / 6e4 + .02) * 6e4, h = (t - now) / 3600e3; if (h < 0 || h > maxH) continue;
      const hod = +new Date(t).toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }); if (stepH <= 24 ? hod % stepH === 0 : hod === 0 && Math.round(h / 24) % 2 === 0) ticks.push(h); } }
  const h = scrub === null ? null : Math.min(maxH, Math.max(0, scrub));
  const move = (cx: number) => { const r = ref.current!.getBoundingClientRect(); onScrub(Math.min(maxH, Math.max(0, ((cx - r.left - L) / (w - L - R)) * maxH))); };
  const flip = h !== null && x(h) > w - 190;
  const lampEnd = runway === undefined ? 0 : Math.min(runway, maxH);
  return <div className="tide" ref={ref}>
    <svg width={w} height={H} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={Math.round(maxH)} aria-valuenow={Math.round(h ?? 0)}
      aria-valuetext={`${dur(h ?? 0)} from now: ${pct(share(h ?? 0))} chance still out`}
      onPointerMove={e => move(e.clientX)} onPointerDown={e => move(e.clientX)} onPointerLeave={() => onScrub(null)}
      onKeyDown={e => { const d = maxH / 48; if (e.key === 'ArrowRight') onScrub((h ?? 0) + d); else if (e.key === 'ArrowLeft') onScrub((h ?? 0) - d); else if (e.key === 'Escape') onScrub(null); else return; e.preventDefault(); }}>
      {[0, .25, .5, .75, 1].map(s => <g key={s}><line x1={L} x2={w - R} y1={y(s)} y2={y(s)} className="grid" />{s % .5 === 0 && <text x={L - 8} y={y(s) + 4} textAnchor="end" className="ax">{s * 100}%</text>}</g>)}
      {bandPath && <path d={bandPath} className="band" />}
      <path d={area} className="tidefill" />
      <path d={line(share)} className="tideline" />
      {actual && <path d={line(actual)} className="actual" />}
      {runway !== undefined && <g>
        <rect x={x(0)} y={y(0) + 6} width={x(maxH) - x(0)} height={8} rx={4} className="lamptrack" />
        <rect x={x(0)} y={y(0) + 6} width={Math.max(8, x(lampEnd) - x(0))} height={8} rx={4} className="lampbar" />
        {runway <= maxH && <line x1={x(runway)} x2={x(runway)} y1={T} y2={y(0) + 14} className="lampend" />}
        {leaveIn !== undefined && leaveIn > 0 && leaveIn <= maxH && <g><line x1={x(leaveIn)} x2={x(leaveIn)} y1={T - 6} y2={y(0) + 14} className="leave" />
          <text x={x(leaveIn) + (x(leaveIn) > w * .6 ? -6 : 6)} y={T - 12} textAnchor={x(leaveIn) > w * .6 ? 'end' : 'start'} className="mark">Leave by {clock(now + leaveIn * 3600e3, tz)}</text></g>}
      </g>}
      {ticks.map(k => { const t = now + k * 3600e3, mid = clock(t, tz).startsWith('12:') && clock(t, tz).endsWith('AM'); return <g key={k}>
        <text x={x(k)} y={H - 24} textAnchor="middle" className={mid ? 'ax strong' : 'ax'}>{mid ? day(t, tz).slice(0, 3) : clock(t, tz).replace(':00', '').replace(' ', '').toLowerCase()}</text></g>; })}
      {h !== null && <g pointerEvents="none"><line x1={x(h)} x2={x(h)} y1={T} y2={y(0) + 14} className="cross" /><circle cx={x(h)} cy={y(share(h))} r={5} className="dot" /></g>}
    </svg>
    {h !== null && <div className="tip" style={flip ? { right: w - x(h) + 12, top: T } : { left: x(h) + 12, top: T }}>
      <b>{pct(share(h))}</b> still out<br /><span>{clock(now + h * 3600e3, tz)}{dateKey(now + h * 3600e3, tz) !== dateKey(now, tz) ? ', ' + day(now + h * 3600e3, tz) : ''} · in {dur(h)}</span>
      {band && <><br /><span>{pct(band.low(h))} to {pct(band.high(h))} across storms</span></>}
      {actual && <><br /><span>what happened: {pct(actual(h))}</span></>}
    </div>}
  </div>;
}

export function TideKey({ band, actual, lamp }: { band?: boolean; actual?: boolean; lamp?: boolean }) {
  return <ul className="key">
    <li><i className="k-tide" />Chance the power is still out</li>
    {band && <li><i className="k-band" />Kindest to worst tenth of storms</li>}
    {actual && <li><i className="k-actual" />What actually happened</li>}
    {lamp && <li><i className="k-lamp" />Your equipment keeps running</li>}
  </ul>;
}

/** Row-sized version for lists of past storms. */
export function MiniTide({ v, R, maxH, label }: { v: number[]; R: number; maxH: number; label: string }) {
  const W = 300, H = 46, x = (h: number) => (h / maxH) * W, n = Math.min(v.length - 1, maxH);
  let d = `M0 ${H - 8}`; for (let i = 0; i <= n; i++) d += `L${x(i).toFixed(1)} ${(4 + (1 - v[i]) * (H - 12)).toFixed(1)}`; d += `L${x(n)} ${H - 8}Z`;
  return <svg viewBox={`0 0 ${W} ${H}`} className="mini" preserveAspectRatio="none" role="img" aria-label={label}>
    <path d={d} className="tidefill solid" /><rect x="0" y={H - 6} width={W} height="6" className="lamptrack" /><rect x="0" y={H - 6} width={x(Math.min(R, maxH))} height="6" className="lampbar" />
    {R < maxH && <line x1={x(R)} x2={x(R)} y1="0" y2={H} className="lampend" vectorEffect="non-scaling-stroke" />}
  </svg>;
}
