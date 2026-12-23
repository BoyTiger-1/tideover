// node e2e/shot.mjs <out dir> <w>x<h> state:route[@pixels scrolled | @0.5 of the page][!full page] ...   states are in seed.mjs
import { chromium } from 'playwright';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'; import { homedir, tmpdir } from 'node:os'; import { resolve } from 'node:path';
import { STATES } from './seed.mjs';
export const exe = () => { const d = homedir() + '/Library/Caches/ms-playwright/', v = readdirSync(d).filter(q => q.startsWith('chromium_headless_shell')).sort().at(-1), s = readdirSync(d + v).find(q => q.startsWith('chrome')); return `${d}${v}/${s}/chrome-headless-shell`; };
/** The software renderer takes every core unless told otherwise; it reads this file from the working folder. */
export const launch = () => { const d = mkdtempSync(tmpdir() + '/tide-'); writeFileSync(d + '/SwiftShader.ini', '[Processor]\nThreadCount=2\n'); process.chdir(d); return chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); };
export const put = (p, st) => p.evaluate(s => { localStorage.clear(); if (s) localStorage.setItem('tideover.v1', JSON.stringify(s)); }, STATES[st]);
/** Things a person would trip over: sideways scroll, tiny type, buttons without a name. */
export const audit = p => p.evaluate(() => { const bad = [], D = document.documentElement; if (D.scrollWidth > innerWidth) bad.push('sideways scroll ' + (D.scrollWidth - innerWidth)); const seen = new Set();
  for (const e of document.querySelectorAll('main *, nav *')) { const t = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!t || !e.checkVisibility() || e.closest('svg,.wallet,.qr,.efcard footer')) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (f < 14 && !e.closest('nav')) seen.add(`${f}px "${e.textContent.trim().slice(0, 30)}"`); const b = e.closest('button,.btn,h1,h2'); if (b && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflow !== 'visible') seen.add('clipped ' + b.textContent.slice(0, 30)); }
  for (const b of document.querySelectorAll('button,a[href],input:not([type=hidden])')) if (b.checkVisibility() && !(b.textContent.trim() || b.getAttribute('aria-label') || b.title || b.closest('label') || b.labels?.length)) seen.add('unnamed ' + b.outerHTML.slice(0, 80)); return [...bad, ...[...seen].slice(0, 5)]; });
if (process.argv[1].endsWith('shot.mjs')) {
  const [dir, size, ...routes] = process.argv.slice(2), out = resolve(dir), [w, h] = size.split('x').map(Number), b = await launch(), p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 700 }), at0 = process.env.BASE ?? 'http://localhost:5108/';
  p.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 300))); p.on('console', m => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300)));
  await p.goto(at0 + '#/settings');
  for (const r of routes) {
    const full = r.includes('!'), [name, at] = r.replace('!', '').split('@'), [st, path = ''] = name.split(':');
    await p.goto('about:blank'); await p.goto(at0 + 'robots.txt').catch(() => {}); await p.goto(at0 + '#/settings'); await put(p, st); await p.goto('about:blank'); await p.goto(at0 + '#/' + path); await p.waitForTimeout(+(process.env.WAIT ?? 2200));
    for (const c of (process.env.CLICK ?? '').split('|').filter(Boolean)) { await p.locator(c).first().click(); await p.waitForTimeout(900); }
    if (at) { await p.evaluate(f => scrollTo(0, f > 1 ? f : f * (document.body.scrollHeight - innerHeight)), +at); await p.waitForTimeout(1500); }
    const bad = await audit(p); if (bad.length) console.log(r, bad.join(' | '));
    await p.screenshot({ path: `${out}/${w}_${st}_${(path || 'home').replace(/\//g, '-')}${at ? '_' + at : ''}.png`, fullPage: full });
  }
  await b.close();
}
