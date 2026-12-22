import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes sw.js after a build: the shell, model and national files are cached up front; each state's history and neighbours are cached when first opened. */
const offline = () => ({
  name: 'offline', apply: 'build' as const, closeBundle() {
    const files: string[] = [], walk = (d: string, p = '') => readdirSync(join('dist', d)).forEach(f => { const r = p + f; if (statSync(join('dist', r)).isDirectory()) walk(r, r + '/'); else if (!/^data\/(history|near)\//.test(r) && r !== 'sw.js' && !r.endsWith('.map')) files.push(r); });
    walk('');
    const h = createHash('sha1'); files.forEach(f => h.update(f).update(readFileSync(join('dist', f)))); for (const d of ['history', 'near']) if (existsSync('dist/data/' + d)) readdirSync('dist/data/' + d).forEach(f => h.update(readFileSync(`dist/data/${d}/${f}`)));
    writeFileSync('dist/sw.js', readFileSync('src/sw.template.js', 'utf8').replace('__V__', h.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['./', ...files])));
  },
});
export default defineConfig({ base: './', plugins: [react(), offline()], build: { target: 'es2022' }, server: { port: 5108 }, test: { environment: 'node', include: ['tests/**/*.test.ts'] } });
