// test-clean-urls.mjs — rewize.com's clean addresses (RW_CLEAN_URLS=1; plan readiness-20261218-plan-rewize-ssr §5
// phase 5, sites #642). Run after `corepack pnpm build`:
//   node --experimental-strip-types scripts/test-clean-urls.mjs [--quick] [--no-browser] [--map-only]
// What it proves:
//   C-1  the mapping: every page of the oracle matrix has a clean address, and that address routes back to the same
//        page and parameters; no page of Theo's is unmapped; the address forms answer one 301 to the final address
//   C-2  the server: each clean address answers as its file-name form does (status), with <base>, RWRouteInit,
//        /_rw/routes.js before the bridge and the bridge before his rw-route.js; /_rw/routes.js is served
//   C-3  the links: every internal link of every server-rendered page is a clean address that answers 200 or 404
//        (never a redirect, never a file name); the hash links of a page keep its path
//   C-4  the same page: in a browser, the clean address shows the same visible text and head as its file-name form,
//        on desktop and phone; after his scripts ran every link is clean; the list's pager writes /akinita?page=2
// Ports: RW_TEST_PORT_BASE (default 4462) and the next two.
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildMatrix } from './ssr-matrix.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(APP);
const argv = process.argv.slice(2);
const QUICK = argv.includes('--quick');
const BROWSER = !argv.includes('--no-browser');
const BASE = Number(process.env.RW_TEST_PORT_BASE) || 4462;
const FIXTURE = process.env.FIXTURE_DOCS || 'fixtures/crm-docs.json';

let ok = 0, bad = 0;
const fails = [];
const check = (t, name, cond, detail = '') => {
  if (cond) { ok++; return true; }
  bad++;
  const line = `FAIL ${t} ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`;
  if (fails.length < 60) console.log(line);
  fails.push(line);
  return false;
};

// ── C-1 the mapping (no server) ──
process.env.THEO_DIR = resolve(APP, 'theo');
const R = await import(pathToFileURL(resolve(APP, 'src/lib/routes.ts')).href);
const L = R.links();
const matrix = buildMatrix({ quick: QUICK });
const design = (e) => { const u = new URL('https://rewize.com' + e.url); return { page: u.pathname.slice(1).replace(/\.html$/, '') || 'mix', q: u.searchParams, lang: e.lang }; };
check('C-1', 'no page of Theo is unmapped', R.unmapped().length === 0, R.unmapped().join(', '));
const cleanOf = new Map();
for (const e of matrix) {
  const d = design(e);
  const q = new URLSearchParams(d.q); q.delete('lang');
  const c = L.clean(d.page, q, d.lang);
  if (e.key.startsWith('notfound|') && d.page === 'article') {
    // an unknown article has no category, so no clean address of its own: its file-name form is not redirected, and
    // the same slug under a real category answers 404 (C-2)
    check('C-1', `${e.key}: no clean address`, c === null);
    const cat = R.tables().cats[d.lang][0];
    cleanOf.set(e.key, `${d.lang === 'en' ? '/en' : ''}/blog/${cat}/${q.get('a')}`);
    continue;
  }
  if (!check('C-1', `${e.key}: has a clean address`, !!c)) continue;
  cleanOf.set(e.key, c);
  const u = new URL(c, 'https://rewize.com');
  const r = L.route(u.pathname, u.search);
  const want = new URLSearchParams(q); want.set('lang', d.lang);
  const sorted = (p) => [...new URLSearchParams(p)].sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)).map((x) => x.join('=')).join('&');
  check('C-1', `${e.key}: ${c} routes back`, r && r.page === d.page && r.lang === d.lang && sorted(r.params) === sorted(want),
    r ? `${r.page} ${r.lang} ${r.params}` : 'no route');
  check('C-1', `${e.key}: the file-name form 301s to ${c}`, (() => {
    const n = R.normalise(new URL('https://rewize.com' + e.url), { production: true });
    return n && n.status === 301 && n.location === c;
  })(), JSON.stringify(R.normalise(new URL('https://rewize.com' + e.url), { production: true })));
  check('C-1', `${c}: is final (no 301)`, R.normalise(new URL('https://rewize.com' + c), { production: true }) === null);
}
const FORMS = [
  ['https://www.rewize.com/akinita', 'https://rewize.com/akinita'],
  ['https://rewize.com/akinita/', '/akinita'], ['https://rewize.com/AKINITA', '/akinita'], ['https://rewize.com/en/', '/en'],
  ['https://rewize.com/el', '/'], ['https://rewize.com/el/akinita', '/akinita'], ['https://rewize.com/property/2610', '/akinito/2610'],
  ['https://rewize.com/blog', '/blog/ola-ta-arthra'], ['https://rewize.com/en/blog', '/en/blog/all-news'],
  ['https://rewize.com/akinita?lang=en', '/en/properties'], ['https://rewize.com/en/properties?lang=el&page=3', '/akinita?page=3'],
  ['https://rewize.com/akinita?page=2&limit=15&order=1', '/akinita?page=2'], ['https://rewize.com/mix.html', '/'],
  ['https://rewize.com/login.html', '/panel/login'],
];
for (const [from, to] of FORMS) {
  const n = R.normalise(new URL(from), { production: true });
  check('C-1', `${from} → 301 ${to}`, n?.status === 301 && n.location === to, JSON.stringify(n));
}
for (const p of ['/index.html', '/index.php']) check('C-1', `${p} → 404`, R.normalise(new URL('https://rewize.com' + p), { production: true })?.status === 404);
for (const p of ['/', '/en', '/app.css', '/data/listings.json', '/_rw/bridge.js', '/healthz']) check('C-1', `${p} untouched`, R.normalise(new URL('https://rewize.com' + p), { production: true }) === null);
console.log(`C-1: ${matrix.length} pages mapped and routed back`);

