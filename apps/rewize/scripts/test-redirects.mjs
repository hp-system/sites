// test-redirects.mjs — the old rewize.com addresses on the new server (plan readiness-20261218-plan-rewize-ssr §5
// phase 7, sites #644; Theo's redirects/REDIRECTS.md §7 launch-day check). Run after `corepack pnpm build`:
//   node --experimental-strip-types scripts/test-redirects.mjs
// Every row of his two CSVs and every address of the live sitemap of 2026-12-16 is asked once, redirects not followed:
//   - a row his map moves (301): one 301 to its new address, the query kept, and that address answers 200 (no chain);
//   - any other page: 200 at the same address;
//   - a listing: 200 when it is in the catalogue, else 404 (REDIRECTS §2: an unknown listing id is a real 404; §4, the
//     sold page and its later 301, needs the catalogue's sold listings: not built, see the PR);
// and any other 404 fails. The rows that are patterns, not addresses, are checked by their own rule or named as left.
// The server runs on the CRM-shaped fixture of Theo's snapshot (29/10) with the listings keeping their rewize.com
// numbers (the plan's default for B4 / Q-S3: the CRM keeps the old ids; test-results/fixture-old-ids.json, made
// here from fixtures/crm-docs.json), RW_CLEAN_URLS=1, RW_SSR=1 with only the search pages rendered (exists.ts answers
// the 404s of the others without a render). Port: RW_TEST_PORT_BASE (default 4465).
// An article of the live sitemap that Theo's blog data at THEO_COMMIT does not have yet answers 404: listed as a GAP
// (his data, not this server); --strict counts them as failures.
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(APP);
const PORT = Number(process.env.RW_TEST_PORT_BASE) || 4465;
if (!existsSync('dist/server/entry.mjs')) { console.error('dist/ missing: run `corepack pnpm build` first'); process.exit(2); }

let ok = 0, bad = 0;
const fails = [];
const check = (name, cond, detail = '') => {
  if (cond) { ok++; return true; }
  bad++;
  const line = `FAIL ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`;
  if (fails.length < 80) console.log(line);
  fails.push(line);
  return false;
};

const D = await import(pathToFileURL(resolve(APP, 'src/lib/redirects.ts')).href);
const rows = D.rows();
const live = readFileSync('redirects/live-sitemap-2026-12-16.txt', 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s.startsWith('https://'));
if (!existsSync('fixtures/crm-docs.json')) execFileSync(process.execPath, ['scripts/make-fixture.mjs'], { stdio: 'inherit' });
const fx = JSON.parse(readFileSync('fixtures/crm-docs.json', 'utf8')).map((d) => ({ ...d, reference: String(d.id).replace(/^fixture-/, '') }));
mkdirSync('test-results', { recursive: true });
writeFileSync('test-results/fixture-old-ids.json', JSON.stringify(fx));
const demoIds = new Set(fx.map((d) => d.reference));
const STRICT = process.argv.includes('--strict');
const articles = new Set();
for (const [lang, f] of [['el', 'theo/data/blog.json'], ['en', 'theo/data/en/blog.json']]) for (const a of JSON.parse(readFileSync(f, 'utf8')).articles) articles.add(`${lang}|${a.slug}`);
const gaps = [];
check('the map is there', rows.length > 2000 && live.length > 2000 && D.moves().size > 0, `${rows.length} rows, ${live.length} live, ${D.moves().size} moves`);

const e = { ...process.env, HOST: '127.0.0.1', SITE_ENV: 'preview', PORT: String(PORT) };
for (const k of Object.keys(e)) if (/^(RW_|PUBLIC_DB_|SITE_KEY$|EALIDA_API$|FIXTURE_DOCS$)/.test(k)) delete e[k];
e.FIXTURE_DOCS = 'test-results/fixture-old-ids.json';
const srv = spawn(process.execPath, ['dist/server/entry.mjs'], {
  cwd: APP, env: { ...e, RW_CLEAN_URLS: '1', RW_SSR: '1', RW_SSR_PAGES: 'seo', RW_SSR_PREWARM: '0' }, stdio: ['ignore', 'ignore', 'pipe'],
});
const log = [];
srv.stderr.on('data', (d) => { log.push(String(d)); if (log.length > 100) log.shift(); });
const stop = () => { try { process.kill(srv.pid); } catch {} };
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });
const base = `http://127.0.0.1:${PORT}`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base + '/healthz')).ok) break; } catch {}
  if (i > 100) { console.error(`server did not start: ${log.join('').slice(-500)}`); process.exit(2); }
  await new Promise((r) => setTimeout(r, 150));
}
const get = async (path, h = {}) => {
  const r = await fetch(base + path, { redirect: 'manual', headers: { 'cf-ipcountry': 'US', ...h } });
  await r.arrayBuffer();
  return { status: r.status, location: r.headers.get('location') };
};
const pathOf = (u) => { const x = new URL(u); return x.pathname + x.search; };
const dec = (p) => { try { return decodeURIComponent(p); } catch { return p; } };
const sameAddr = (a, b) => dec(a) === dec(b);
const listingOf = (u) => /^\/(?:akinito|en\/property)\/(\d+)$/.exec(new URL(u).pathname)?.[1] ?? null;

