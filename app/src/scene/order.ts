/** The order in which the hundred homes get their lights back. Fixed, so the same number always lights the same windows. */
export const ORDER = (() => { const a = Array.from({ length: 100 }, (_, i) => i); let s = 41; for (let i = 99; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1);[a[i], a[j]] = [a[j], a[i]]; } return a; })();