// ── servers ──
const MAP_ONLY = argv.includes('--map-only');
if (MAP_ONLY) { console.log(`\n${ok} ok, ${bad} failed`); process.exit(bad ? 1 : 0); }
if (!existsSync('dist/server/entry.mjs')) { console.error('dist/ missing: run `corepack pnpm build` first'); process.exit(2); }
const procs = [];
const IMAGE_NODE_OPTIONS = (/^ENV NODE_OPTIONS="([^"]*)"/m.exec(readFileSync('Dockerfile', 'utf8')) || [])[1] || '';
async function server(port, env) {
  const e = { ...process.env, HOST: '127.0.0.1', SITE_ENV: 'preview', FIXTURE_DOCS: FIXTURE, NODE_OPTIONS: IMAGE_NODE_OPTIONS, PORT: String(port) };
  for (const k of Object.keys(e)) if (/^(RW_|PUBLIC_DB_|SITE_KEY$|EALIDA_API$)/.test(k)) delete e[k];
  const p = spawn(process.execPath, ['dist/server/entry.mjs'], { cwd: APP, env: { ...e, RW_SSR_PREWARM: '0', ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  const log = [];
  p.stderr.on('data', (d) => { log.push(String(d)); if (log.length > 200) log.shift(); });
  procs.push(p);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/healthz')).ok) break; } catch {}
    if (i > 100) throw new Error(`server on ${port} did not start: ${log.join('').slice(-500)}`);
    await new Promise((r) => setTimeout(r, 150));
  }
  return { base, log };
}
const stopAll = () => { for (const p of procs) { try { process.kill(p.pid); } catch {} } };
process.on('exit', stopAll);
process.on('SIGINT', () => { stopAll(); process.exit(130); });
const get = (base, p, h = {}) => fetch(base + p, { redirect: 'manual', headers: { 'cf-ipcountry': 'US', ...h } });

try {
  const FILE = await server(BASE, { RW_SSR: '1' });
  const CLEAN = await server(BASE + 1, { RW_SSR: '1', RW_CLEAN_URLS: '1' });
  const CLIENT = await server(BASE + 2, { RW_CLEAN_URLS: '1' });

  // ── C-2 the server ──
  const rs = await get(CLEAN.base, '/_rw/routes.js');
  const js = await rs.text();
  check('C-2', '/_rw/routes.js served', rs.status === 200 && /javascript/.test(rs.headers.get('content-type') || '') && js.includes('RWLinks') && js.includes('RWLinks.tables='));
  check('C-2', '/_rw/routes.js without the flag: 404', (await get(FILE.base, '/_rw/routes.js')).status === 404);
  check('C-2', 'an unknown path: 404', (await get(CLEAN.base, '/no/such/address')).status === 404);
  check('C-2', '/index.html: 404', (await get(CLEAN.base, '/index.html')).status === 404);
  const r301 = await get(CLEAN.base, '/list.html?page=2&lang=en');
  check('C-2', '/list.html?page=2&lang=en: 301 /en/properties?page=2', r301.status === 301 && r301.headers.get('location') === '/en/properties?page=2', `${r301.status} ${r301.headers.get('location')}`);
  check('C-2', 'without the flag the file-name form is served', (await get(FILE.base, '/list.html?page=2')).status === 200);

  const internal = new Map();   // href → the page it was found on
  for (const e of matrix) {
    const c = cleanOf.get(e.key);
    if (!c) continue;
    const [a, b, cl] = await Promise.all([get(FILE.base, e.url), get(CLEAN.base, c), get(CLIENT.base, c)]);
    const html = await b.text(), chtml = await cl.text();
    await a.arrayBuffer();
    check('C-2', `${e.key} ${c}: status as the file-name form (${a.status}; 200 without RW_SSR)`, b.status === a.status && cl.status === 200, `${b.status} / ${cl.status}`);
    for (const [name, h] of [['ssr', html], ['client', chtml]]) {
      const iBase = h.indexOf('<base href="/">'), iInit = h.indexOf('window.RWRouteInit='), iRoutes = h.search(/<script src="\/_rw\/routes\.js\?v=[0-9a-f]+"><\/script>/);
      const iBridge = h.indexOf('<script src="/_rw/bridge.js">'), iRoute = h.search(/<script[^>]+src="rw-route\.js/);
      check('C-2', `${e.key} ${name}: base, RWRouteInit, routes.js, bridge, rw-route.js in that order`, iBase > 0 && iBase < iInit && iInit < iRoutes && iRoutes < iBridge && iBridge < iRoute,
        [iBase, iInit, iRoutes, iBridge, iRoute].join(','));
      const init = /window\.RWRouteInit=(\{[^<]*\})<\/script>/.exec(h);
      check('C-2', `${e.key} ${name}: RWRouteInit names ${design(e).page}/${e.lang}`, init && JSON.parse(init[1]).page === design(e).page && JSON.parse(init[1]).lang === e.lang);
    }
    if (!html.includes('data-rw-ssr')) continue;   // today's page (a not-found state served as his): its links are drawn in the browser (C-4)
    for (const m of html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) {
      const raw = m[1].replace(/&amp;/g, '&');
      if (/^(mailto:|tel:|javascript:|https?:\/\/(?!rewize\.com))/i.test(raw) || raw === '#' || raw === '') continue;
      // the server render ran the bridge: every link of his is already its clean address, absolute links of his stay
      check('C-3', `${e.key}: no file-name link (${raw})`, !/(^|\/)[\w-]+\.html(\?|#|$)/.test(raw));
      if (raw.startsWith('#')) { check('C-3', `${e.key}: hash link keeps the path (${raw})`, false); continue; }
      const u = new URL(raw, 'https://rewize.com' + c);
      if (u.origin !== 'https://rewize.com') continue;
      if (/\.(css|js|json|png|jpe?g|webp|svg|pdf|xml|txt)$/i.test(u.pathname) || u.pathname.startsWith('/data/') || u.pathname.startsWith('/assets/')) continue;
      if (u.pathname === new URL(c, 'https://rewize.com').pathname && u.hash) continue;   // a hash link of this page
      const k = u.pathname + u.search;
      if (!internal.has(k)) internal.set(k, e.key);
    }
  }
  console.log(`C-2: ${matrix.length} clean addresses served; C-3: ${internal.size} distinct internal links`);

  // ── C-3 every internal link answers 200 or 404, without a redirect ──
  const links = [...internal];
  let at = 0;
  const statuses = {};
  let shown404 = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (at < links.length) {
      const [k, from] = links[at++];
      const r = await get(CLEAN.base, k);
      await r.arrayBuffer();
      statuses[r.status] = (statuses[r.status] || 0) + 1;
      if (r.status === 404 && (process.env.RW_TEST_VERBOSE || shown404++ < 40)) console.log(`  404 ${k} (from ${from})`);
      check('C-3', `${k} (linked from ${from}): 200 or 404, no redirect`, r.status === 200 || r.status === 404, `${r.status} ${r.headers.get('location') || ''}`);
    }
  }));
  console.log(`C-3: ${links.length} links: ${JSON.stringify(statuses)}`);

  // ── C-4 in a browser ──
  if (BROWSER) {
    const { launch, visibleText } = await import('./lib/visible-text.mjs');
    const browser = await launch();
    try {
      const sample = buildMatrix({ quick: true });
      for (const vp of ['desktop', 'phone']) {
        for (const e of sample) {
          const c = cleanOf.get(e.key);
          if (!c) continue;
          // a harness failure (a reset socket, no buffer space on Windows) is not the page's: run it again
          const seen = async (base, p) => { let r; for (let i = 0; i < 3; i++) { r = await visibleText(browser, base, p, { viewport: vp, headers: { 'cf-ipcountry': 'US' } }); if (!r.errors.some((x) => /^(goto|harness):/.test(x))) break; } return r; };
          const [a, b] = await Promise.all([seen(FILE.base, e.url), seen(CLEAN.base, c)]);
          check('C-4', `${vp} ${e.key}: same visible text at ${c}`, a.text === b.text, firstDiff(a.text, b.text));
          for (const f of ['lang', 'title', 'description', 'robots', 'canonical', 'hreflang', 'jsonld']) {
            check('C-4', `${vp} ${e.key}: same head ${f}`, JSON.stringify(a.head[f]) === JSON.stringify(b.head[f]), `${JSON.stringify(a.head[f]).slice(0, 140)} ≠ ${JSON.stringify(b.head[f]).slice(0, 140)}`);
          }
          check('C-4', `${vp} ${e.key}: the same number of links`, a.links.length === b.links.length, `${a.links.length} ≠ ${b.links.length}`);
          // his hrefs stay in the page (his scripts read them); each must have the clean address it takes when used
          const d = design(e), cu = new URL(c, 'https://rewize.com');
          const ctx = { origin: 'https://rewize.com', page: d.page, params: L.route(cu.pathname, cu.search)?.params ?? new URLSearchParams(), lang: e.lang, path: cu.pathname, search: cu.search };
          const unmappedLinks = b.links.filter((h) => /(^|\/)[\w-]+\.html(\?|#|$)/.test(h) && !/^https?:\/\/(?!rewize\.com)/.test(h) && !L.href(h, ctx));
          check('C-4', `${vp} ${e.key}: every link of his has a clean address`, unmappedLinks.length === 0, unmappedLinks.slice(0, 5).join(' '));
          // the same links as at the file-name address, once both are taken to the address they lead to
          const fu = new URL('https://rewize.com' + e.url);
          const fctx = { origin: 'https://rewize.com', page: d.page, params: fu.searchParams, lang: e.lang, path: fu.pathname, search: fu.search };
          // a '#section' link stays on its page in both; on a not-found page the language switch has no clean address
          const to = (h, x) => (h.startsWith('#') ? h : L.href(h, x) ?? (e.type === 'notfound' ? 'unmapped' : h));
          const A = a.links.map((h) => to(h, fctx)), B = b.links.map((h) => to(h, ctx));
          const at = A.findIndex((h, i) => h !== B[i]);
          check('C-4', `${vp} ${e.key}: the same links as at the file-name address (where they lead)`, at < 0, at < 0 ? '' : `${a.links[at]} → ${A[at]} ≠ ${b.links[at]} → ${B[at]}`);
          check('C-4', `${vp} ${e.key}: no new page error`, b.errors.length <= a.errors.length, b.errors.filter((x) => !a.errors.includes(x)).slice(0, 3).join(' | '));
        }
      }
      // the pager and the language switch through RWRoute.setParams / RWI18n.href
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { 'cf-ipcountry': 'US' } });
      const page = await ctx.newPage();
      await page.goto(CLEAN.base + '/akinita', { waitUntil: 'networkidle' });
      check('C-4', 'no data-rw-href left after load (his hrefs back)', (await page.locator('a[data-rw-href]').count()) === 0);
      const next = page.locator('a[href*="page=2"]').first();
      await next.dispatchEvent('mousedown');
      check('C-4', 'the list pager, when used, links /akinita?page=2', (await next.getAttribute('href').catch(() => null)) === '/akinita?page=2', await next.getAttribute('href').catch(() => 'none'));
      const lang = page.locator('#rw-lang-menu a').first();
      await lang.dispatchEvent('mousedown');
      // list.js writes its default filters into the address (mode, cat) as it does at list.html: the query is his
      const lh = (await lang.getAttribute('href').catch(() => '')) || '';
      check('C-4', 'the language switch, when used, links /en/properties (his query kept)', new URL(lh, CLEAN.base).pathname === '/en/properties', lh);
      await next.click();
      await page.waitForLoadState('networkidle');
      check('C-4', 'following the pager lands on /akinita, page 2 (no redirect)', new URL(page.url()).pathname === '/akinita' && new URL(page.url()).searchParams.get('page') === '2', page.url());
      await page.goto(CLEAN.base + '/en/properties?page=2', { waitUntil: 'networkidle' });
      check('C-4', '/en/properties?page=2: English, address kept', (await page.getAttribute('html', 'lang')) === 'en' && new URL(page.url()).pathname === '/en/properties');
      await ctx.close();
    } finally { await browser.close(); }
  }
} finally {
  stopAll();
}

function firstDiff(x, y) {
  const X = String(x).split('\n'), Y = String(y).split('\n');
  for (let i = 0; i < Math.max(X.length, Y.length); i++) if (X[i] !== Y[i]) return `line ${i + 1}: ${JSON.stringify(X[i] ?? '').slice(0, 120)} ≠ ${JSON.stringify(Y[i] ?? '').slice(0, 120)}`;
  return '';
}
console.log(`\n${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
