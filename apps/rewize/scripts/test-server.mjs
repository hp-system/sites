// test-server.mjs — starts the built server (dist/) and checks what stage 1 promises. Run after `pnpm build`.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

// RW_TEST_PORT_BASE=<n>: run on ports n, n+1, … instead of the defaults (a machine where the defaults are taken)
const PORT = Number(process.env.RW_TEST_PORT_BASE) || 4391;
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
  // Data routes with no public DB: Theo's own demo files.
  const demoList = await (await get('/data/listings.json')).json();
  check('demo: data/listings.json = Theo file', demoList.count === JSON.parse(readFileSync('theo/data/listings.json', 'utf8')).count);
  check('demo: data/property/7903.json', (await get('/data/property/7903.json')).status === 200);
  check('demo: data/est.json', Object.keys(await (await get('/data/est.json')).json()).length > 100);
  check('demo: unknown property 404', (await get('/data/property/99999999.json')).status === 404);
  check('demo: bad property id 404', (await get('/data/property/..%2F..%2Fpackage.json')).status === 404);
  // Saved-search match (sites #525): Theo's own filter on the server, the same counts as his rules
  const L = JSON.parse(readFileSync('theo/data/listings.json', 'utf8')).listings;
  const one = L.find((x) => x.muni && x.mode === 'sale');
  const mq = (q, extra = '') => get(`/api/match?q=${encodeURIComponent(q)}${extra}`).then((r) => r.json());
  let m = await mq('mode=rent&cat=');
  check('match: rent, all categories = every rent listing', m.ok && m.count === L.filter((x) => x.mode === 'rent').length);
  m = await mq(`mode=sale&cat=&p=muni|${one.muni}|${one.pref}`);
  check('match: a municipality place key', m.count === L.filter((x) => x.mode === 'sale' && x.muni === one.muni && x.pref === one.pref).length && m.count > 0);
  m = await mq('mode=sale&cat=res&max=300000&bed=3');
  check('match: price and bedrooms as Theo filters (asking-price listings left out)', m.count === L.filter((x) => x.mode === 'sale' && ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'].includes(x.type) && !x.ask && x.price <= 300000 && x.bed >= 3).length);
  check('match: newest first, at most 50, links to the property page', m.items.length <= 50 && m.items.every((x, i, a) => !i || a[i - 1].added >= x.added) && /\/property\.html\?id=\d+$/.test(m.items[0].link));
  const since = m.items[3]?.added;
  const ms = await mq('mode=sale&cat=res&max=300000&bed=3', `&since=${since}`);
  check('match: since keeps only listings added that day or later', ms.items.every((x) => x.added >= since) && ms.count < m.count);
  const big = await mq('mode=sale&cat=', '&limit=2000');
  check('match: limit=2000 gives every match', big.items.length === big.count && big.count === L.filter((x) => x.mode === 'sale').length);
  check('match: bad since → 400', (await get('/api/match?since=2026-1')).status === 400);
} catch (e) {
  bad++; console.log('FAIL', e.message);
} finally {
  srv.kill();
}
// Second run: CRM-shaped data (scripts/make-fixture.mjs), as the public DB will serve it.
if (!existsSync('fixtures/crm-docs.json')) execFileSync(process.execPath, ['scripts/make-fixture.mjs'], { stdio: 'inherit' });
const srv2 = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT + 1), SITE_ENV: 'preview', FIXTURE_DOCS: 'fixtures/crm-docs.json' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const get2 = (p) => fetch(`http://127.0.0.1:${PORT + 1}` + p);
try {
  for (let i = 0; ; i++) { try { await get2('/healthz'); break; } catch { if (i > 50) throw new Error('server 2 did not start'); await new Promise((r) => setTimeout(r, 200)); } }
  const L = await (await get2('/data/listings.json')).json();
  check('crm: listings in Theo shape', L.count === 1096 && L.listings[0].id >= 20001 && typeof L.listings[0].mode === 'string' && L.features);
  check('crm: photos as full URLs', L.listings.filter((l) => l.img).every((l) => l.img.startsWith('https://media.rewize.com/')));
  const E = await (await get2('/data/est.json')).json();
  check('crm: map estimates for listings with a point', Object.keys(E).length > 900);
  const P = await (await get2('/data/property/20001.json')).json();
  check('crm: property page in rewize.com shape', P.data.property_data.id === 20001 && Array.isArray(P.data.property_images) && Array.isArray(P.data.similar_properties));
  check('crm: similar listings found', P.data.similar_properties.length > 0);
  check('crm: unknown property 404', (await get2('/data/property/19999.json')).status === 404);
} catch (e) { bad++; console.log('FAIL', e.message); } finally { srv2.kill(); }

console.log(`== ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
