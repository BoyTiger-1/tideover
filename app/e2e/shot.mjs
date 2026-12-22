// node e2e/shot.mjs <out dir> <w>x<h> route[@scrollFraction] ...   (seeds the sample household unless the route starts with "new:")
import { chromium } from 'playwright';
import { readdirSync } from 'node:fs'; import { homedir } from 'node:os';
export const exe = () => { const d = homedir() + '/Library/Caches/ms-playwright/', v = readdirSync(d).filter(q => q.startsWith('chromium_headless_shell')).sort().at(-1), s = readdirSync(d + v).find(q => q.startsWith('chrome')); return `${d}${v}/${s}/chrome-headless-shell`; };
export const launch = () => chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
if (process.argv[1].endsWith('shot.mjs')) {
  const [out, size, ...routes] = process.argv.slice(2), [w, h] = size.split('x').map(Number), b = await launch(), p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log('ERR', m.text().slice(0, 200)));
  for (const r of routes) {
    const fresh = r.startsWith('new:'), full = r.includes('!'), [path, at] = r.replace('new:', '').replace('!', '').split('@');
    await p.goto('http://localhost:5108/'); await p.evaluate(() => localStorage.clear()); await p.reload();
    if (!fresh) { await p.goto('http://localhost:5108/#/kit'); await p.getByText('Fill in a sample household').click(); if (path.startsWith('out')) { await p.goto('http://localhost:5108/#/practice'); await p.locator('.stormlist button').first().click(); await p.getByText('Practice this one').click(); } }
    await p.goto('http://localhost:5108/#/' + path); await p.waitForTimeout(2600);
    if (process.env.CLICK) for (const c of process.env.CLICK.split('|')) { await p.locator(c).first().click(); await p.waitForTimeout(2200); }
    if (path === 'triage') { await p.getByText('Load the Beryl example').click(); await p.waitForTimeout(800); }
    if (at) { await p.evaluate(f => { const s = document.querySelector('.story'); scrollTo(0, s ? f * (s.offsetHeight - innerHeight) : f * document.body.scrollHeight); }, +at); await p.waitForTimeout(2600); }
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log('OVERFLOW', r, over);
    await p.screenshot({ path: `${out}/${w}_${(fresh ? 'new_' : '') + (path || 'home').replace(/\//g, '-')}${at ? '_' + at : ''}.png`, fullPage: full });
  }
  await b.close();
}
