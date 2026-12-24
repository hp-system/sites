// test-sitemaps.mjs — the sitemaps and robots.txt with RW_CLEAN_URLS=1 (plan readiness-20261218-plan-rewize-ssr §5
// phase 6, sites #643). Run after `corepack pnpm build`:
//   node --experimental-strip-types scripts/test-sitemaps.mjs [--sample N]
// A production-like server (SITE_ENV=production, host rewize.com, RW_SSR=1 with the pre-warm, the fixture) is left to
// finish its pre-warm (the pages whose indexability the sitemaps read), then:
//   S-1  /sitemap.xml is a valid sitemap index of the five sitemaps; each is valid XML (urlset, xhtml namespace)
//   S-2  every <loc> answers 200 with no redirect, is indexable (no noindex), and its canonical is itself; a language
//        pair (xhtml:link) is listed both ways and its x-default is the Greek address; lastmod is a date
//   S-3  what is left out is left out for a reason: every search page and blog category of his that is not listed
//        is noindex or 404 on the server
//   S-4  robots.txt (his) names /sitemap.xml and /sitemap-categories.xml, and both answer; without RW_CLEAN_URLS
//        the sitemaps answer 404, as today
// --sample N: check N addresses per sitemap (default: all). Canonicals are read from the server render; for the pages
// not rendered on the server (guide, legal, order) in a browser.
// Ports: RW_TEST_PORT_BASE (default 4466) and the next one.
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(APP);
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 && argv[i + 1] ? argv[i + 1] : d; };
const SAMPLE = Number(opt('sample', 0)) || Infinity;
const BASE = Number(process.env.RW_TEST_PORT_BASE) || 4466;
const FIXTURE = process.env.FIXTURE_DOCS || 'fixtures/crm-docs.json';
if (!existsSync('dist/server/entry.mjs')) { console.error('dist/ missing: run `corepack pnpm build` first'); process.exit(2); }

let ok = 0, bad = 0;
const check = (t, name, cond, detail = '') => {
  if (cond) { ok++; return true; }
  bad++;
  if (bad <= 60) console.log(`FAIL ${t} ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`);
  return false;
};

