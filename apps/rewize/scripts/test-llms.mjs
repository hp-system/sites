// test-llms.mjs — /llms.txt (REDIRECTS.md §6, src/lib/llms.ts). Run after `corepack pnpm build`:
//   node --experimental-strip-types scripts/test-llms.mjs
// Three servers on the fixture (fixtures/crm-docs.json, made by make-fixture.mjs when missing), production host:
//   L-1  flags off (none, and RW_SSR=1 alone): /llms.txt is Theo's file byte for byte, text/plain utf-8
//   L-2  RW_SSR=1 RW_CLEAN_URLS=1 (no pre-warm: the file's own probes render its few search pages):
//        text/plain utf-8; every line is his, in his order, the figures line aside; a line left out is a search page
//        that is noindex or 404 on the server
//   L-3  the figures line = the fixture counted here (listings with a public number, for sale / for rent, prefectures,
//        the three largest with their English names, the newest listing's day)
//   L-4  every prefecture of the data has an English name in prefectures-en.ts (a new one fails here, by name), with
//        its source; the server falls back to his file when one of the three named has none
//   L-5  every rewize.com address in the file answers 200 with no redirect and is in the sitemaps
// Ports: RW_TEST_PORT_BASE (default 4500) and the next two.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(APP);
const BASE = Number(process.env.RW_TEST_PORT_BASE) || 4500;
const FIXTURE = process.env.FIXTURE_DOCS || 'fixtures/crm-docs.json';
if (!existsSync('dist/server/entry.mjs')) { console.error('dist/ missing: run `corepack pnpm build` first'); process.exit(2); }
if (!existsSync(FIXTURE)) execFileSync(process.execPath, ['scripts/make-fixture.mjs'], { stdio: 'inherit' });

let ok = 0, bad = 0;
const check = (t, name, cond, detail = '') => {
  if (cond) { ok++; return true; }
  bad++;
  console.log(`FAIL ${t} ${name}${detail ? ` — ${String(detail).slice(0, 400)}` : ''}`);
  return false;
};

const procs = [];
const IMAGE_NODE_OPTIONS = (/^ENV NODE_OPTIONS="([^"]*)"/m.exec(readFileSync('Dockerfile', 'utf8')) || [])[1] || '';
async function server(port, env) {
  const e = { ...process.env, HOST: '127.0.0.1', FIXTURE_DOCS: FIXTURE, NODE_OPTIONS: IMAGE_NODE_OPTIONS, PORT: String(port), SITE_ENV: 'production' };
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
const get = async (base, path) => {
  const r = await fetch(base + path, { redirect: 'manual', headers: { 'x-forwarded-host': 'rewize.com', 'cf-ipcountry': 'US' } });
  return { status: r.status, location: r.headers.get('location'), type: r.headers.get('content-type') || '', body: Buffer.from(await r.arrayBuffer()) };
};

const HIS = readFileSync('theo/llms.txt');
const { PREFECTURE_EN } = await import(new URL('../src/lib/prefectures-en.ts', import.meta.url).href);
const FIG = /^- Catalogue on .*$/m;
const SEARCH = /^https:\/\/rewize\.com\/akinita\/[\w-]+\/[\w-]+$/;
const linksOf = (line) => [...line.matchAll(/https:\/\/rewize\.com[^\s)<>]*(<?)/g)].filter((m) => !m[1]).map((m) => m[0]);

