/** One hundred homes that went dark together, as one row of windows. Yours is underneath. */
const ORDER = (() => { const a = Array.from({ length: 100 }, (_, i) => i); let s = 41; for (let i = 99; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1);[a[i], a[j]] = [a[j], a[i]]; } const r = new Array<number>(100); a.forEach((w, i) => { r[w] = i; }); return r; })();
export function Hundred({ dark, label, tone }: { dark: number; label: string; /** of those, the share still dark later */ tone?: number }) {
  const n = Math.round(dark * 100), late = tone === undefined ? n : Math.round(tone * 100);
  return <div className="hundred" role="img" aria-label={label}>{ORDER.map((r, i) => <i key={i} className={r < late ? '' : r < n ? 'half' : 'lit'} style={{ transitionDelay: (r % 12) * 14 + 'ms' }} />)}</div>;
}
