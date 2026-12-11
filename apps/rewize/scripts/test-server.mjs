// test-server.mjs — starts the built server (dist/) and checks what stage 1 promises. Run after `pnpm build`.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PORT = 4391;
const base = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), SITE_ENV: 'preview' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name); } };
const get = (p, h = {}) => fetch(base + p, { headers: h, redirect: 'manual' });

try {
  for (let i = 0; ; i++) {
    try { await get('/healthz'); break; } catch { if (i > 50) throw new Error('server did not start'); await new Promise((r) => setTimeout(r, 200)); }
  }
  const pages = readFileSync('theo.sha256', 'utf8').split('\n').map((l) => l.slice(66)).filter((f) => /^[^/]+\.html$/.test(f));
  for (const p of pages) {
    const r = await get('/' + p);
    const t = await r.text();
    check(`${p}: 200, noindex meta, bridge before Theo's scripts`, r.status === 200 &&
      t.includes('<meta name="robots" content="noindex, nofollow">') &&
      t.indexOf('/_rw/bridge.js') > -1 && t.indexOf('/_rw/bridge.js') < t.search(/<script src="(?!\/_rw)/));
  }
  const home = await get('/');
  check('/ = mix.html', home.status === 200 && (await home.text()).includes('mix.js'));
  check('X-Robots-Tag on pages', (await get('/list.html')).headers.get('x-robots-tag') === 'noindex, nofollow');
  check('robots.txt closed on preview', (await (await get('/robots.txt')).text()).includes('Disallow: /'));
  check("robots.txt closed even with SITE_ENV=preview on rewize.com", (await (await get('/robots.txt', { 'x-forwarded-host': 'www.rewize.com' })).text()).includes('Disallow: /'));
  check('asset: app.js', (await get('/app.js')).status === 200);
  check('asset: data/listings.json', (await get('/data/listings.json')).status === 200);
  check('asset: font', (await get('/assets/fonts/' + readFileSync('theo.sha256', 'utf8').match(/assets\/fonts\/([^\n]+\.woff2)/)[1])).status === 200);
  check('bridge.js served', (await (await get('/_rw/bridge.js')).text()).includes('RWBridge'));
  check('unknown path 404', (await get('/nope')).status === 404);
  check('no directory escape', (await get('/..%2Fpackage.json')).status === 404);
  const hz = await (await get('/healthz')).json();
  check('healthz names Theo commit', hz.ok && hz.theo === readFileSync('THEO_COMMIT', 'utf8').trim());
} catch (e) {
  bad++; console.log('FAIL', e.message);
} finally {
  srv.kill();
}
console.log(`== ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