const procs = [];
const IMAGE_NODE_OPTIONS = (/^ENV NODE_OPTIONS="([^"]*)"/m.exec(readFileSync('Dockerfile', 'utf8')) || [])[1] || '';
async function server(port, env) {
  const e = { ...process.env, HOST: '127.0.0.1', FIXTURE_DOCS: FIXTURE, NODE_OPTIONS: IMAGE_NODE_OPTIONS, PORT: String(port) };
  for (const k of Object.keys(e)) if (/^(RW_|PUBLIC_DB_|SITE_KEY$|EALIDA_API$)/.test(k)) delete e[k];
  const p = spawn(process.execPath, ['dist/server/entry.mjs'], { cwd: APP, env: { ...e, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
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

const ORIGIN = 'https://rewize.com';
try {
  const S = await server(BASE, { SITE_ENV: 'production', RW_SSR: '1', RW_CLEAN_URLS: '1' });
  const OFF = await server(BASE + 1, { SITE_ENV: 'production', RW_SSR: '1' });
  const get = async (base, path) => {
    const r = await fetch(base + path, { redirect: 'manual', headers: { 'x-forwarded-host': 'rewize.com', 'cf-ipcountry': 'US' } });
    return { status: r.status, location: r.headers.get('location'), type: r.headers.get('content-type') || '', body: await r.text() };
  };

  // the pre-warm: hubs for both sets, then the sitemap pages
  const t0 = Date.now();
  for (;;) {
    const hz = (await (await fetch(S.base + '/healthz')).json()).ssr;
    if (hz.prewarm.runs >= 1 && hz.prewarm.done === hz.prewarm.runs) { console.log(`pre-warm done: ${hz.backgroundRenders} renders, ${Math.round((Date.now() - t0) / 1000)} s`); break; }
    if (Date.now() - t0 > 30 * 60_000) { check('S-0', 'the pre-warm ends within 30 minutes', false, JSON.stringify(hz.pending)); break; }
    await new Promise((r) => setTimeout(r, 2000));
  }

  // S-4 robots.txt and the flag
  const robots = await get(S.base, '/robots.txt');
  const maps = [...robots.body.matchAll(/^Sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  check('S-4', "robots.txt names /sitemap.xml and /sitemap-categories.xml", maps.includes(`${ORIGIN}/sitemap.xml`) && maps.includes(`${ORIGIN}/sitemap-categories.xml`), maps.join(' '));
  for (const m of maps) { const r = await get(S.base, new URL(m).pathname); check('S-4', `${m} answers 200 XML`, r.status === 200 && /xml/.test(r.type), r.status); }
  for (const p of ['/sitemap.xml', '/sitemap-pages.xml', '/sitemap-categories.xml']) check('S-4', `${p} without RW_CLEAN_URLS: 404`, (await get(OFF.base, p)).status === 404);
  check('S-4', '/sitemap-nothing.xml: 404', (await get(S.base, '/sitemap-nothing.xml')).status === 404);

  // S-1 the index and the sitemaps
  const xml = (s) => { try { return new JSDOM(s, { contentType: 'application/xml' }).window.document; } catch (e) { return null; } };
  const idx = xml((await get(S.base, '/sitemap.xml')).body);
  const names = idx ? [...idx.getElementsByTagName('loc')].map((l) => l.textContent) : [];
  check('S-1', 'the index is valid XML with the five sitemaps', idx?.documentElement.localName === 'sitemapindex' && names.length === 5, names.join(' '));
  const all = new Map();   // loc → { map, alt }
  const byMap = {};
  for (const n of names) {
    const r = await get(S.base, new URL(n).pathname);
    const d = xml(r.body);
    if (!check('S-1', `${n}: valid XML urlset`, r.status === 200 && d?.documentElement.localName === 'urlset' && d.documentElement.getAttribute('xmlns:xhtml') === 'http://www.w3.org/1999/xhtml')) continue;
    const urls = [...d.getElementsByTagName('url')];
    byMap[n] = urls.length;
    for (const u of urls) {
      const loc = u.getElementsByTagName('loc')[0]?.textContent;
      const lastmod = u.getElementsByTagName('lastmod')[0]?.textContent ?? null;
      const alt = Object.fromEntries([...u.getElementsByTagName('xhtml:link')].map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')]));
      check('S-1', `${loc}: once in all the sitemaps`, !all.has(loc));
      if (lastmod !== null) check('S-1', `${loc}: lastmod is a date`, /^\d{4}-\d{2}-\d{2}$/.test(lastmod), lastmod);
      all.set(loc, { map: n, alt });
    }
  }
  const cats = await get(S.base, '/sitemap-categories.xml'), search = await get(S.base, '/sitemap-search.xml');
  check('S-1', 'sitemap-categories.xml = sitemap-search.xml', cats.body === search.body);
  console.log(`sitemaps: ${JSON.stringify(byMap)}; ${all.size} addresses`);

  // S-2 every address
  for (const [loc, { alt }] of all) {
    if (Object.keys(alt).length) {
      check('S-2', `${loc}: its language pair el/en/x-default`, alt.el && alt.en && alt['x-default'] === alt.el && (alt.el === loc || alt.en === loc), JSON.stringify(alt));
      for (const other of [alt.el, alt.en]) if (other && other !== loc) check('S-2', `${loc}: its pair ${other} is listed too, with the same pair`, JSON.stringify(all.get(other)?.alt) === JSON.stringify(alt));
    }
  }
  const per = {};
  const pick = [...all].filter(([, v]) => ((per[v.map] = (per[v.map] || 0) + 1) <= SAMPLE));
  const browserPages = [];
  let at = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (at < pick.length) {
      const [loc] = pick[at++];
      const path = new URL(loc).pathname + new URL(loc).search;
      const r = await get(S.base, path);
      if (!check('S-2', `${loc}: 200, no redirect`, r.status === 200, `${r.status} ${r.location || ''}`)) continue;
      const robotsTags = [...r.body.matchAll(/<meta[^>]+name="robots"[^>]*>/g)].map((m) => /content="([^"]*)"/.exec(m[0])?.[1] || '');
      check('S-2', `${loc}: indexable`, !robotsTags.some((x) => /noindex/i.test(x)), robotsTags.join(' | '));
      if (!r.body.includes('data-rw-ssr')) { browserPages.push(loc); continue; }
      const canon = [...r.body.matchAll(/<link[^>]+rel="canonical"[^>]*>/g)].map((m) => /href="([^"]*)"/.exec(m[0])?.[1]);
      check('S-2', `${loc}: its canonical is itself`, canon.length === 1 && decodeURI(canon[0]) === decodeURI(loc), canon.join(' '));
    }
  }));
  if (browserPages.length) {
    const { launch, visibleText } = await import('./lib/visible-text.mjs');
    const browser = await launch();
    try {
      for (const loc of browserPages) {
        const r = await visibleText(browser, S.base, new URL(loc).pathname + new URL(loc).search, { headers: { 'x-forwarded-host': 'rewize.com', 'cf-ipcountry': 'US' } });
        check('S-2', `${loc}: its canonical is itself (browser)`, r.head.canonical.length === 1 && decodeURI(r.head.canonical[0]) === decodeURI(loc), r.head.canonical.join(' '));
        check('S-2', `${loc}: indexable (browser)`, !r.head.robots.some((x) => /noindex/i.test(x)), r.head.robots.join(' | '));
      }
    } finally { await browser.close(); }
  }
  console.log(`S-2: ${pick.length} addresses checked (${browserPages.length} in a browser)`);

  // S-3 what is left out: every search page and blog category of his, both languages
  const R = await import(new URL('../src/lib/routes.ts', import.meta.url).href);
  const L = R.links();
  const seo = readFileSync('theo/seo.js', 'utf8');
  const keys = (n) => { const m = new RegExp(`\\nconst ${n} = \\{\\n([\\s\\S]*?)\\n\\};`).exec(seo); return m ? [...m[1].matchAll(/^ {2}(?:'([^']+)'|([\w-]+)):/gm)].map((x) => x[1] || x[2]) : []; };
  const places = [...new Set([...keys('OWN'), ...JSON.parse(readFileSync('theo/data/areas.json', 'utf8')).map((a) => a.slug)])];
  const cand = [];
  for (const k of keys('KINDS')) for (const p of places) for (const lang of ['el', 'en']) cand.push(L.clean('seo', new URLSearchParams({ k, p }), lang));
  for (const c of Object.keys(JSON.parse(readFileSync('theo/data/blog.json', 'utf8')).cats)) for (const lang of ['el', 'en']) cand.push(L.clean('blog', new URLSearchParams({ cat: c }), lang));
  let leftOut = 0;
  for (const path of cand) {
    if (all.has(ORIGIN + path)) continue;
    leftOut++;
    const r = await get(S.base, path);
    const noindex = /<meta[^>]+name="robots"[^>]+content="noindex/.test(r.body);
    check('S-3', `${path}: left out because it is noindex or 404`, r.status === 404 || (r.status === 200 && noindex), `${r.status} noindex=${noindex}`);
  }
  console.log(`S-3: ${cand.length} search pages and categories, ${cand.length - leftOut} listed, ${leftOut} left out`);
} finally { stopAll(); }
console.log(`\n${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
