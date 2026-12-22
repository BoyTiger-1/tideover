import { useMemo } from 'react';
import { useWidth } from './TideChart';

/** 100 windows. Each one is one home out of a hundred that lost power when you did. */
interface B { x: number; c: number; r: number; roof: 'gable' | 'flat' | 'step' | 'tank' }
const WIDE = { w: 1180, h: 330, home: 602, b: [
  { x: 20, c: 2, r: 1, roof: 'gable' }, { x: 102, c: 4, r: 5, roof: 'flat' }, { x: 226, c: 3, r: 3, roof: 'step' }, { x: 330, c: 5, r: 6, roof: 'tank' }, { x: 480, c: 2, r: 2, roof: 'gable' },
  { x: 716, c: 4, r: 4, roof: 'step' }, { x: 842, c: 2, r: 1, roof: 'gable' }, { x: 924, c: 5, r: 3, roof: 'flat' }, { x: 1074, c: 2, r: 1, roof: 'gable' }] as B[] };
const TALL = { w: 480, h: 400, home: 214, b: [
  { x: 6, c: 4, r: 9, roof: 'tank' }, { x: 124, c: 2, r: 2, roof: 'gable' }, { x: 292, c: 5, r: 10, roof: 'flat' }, { x: 432, c: 2, r: 5, roof: 'step' }] as B[] };
const CW = 24, RH = 32, PAD = 8;

const ORDER = (() => { // fixed shuffle, so a window never flickers as the share changes
  const a = Array.from({ length: 100 }, (_, i) => i); let s = 41;
  for (let i = 99; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  const rank = new Array<number>(100); a.forEach((w, i) => { rank[w] = i; }); return rank;
})();

/** Sky by local hour: [hour, top, horizon]. Kept dim so that a lit window is always the brightest thing. */
const SKY: [number, string, string][] = [[0, '#120D0C', '#2A1D19'], [4.8, '#1B1413', '#4A2E26'], [6.4, '#5A4A48', '#C98058'], [8.5, '#6F8790', '#B9BFB6'], [13, '#7A97A3', '#BCCBCB'], [17.5, '#75868C', '#CDB79A'], [19.6, '#4B3533', '#D47A45'], [21, '#1F1615', '#5A3427'], [24, '#120D0C', '#2A1D19']];
const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
export function sky(hour: number): [string, string, number] {
  const h = ((hour % 24) + 24) % 24, i = SKY.findIndex(s => s[0] > h), a = SKY[i - 1], b = SKY[i], t = (h - a[0]) / (b[0] - a[0]);
  return [mix(a[1], b[1], t), mix(a[2], b[2], t), Math.max(0, Math.sin(((h - 5.8) / 14) * Math.PI))];
}

export function Street({ dark, home, label, hour, bare }: { dark: number; home: 'grid' | 'battery' | 'dark'; label: string; hour: number; bare?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>(), L = width && width < 620 ? TALL : WIDE, G = L.h - 24, n = Math.round(dark * 100), [top, low, light] = sky(hour), H = L.home;
  const shells = useMemo(() => L.b.map((b, i) => {
    const w = b.c * CW + PAD * 2 - 8, h = b.r * RH + 12, y = G - h;
    return <g key={i}>{b.roof === 'gable' && <path d={`M${b.x - 6} ${y}L${b.x + w / 2} ${y - 26}L${b.x + w + 6} ${y}z`} />}{b.roof === 'step' && <rect x={b.x + 10} y={y - 9} width={w - 20} height={10} />}
      {b.roof === 'tank' && <path d={`M${b.x + 18} ${y - 30}h24v18h-24zM${b.x + 21} ${y - 12}h2v13h-2zM${b.x + 37} ${y - 12}h2v13h-2z`} />}<rect x={b.x} y={y} width={w} height={h} /></g>;
  }), [L, G]);
  const wins = useMemo(() => L.b.flatMap(b => Array.from({ length: b.c * b.r }, (_, k) => ({ x: b.x + PAD + (k % b.c) * CW, y: G - b.r * RH - 4 + Math.floor(k / b.c) * RH }))), [L, G]);
  const shell = mix('#0A0706', '#39434A', light * .75), off = mix('#2B211D', '#56636A', light * .8);
  return <div ref={ref} className={bare ? 'street bare' : 'street'} style={bare ? undefined : { background: `linear-gradient(${top},${low})` }}>
    <svg viewBox={`0 0 ${L.w} ${L.h}`} role="img" aria-label={label}>
      <path className="wire" d={L === WIDE ? 'M0 122Q300 168 590 118T1180 126M0 134Q300 180 590 130T1180 138' : 'M0 178Q110 206 202 176T480 180M0 188Q110 216 202 186T480 190'} />
      <path className="pole" d={`M${H - 14} ${G - 196}V${G}M${H - 30} ${G - 184}h32`} />
      <g fill={shell} className="shell">{shells}</g>
      {wins.map((w, i) => { const lit = ORDER[i] >= n; return <rect key={i} x={w.x} y={w.y} width={15} height={20} fill={lit ? '#FFCB52' : off} className="win" style={{ transitionDelay: `${(ORDER[i] % 10) * 16}ms` }} />; })}
      <g className={'you ' + home}>
        <ellipse className="glow" cx={H + 40} cy={G - 30} rx="92" ry="64" />
        <path d={`M${H - 8} ${G - 58}L${H + 40} ${G - 98}L${H + 88} ${G - 58}z`} fill={shell} /><rect x={H} y={G - 58} width="80" height="58" fill={shell} />
        <rect className="pane" x={H + 26} y={G - 46} width="28" height="30" /><path stroke={shell} strokeWidth="2" d={`M${H + 40} ${G - 46}v30M${H + 26} ${G - 31}h28`} />
      </g>
      <rect x="0" y={G} width={L.w} height="24" fill={mix('#070504', '#2A3136', light * .8)} /><text x={H + 40} y={G + 17} textAnchor="middle" className="youlabel">your home</text>
    </svg></div>;
}