try {
  // L-4 the names, on the data itself (independent of the servers)
  const docs = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const prefs = new Map();
  for (const d of docs) {
    if (!String(d.reference ?? '').replace(/^\D+/, '')) continue;
    const p = String(d.attributes?.prefecture ?? '').trim();
    if (p) prefs.set(p, (prefs.get(p) || 0) + 1);
  }
  const unknown = [...prefs.keys()].filter((p) => !PREFECTURE_EN[p]);
  check('L-4', `every prefecture of the data has an English name (${prefs.size})`, !unknown.length, `no name in src/lib/prefectures-en.ts for: ${unknown.join(', ')}`);
  for (const [p, v] of Object.entries(PREFECTURE_EN)) check('L-4', `${p}: a name and its source`, v.en && /^[A-Z][A-Za-z -]+$/.test(v.en) && ['slug', 'official'].includes(v.source), JSON.stringify(v));
  // a slug-sourced name is the English form of a slug on his site (seo.js OWN, rw-seo.js EN_PLACE)
  const seo = readFileSync('theo/seo.js', 'utf8'), rwseo = readFileSync('theo/rw-seo.js', 'utf8');
  const enPlace = Object.fromEntries([...(/const EN_PLACE = \{([^}]*)\}/.exec(rwseo)?.[1] || '').matchAll(/'?([\w-]+)'?:\s*'([\w-]+)'/g)].map((m) => [m[1], m[2]]));
  for (const [p, v] of Object.entries(PREFECTURE_EN)) {
    if (v.source !== 'slug') continue;
    const slug = [...seo.matchAll(/^ {2}'?([\w-]+)'?: \{[^\n]*level: 'pref', pref: '([^']+)'/gm)].find((m) => m[2] === p)?.[1];
    const word = slug && (enPlace[slug] || slug);
    check('L-4', `${p}: «${v.en}» is made from his slug ${slug}${word !== slug ? ` (EN_PLACE ${word})` : ''}`, !!word && v.en.toLowerCase().replace(/ /g, '-') === word, `slug ${slug}`);
  }
  // the fallback: one of the three named without a name → no line
  const L = await import(new URL('../src/lib/llms-figures.ts', import.meta.url).href);
  {
    const fake = [1, 2, 3, 4].map((i) => ({ reference: String(i), createdAt: '2026-12-01', attributes: { sale_or_rent: 'sale', prefecture: i < 3 ? 'Νέος Νομός' : 'Θεσσαλονίκη' } }));
    const r = L.figuresLine(L.figuresOf(fake, null));
    check('L-4', 'a prefecture with no name among the three named: no figures line (his file is served)', 'unknown' in r && r.unknown[0] === 'Νέος Νομός', JSON.stringify(r));
  }

  const OFF = await server(BASE, {});
  const SSR = await server(BASE + 1, { RW_SSR: '1' });
  const ON = await server(BASE + 2, { RW_SSR: '1', RW_CLEAN_URLS: '1', RW_SSR_PREWARM: '0' });

  // L-1 flags off
  for (const [name, s] of [['no flags', OFF], ['RW_SSR=1 alone', SSR]]) {
    const r = await get(s.base, '/llms.txt');
    check('L-1', `${name}: 200 text/plain utf-8`, r.status === 200 && /^text\/plain;\s*charset=utf-8$/i.test(r.type), `${r.status} ${r.type}`);
    check('L-1', `${name}: Theo's file byte for byte`, Buffer.compare(r.body, HIS) === 0, `${r.body.length} bytes vs ${HIS.length}`);
  }

  // L-2 flags on: his search lines appear once their render is known (the file's own probes start them)
  const hisLines = HIS.toString('utf8').split('\n');
  const searchLines = hisLines.filter((l) => linksOf(l).some((u) => SEARCH.test(u)));
  let txt = '', r;
  const t0 = Date.now();
  for (;;) {
    r = await get(ON.base, '/llms.txt');
    txt = r.body.toString('utf8');
    const busy = (await (await fetch(ON.base + '/healthz')).json()).ssr;
    const idle = !busy?.busy && !busy?.pending?.requests && !busy?.pending?.background;
    if (searchLines.every((l) => txt.includes(l)) || (Date.now() - t0 > 20_000 && idle) || Date.now() - t0 > 5 * 60_000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  console.log(`flags on: ${Math.round((Date.now() - t0) / 1000)} s until the search lines settled`);
  check('L-2', '200 text/plain utf-8', r.status === 200 && /^text\/plain;\s*charset=utf-8$/i.test(r.type), `${r.status} ${r.type}`);
  check('L-2', 'differs from his file (figures from the data)', txt !== HIS.toString('utf8'));
  const out = txt.split('\n');
  const figAt = out.findIndex((l) => FIG.test(l));
  check('L-2', 'one figures line, where his is', figAt > -1 && out.filter((l) => FIG.test(l)).length === 1 && hisLines[hisLines.findIndex((l) => FIG.test(l))] !== undefined);
  // every line is his, in his order; what is left out is a search-page line
  let j = 0;
  const dropped = [];
  for (const l of out) {
    if (FIG.test(l)) { while (j < hisLines.length && !FIG.test(hisLines[j])) dropped.push(hisLines[j++]); j++; continue; }
    while (j < hisLines.length && hisLines[j] !== l) dropped.push(hisLines[j++]);
    if (!check('L-2', `a line of his, in his order: ${l.slice(0, 80)}`, j < hisLines.length)) break;
    j++;
  }
  while (j < hisLines.length) dropped.push(hisLines[j++]);
  for (const l of dropped) {
    const s = linksOf(l).filter((u) => SEARCH.test(u));
    if (!check('L-2', `left out only as a search page: ${l.slice(0, 100)}`, s.length > 0)) continue;
    for (const u of s) {
      const x = await get(ON.base, new URL(u).pathname);
      const noindex = /<meta[^>]+name="robots"[^>]+content="noindex/.test(x.body.toString('utf8'));
      check('L-2', `${u}: left out because it is noindex or 404`, x.status === 404 || noindex, `${x.status}`);
    }
  }
  console.log(`flags on: ${out.length} lines, ${dropped.length} of his left out`);

  // L-3 the figures, counted here
  const withId = docs.filter((d) => String(d.reference ?? '').replace(/^\D+/, ''));
  const sale = withId.filter((d) => d.attributes?.sale_or_rent === 'sale').length, rent = withId.filter((d) => d.attributes?.sale_or_rent === 'rent').length;
  const top = [...prefs].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'el')).slice(0, 3);
  const newest = withId.map((d) => d.updatedAt || d.createdAt).filter(Boolean).map((s) => new Date(s)).sort((a, b) => b - a)[0];
  const day = newest.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const f = (x) => x.toLocaleString('en-US');
  const names = top.map(([p, c]) => `${PREFECTURE_EN[p]?.en} (${f(c)})`);
  const want = `- Catalogue on ${day}: ${f(withId.length)} listings (${f(sale)} for sale, ${f(rent)} for rent) in ${f(prefs.size)} prefectures; most in ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`;
  check('L-3', 'the figures line = the data', out[figAt] === want, `\n  got  ${out[figAt]}\n  want ${want}`);
  console.log(`figures: ${out[figAt]}`);

  // L-5 every address: 200, no redirect, in the sitemaps
  const listed = new Set();
  const idx = (await get(ON.base, '/sitemap.xml')).body.toString('utf8');
  for (const m of idx.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const sm = (await get(ON.base, new URL(m[1]).pathname)).body.toString('utf8');
    for (const x of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) listed.add(decodeURI(x[1].replace(/&amp;/g, '&')));
  }
  const addrs = [...new Set(out.flatMap(linksOf))];
  for (const u of addrs) {
    const x = await get(ON.base, new URL(u).pathname + new URL(u).search);
    check('L-5', `${u}: 200, no redirect`, x.status === 200, `${x.status} ${x.location || ''}`);
    check('L-5', `${u}: in the sitemaps`, listed.has(decodeURI(u)));
  }
  console.log(`L-5: ${addrs.length} addresses checked against ${listed.size} in the sitemaps`);
  console.log('\n--- generated /llms.txt (fixture) ---\n' + txt + '\n--- end ---');
} finally { stopAll(); }
console.log(`\n${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