/** What an old address must answer: ['301', target] | ['200'] | ['404', why]. */
function expected(old, target, moves) {
  if (moves) return ['301', pathOf(target)];
  const id = listingOf(old);
  if (id) return demoIds.has(id) ? ['200'] : ['404', 'listing not in the catalogue'];
  const art = /^\/(en\/)?blog\/[^/]+\/([^/]+)$/.exec(dec(new URL(old).pathname));
  if (art && !articles.has(`${art[1] ? 'en' : 'el'}|${art[2]}`)) return ['gap', 'article not in his blog data yet'];
  return ['200'];
}

const asked = new Map();   // address → expectation (one request per address)
const patterns = new Set(D.patternRows().map((r) => r.old));
for (const r of rows) {
  if (patterns.has(r.old)) continue;
  const moves = D.moved(dec(new URL(r.old).pathname).toLowerCase()) !== null;
  // his CSV says 301 where our map moves it: the same rows (redirects.ts reads them), checked here once more
  const says301 = r.file.startsWith('old-sitemap') ? r.status.trim() === '301' : /^301\b/.test(r.note.trim());
  check(`${r.old}: the map moves exactly his 301 rows`, moves === says301, `csv ${says301 ? '301' : r.status}, map ${moves}`);
  asked.set(pathOf(r.old), expected(r.old, moves ? new URL(D.moved(dec(new URL(r.old).pathname).toLowerCase()), 'https://rewize.com').href : r.target, moves));
}
for (const u of live) {
  const m = D.moved(dec(new URL(u).pathname).toLowerCase());
  if (!asked.has(pathOf(u))) asked.set(pathOf(u), expected(u, m ? new URL(m, 'https://rewize.com').href : u, !!m));
}

// REDIRECTS §7.2 spot checks and the query rule
const SPOT = [
  ['/el/akinita', ['301', '/akinita']], ['/property/2610', ['301', '/akinito/2610']], ['/AKINITA', ['301', '/akinita']],
  ['/akinita/glyfada', ['301', '/akinita/polisi/glyfada']], ['/akinita/glyfada?utm_source=x', ['301', '/akinita/polisi/glyfada?utm_source=x']],
  ['/akinita/glyfada/', ['301', '/akinita/polisi/glyfada']], ['/el/akinita/thermi', ['301', '/areas/thermi']],
  ['/akinita?page=2&limit=15&order=1', ['301', '/akinita?page=2']], ['/index.html', ['404', 'REDIRECTS §2']], ['/index.php', ['404', 'REDIRECTS §2']],
  ['/no/such/address', ['404', 'unknown path']],
];
for (const [p, x] of SPOT) asked.set(p, x);

const finals = new Map();
const statuses = {};
const list = [...asked];
let at = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (at < list.length) {
    const [p, [want, arg]] = list[at++];
    const r = await get(p);
    statuses[r.status] = (statuses[r.status] || 0) + 1;
    if (want === '301') {
      if (check(`${p}: 301 to ${arg}`, r.status === 301 && sameAddr(r.location || '', arg), `${r.status} ${r.location}`)) finals.set(r.location, p);
    } else if (want === 'gap') {
      if (r.status === 404 && !STRICT) gaps.push(p); else check(`${p}: 200 at the same address`, r.status === 200, `${r.status} ${r.location || ''}`);
    } else if (want === '404') check(`${p}: 404 (${arg})`, r.status === 404, `${r.status} ${r.location || ''}`);
    else check(`${p}: 200 at the same address`, r.status === 200, `${r.status} ${r.location || ''}`);
  }
}));
for (const [to, from] of finals) {
  const r = await get(to);
  // a listing's new address follows the listing rule (/property/2610 of REDIRECTS §7: not in the 29/10 snapshot)
  const want = expected(new URL(to, 'https://rewize.com').href, to, false)[0];
  check(`${from} → ${to}: the new address answers ${want} (one hop, no redirect)`, r.status === Number(want === 'gap' ? 200 : want), `${r.status} ${r.location || ''}`);
}

// the rows that are patterns: the list's old ?ids= view is a filtered list (200, noindex by his rw-seo.js), the
// ?page&limit&order form is the spot check above; an agent's subdomain is not this server's (Theo §7.2, undecided)
const ids = await get('/akinita?ids=1,2,3');
check('/akinita?ids=…: 200 (a filtered view)', ids.status === 200, ids.status);
const left = D.patternRows().filter((r) => !/[?&](ids|page)=/.test(r.old)).map((r) => r.old);

stop();
console.log(`\n${asked.size} addresses asked: ${JSON.stringify(statuses)}; ${finals.size} new addresses followed`);
if (gaps.length) console.log(`GAP: ${gaps.length} articles of rewize.com that Theo's blog data (THEO_COMMIT) does not have, 404 here:\n  ${gaps.map(dec).join('\n  ')}`);
if (left.length) console.log(`left (not this server's, undecided): ${left.join(', ')}`);
console.log(`${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
