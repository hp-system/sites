// test-ssr.mjs — the server render (RW_SSR, src/lib/ssr/) against the oracle (plan readiness-20261218-plan-rewize-ssr §5
// phase 2, sites #575). Run after `pnpm build`. Needs a Chrome/Edge (CHROME_PATH) or Playwright's Chromium.
//
//   node --experimental-strip-types scripts/test-ssr.mjs --quick        `pnpm test` runs this: ~40 URLs, a few minutes
//   node --experimental-strip-types scripts/test-ssr.mjs                the full matrix (3,089 URLs × 2 viewports × 2
//                                                                        countries × client/SSR/no-JS; hours)
//   options: --workers 6  --types property,list  --countries gr,other  --viewports phone,desktop  --raw-only (no browser)
//            --reuse <tag>  (reuse the browser runs test-results/ssr-baseline/<tag>-{client,ssr-js,ssr-nojs}: compare only)
//            --unit-only
//
// The data: fixtures/crm-docs-gr.json (make-fixture.mjs --gr), so Greek visitors get a smaller set than the rest
// (D-20261221-SS-1 §2). The clock: the oracle's FIXED_TIME, on the server too (RW_SSR_TEST_FIXED_TIME).
//
//  T-SSR-1 text, no JS        SSR page, JavaScript off → innerText = the client render's (baseline), every URL × viewport × country
//  T-SSR-2 hydrated = client  SSR page, JavaScript on → text, head facts, links, images = the baseline
//  T-SSR-3 head in HTML       raw HTML: one <title>, one canonical; no-JS head facts = the rendered ones; robots on an
//                             indexable host = what Theo's rw-seo.js writes
//  T-SSR-4 no leftovers       no app bar, tabs, lt-mini, toast or added dialog in the SSR HTML; script tags = template's
//  T-SSR-5 no member data     live mode, a signed-in member: the page without its per-request RWLive tag is byte-equal to
//                             the guest's and holds none of the member's data
//  T-SSR-6 fallback           RW_SSR_TIMEOUT_MS=1 → today's page, 200, fallbacks counted in /healthz
//  T-SSR-7 flags off          every matrix page byte-equal to today's render() (RW_SSR unset, and RW_SSR=0 with RW_SSR_PAGES)
//  T-SSR-8 errors             hydrated SSR pages: no pageerror / console error the baseline does not have on that page
//  T-SSR-9 CLS                hydration adds ≤ 0.01 CLS to the baseline's
// Allowed differences: scripts/ssr-allow.json, each with its reason. Timing: request ms on a cold cache per type (p50/p95),
// the renderer's own ms per page, peak RSS of the server.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { buildMatrix, counts, grHiddenIds } from './ssr-matrix.mjs';
import { FIXED_TIME } from './lib/visible-text.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(APP);
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const QUICK = flag('quick');
const FIXTURE = 'fixtures/crm-docs-gr.json';
const RESULTS = join(APP, 'test-results/ssr-baseline');
// RW_TEST_PORT_BASE=<n>: run on ports n, n+1, … instead of the defaults (a machine where the defaults are taken)
const PORT_BASE = Number(process.env.RW_TEST_PORT_BASE) || 0;
const PORTS = Object.fromEntries(Object.entries({ client: 4473, ssr: 4474, timeout: 4475, prod: 4476, live: 4477, off: 4478, unset: 4479, warm: 4480 })
  .map(([k, p], i) => [k, PORT_BASE ? PORT_BASE + i : p]));

let ok = 0, bad = 0;
const results = {};   // T-SSR-n → { ok, bad, notes[] }
const check = (t, name, cond, detail = '') => {
  const r = (results[t] ??= { ok: 0, bad: 0, notes: [] });
  if (cond) { ok++; r.ok++; } else { bad++; r.bad++; if (r.notes.length < 12) r.notes.push(name + (detail ? ` — ${detail}` : '')); console.log(`FAIL ${t} ${name}${detail ? ' — ' + detail : ''}`); }
};
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };

// ── fixtures ──
if (!existsSync(FIXTURE)) execFileSync(process.execPath, ['scripts/make-fixture.mjs', '--gr'], { stdio: 'inherit' });
process.env.FIXTURE_DOCS = FIXTURE;   // ssr-matrix.mjs and ssr-baseline.mjs read it

// ── unit tests: renderer core, shims, transplant, cache (in process) ──
await unit();
if (flag('unit-only')) finish();
if (!existsSync('dist/server/entry.mjs')) { console.error('dist/ missing: run `corepack pnpm build` first'); process.exit(2); }

const types = opt('types', '') ? new Set(opt('types', '').split(',')) : null;
const matrix = buildMatrix({ quick: QUICK }).filter((e) => !types || types.has(e.type));
const COUNTRY = { gr: 'GR', other: 'US' };
const GR_HIDDEN = new Set(grHiddenIds(FIXTURE));   // listings Greek visitors do not get: Theo's not-found page for them
console.log(`matrix: ${matrix.length} URLs (${QUICK ? 'quick' : 'full'}) ${JSON.stringify(counts(matrix))}`);

// ── servers (each stopped by its pid at the end) ──
const procs = [];
// the image's V8 flags (Dockerfile ENV NODE_OPTIONS), so the RSS measured here is the container's
const IMAGE_NODE_OPTIONS = (/^ENV NODE_OPTIONS="([^"]*)"/m.exec(readFileSync('Dockerfile', 'utf8')) || [])[1] || '';
const baseEnv = () => {
  const e = { ...process.env, HOST: '127.0.0.1', SITE_ENV: 'preview', FIXTURE_DOCS: FIXTURE, NODE_OPTIONS: IMAGE_NODE_OPTIONS };
  for (const k of Object.keys(e)) if (/^(RW_|PUBLIC_DB_|SITE_KEY$|EALIDA_API$)/.test(k)) delete e[k];
  return e;
};
async function server(name, env) {
  const port = PORTS[name];
  const p = spawn(process.execPath, ['dist/server/entry.mjs'], { cwd: APP, env: { ...baseEnv(), PORT: String(port), ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  const log = [];
  p.stderr.on('data', (d) => { log.push(String(d)); if (log.length > 400) log.shift(); });
  procs.push(p);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/healthz')).ok) break; } catch {}
    if (i > 100) throw new Error(`server ${name} did not start`);
    await new Promise((r) => setTimeout(r, 150));
  }
  return { base, pid: p.pid, log, proc: p };
}
const stopAll = () => { for (const p of procs) { try { process.kill(p.pid); } catch {} } };
process.on('exit', stopAll);
process.on('SIGINT', () => { stopAll(); process.exit(130); });

const today = (page) => {   // today's render(): theo.ts template + the per-request tags on a preview host, demo mode
  const html = readFileSync(join('theo', page), 'utf8');
  const i = html.search(/<head[^>]*>/i), end = html.indexOf('>', i) + 1;
  return html.slice(0, end) + '\n  <meta name="robots" content="noindex, nofollow">' + '\n  <script src="/_rw/bridge.js"></script>' + html.slice(end);
};
const pageOf = (url) => { const p = new URL('http://x' + url).pathname.replace(/^\//, ''); return p === '' ? 'mix.html' : p; };
const get = (base, url, headers = {}) => fetch(base + url, { headers, redirect: 'manual' });
const allow = JSON.parse(readFileSync('scripts/ssr-allow.json', 'utf8'));
const SLOW = new Map((allow.slow || []).map((x) => [x.key, x.reason]));
// the client's text without each listed run of consecutive lines (ssr-allow.json `absent`): only that run may be missing
const withoutRuns = (text, runs) => {
  let lines = text.split('\n');
  for (const run of runs) {
    const at = lines.findIndex((_, i) => run.every((l, k) => lines[i + k] === l));
    if (at > -1) lines = [...lines.slice(0, at), ...lines.slice(at + run.length)];
  }
  return lines.join('\n');
};
const allowed = (test, e, field, country, vp) => allow.entries.find((a) => a.test === test && (!a.type || a.type === e.type) && (!a.key || a.key === e.key)
  && (!a.field || a.field === field) && (!a.country || a.country === country) && (!a.viewport || a.viewport === vp)
  && (!a.when || (a.when === '404' && want404(e, country))) && (!a.page || a.page === pageOf(e.url)));

try {
  // T-SSR-7 first: flags off, every matrix URL, byte for byte
  {
    const off = await server('off', { RW_SSR: '0', RW_SSR_PAGES: 'property,list,mix' });
    const unset = await server('unset', {});
    let n = 0;
    for (const e of matrix) {
      const want = today(pageOf(e.url));
      for (const s of [off, unset]) {
        const r = await get(s.base, e.url, { 'cf-ipcountry': 'GR' });
        const t = await r.text();
        check('T-SSR-7', `${e.key} flags off = today's render()`, r.status === 200 && t === want, `${r.status}, ${t.length} vs ${want.length} bytes`);
        n++;
      }
    }
    const hz = await (await get(off.base, '/healthz')).json();
    check('T-SSR-7', '/healthz has no ssr block with the flag off', !('ssr' in hz));
    console.log(`T-SSR-7: ${n} pages compared`);
  }

  // The SSR server; the warm pass renders every URL once per set, sequentially (timing, T-SSR-3 raw, T-SSR-4)
  // TZ=UTC as in the container: the browser baseline runs in Europe/Athens, so a render that depends on the server's
  // time zone shows up as a difference
  const ssr = await server('ssr', { RW_SSR: '1', RW_SSR_PREWARM: '0', RW_SSR_TEST_FIXED_TIME: FIXED_TIME, TZ: 'UTC' });
  const reqMs = {};   // type → [ms]
  let peakRss = 0;
  const raw = new Map();   // country|key → html
  const t0 = Date.now();
  for (const country of ['gr', 'other']) {
    for (const e of matrix) {
      const t = performance.now();
      const r = await get(ssr.base, e.url, { 'cf-ipcountry': COUNTRY[country] });
      const html = await r.text();
      (reqMs[e.type] ??= []).push(performance.now() - t);
      raw.set(`${country}|${e.key}`, html);
      const want = want404(e, country) ? 404 : 200;
      check('T-SSR-3', `${country} ${e.key} status ${want}`, r.status === want, String(r.status));
    }
    const hz = await (await get(ssr.base, '/healthz')).json();
    peakRss = Math.max(peakRss, hz.ssr.peakRssMb);
  }
  const warmSeconds = Math.round((Date.now() - t0) / 1000);
  const hz = await (await get(ssr.base, '/healthz')).json();
  // served as today's page: not-found states (phase 3), panel pages (never rendered), listings a Greek visitor does not
  // get (Theo's not-found page for them), and the pages listed as slow in ssr-allow.json (a fallback by timeout)
  // A slow page (ssr-allow.json) is what its render gave: past the budget the render stops and the failure is cached
  // for its key (ssr.ts), so the page stays today's page; within it (the Greek set is smaller and often makes it) it
  // is server-rendered and cached. The browser runs get what the raw request got; each is judged by what it is.
  const slowToday = new Set();
  for (const [k, html] of raw) if (SLOW.has(k.slice(k.indexOf('|') + 1)) && !html.includes('data-rw-ssr')) slowToday.add(k);
  const isToday = (e, country) => isTodayType(e) || slowToday.has(`${country}|${e.key}`);
  const fallbacks = () => ssr.log.join('').split('\n').filter((l) => l.includes('[rewize-site] ssr fallback'));
  const unexpected = () => fallbacks().filter((l) => !matrix.some((e) => SLOW.has(e.key) && l.includes(`ssr fallback ${e.url.slice(1)} `)));
  check('T-SSR-6', 'no fallback while rendering the matrix sequentially, but the pages listed as slow', unexpected().length === 0, unexpected().slice(0, 3).join(' ').slice(0, 400));

  // T-SSR-3 (raw part) and T-SSR-4
  for (const [k, html] of raw) {
    const key = k.slice(k.indexOf('|') + 1);
    const e = matrix.find((x) => x.key === key);
    const page = pageOf(e.url);
    const tpl = readFileSync(join('theo', page), 'utf8');
    const country = k.slice(0, k.indexOf('|'));
    const servedToday = !html.includes('data-rw-ssr');
    if (isToday(e, country)) { check('T-SSR-3', `${k} not-found/panel page served as today's`, html === today(page)); continue; }
    check('T-SSR-3', `${k} server-rendered`, !servedToday);
    if (want404(e, country)) check('T-SSR-3', `${k} a 404 says noindex`, /<meta name="robots" content="noindex/.test(html));
    const count = (re, s) => (s.match(re) || []).length;
    check('T-SSR-3', `${k} one <title>`, count(/<title[\s>]/g, html) === 1);
    check('T-SSR-3', `${k} at most one canonical`, count(/<link[^>]+rel="canonical"/g, html) <= 1);
    check('T-SSR-3', `${k} one robots tag`, count(/<meta[^>]+name="robots"/g, html) === 1);
    for (const [name, re] of [['app bar', /class="[^"]*\bapp-bar\b/g], ['app tabs', /class="[^"]*\bapp-tabs\b/g], ['lt-mini', /class="[^"]*\blt-mini\b/g],
      ['toast', /class="[^"]*\btoast\b/g], ['dialog', /<dialog[\s>]/g], ['data-rw-t', /data-rw-t\b/g]]) {
      check('T-SSR-4', `${k} no added ${name}`, count(re, html) <= count(re, tpl), `${count(re, html)} vs ${count(re, tpl)} in the template`);
    }
    // ours, not Theo's: the bridge, and the title restore after <title> (renderer.ts, data-rw-ssr="title")
    const order = (s) => [...s.matchAll(/<script\b([^>]*)>/gi)].map((m) => m[1]).filter((a) => !/application\/ld\+json/.test(a) && !/data-rw-ssr="title"/.test(a))
      .map((a) => /src="([^"]+)"/.exec(a)?.[1] ?? 'inline').filter((s) => s !== '/_rw/bridge.js');
    check('T-SSR-4', `${k} script tags = template's`, JSON.stringify(order(html)) === JSON.stringify(order(tpl)), `${order(html).join(',')} vs ${order(tpl).join(',')}`);
    check('T-SSR-5', `${k} no RWLive in a demo-mode page`, !html.includes('window.RWLive'));
  }

  // T-SSR-3 robots on an indexable host: what rw-seo.js writes, nothing else
  {
    const prod = await server('prod', { RW_SSR: '1', RW_SSR_PREWARM: '0', RW_SSR_TEST_FIXED_TIME: FIXED_TIME, SITE_ENV: 'production' });
    for (const e of matrix) {
      const r = await get(prod.base, e.url, { 'x-forwarded-host': 'rewize.com', 'cf-ipcountry': 'US' });
      const html = await r.text();
      const robots = [...html.matchAll(/<meta[^>]+name="robots"[^>]*>/g)].map((m) => /content="([^"]*)"/.exec(m[0])[1]);
      // phase 3: on an indexable host a 404 carries exactly one robots tag, noindex (his, or the server's)
      if (want404(e, 'other')) check('T-SSR-3', `${e.key} 404 on an indexable host, noindex`, r.status === 404 && robots.length === 1 && /^noindex/.test(robots[0]), `${r.status} ${JSON.stringify(robots)}`);
      else check('T-SSR-3', `${e.key} 200 on an indexable host`, r.status === 200, String(r.status));
      if (isToday(e, 'other')) continue;
      raw.set(`prod|${e.key}`, robots);
    }
  }

  // Browser runs: the client baseline (flags off, its own server), the SSR page with JS, without JS
  // (--raw-only: none; the raw checks above on the full matrix take minutes, the browser runs hours)
  const RAW_ONLY = flag('raw-only');
  const tag = opt('reuse', `${QUICK ? 'q' : 'full'}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}`);
  const common = ['--workers', opt('workers', '6'), '--countries', opt('countries', 'gr,other'), '--viewports', opt('viewports', 'phone,desktop'),
    ...(QUICK ? ['--quick'] : []), ...(types ? ['--types', [...types].join(',')] : [])];
  const runs = { client: `${tag}-client`, js: `${tag}-ssr-js`, nojs: `${tag}-ssr-nojs` };
  if (!flag('reuse') && !RAW_ONLY) {
    const run = (args) => execFileSync(process.execPath, ['scripts/ssr-baseline.mjs', ...common, ...args], { stdio: 'inherit', env: { ...process.env, FIXTURE_DOCS: FIXTURE } });
    run(['--out', runs.client, '--port', String(PORTS.client)]);
    run(['--out', runs.js, '--base', ssr.base]);
    run(['--out', runs.nojs, '--base', ssr.base, '--js', 'off']);
  }
  const hzAfter = await (await get(ssr.base, '/healthz')).json();
  peakRss = Math.max(peakRss, hzAfter.ssr.peakRssMb);
  check('T-SSR-6', 'no fallback during the browser runs, but the pages listed as slow', unexpected().length === 0, unexpected().slice(0, 3).join(' ').slice(0, 400));
  const slowSeen = [...new Set(fallbacks().map((l) => l.split(' ')[3]))];

  // Compare
  const load = (run, f) => new Map(readFileSync(join(RESULTS, run, f), 'utf8').split('\n').filter(Boolean).map((l) => { const o = JSON.parse(l); return [o.key, o]; }));
  const HEAD = ['lang', 'title', 'description', 'canonical', 'hreflang', 'og', 'twitter', 'jsonld'];
  const differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  const firstDiff = (a, b) => { const A = a.split('\n'), B = b.split('\n'); for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) return `line ${i + 1}: «${(A[i] ?? '').slice(0, 80)}» vs «${(B[i] ?? '').slice(0, 80)}»`; return ''; };
  const grDiff = { client: 0, ssr: 0, same: 0 };
  for (const country of RAW_ONLY ? [] : opt('countries', 'gr,other').split(',')) {
    for (const vp of opt('viewports', 'phone,desktop').split(',')) {
      const f = `${country}.${vp}.ndjson`;
      const C = load(runs.client, f), J = load(runs.js, f), N = load(runs.nojs, f);
      for (const e of matrix) {
        const c = C.get(e.key), j = J.get(e.key), n = N.get(e.key);
        const id = `${f.replace('.ndjson', '')} ${e.key}`;
        if (!c || !j || !n) { check('T-SSR-2', `${id} present in every run`, false); continue; }
        if (!isToday(e, country)) {
          const a1 = allowed('T-SSR-1', e, 'text', country, vp);
          const want = a1?.absent ? withoutRuns(c.textStatic ?? '', a1.absent) : c.textStatic;
          check('T-SSR-1', `${id} text without JS = client (what a server can draw)`, (want != null && !differs(n.text, want)) || (!!a1 && !a1.absent), firstDiff(want ?? '', n.text));
          for (const h of HEAD) check('T-SSR-3', `${id} ${h} in HTML = rendered`, !differs(n.head[h], c.head[h]) || !!allowed('T-SSR-3', e, h, country, vp), `${JSON.stringify(n.head[h]).slice(0, 160)} vs ${JSON.stringify(c.head[h]).slice(0, 160)}`);
          if (country === 'other' && vp === 'desktop') {
            const prodRobots = raw.get(`prod|${e.key}`);
            // the preview guard is not Theo's; an unknown blog category has no not-found state of his: the server's noindex
            const want = e.type === 'notfound' && e.key.endsWith('|blog-cat') ? ['noindex, follow'] : c.head.robots.filter((x) => x !== 'noindex, nofollow');
            check('T-SSR-3', `${e.key} robots on an indexable host = rw-seo.js's`, JSON.stringify(prodRobots) === JSON.stringify(want), `${JSON.stringify(prodRobots)} vs ${JSON.stringify(want)}`);
          }
        }
        // A page served as today's is checked byte for byte against today's HTML above (T-SSR-3 «served as today's»,
        // per set): a browser run of identical bytes can only measure the page's own timing (seen in CI: Theo's phone
        // Demo sheet racing his not-found text), so its hydrated comparison is that byte check.
        check('T-SSR-2', `${id} status ${want404(e, country) ? 404 : 'as the client'}`, want404(e, country) ? j.status === 404 && c.status === 200 : j.status === c.status, `${j.status} vs ${c.status}`);
        if (!isToday(e, country)) for (const fld of ['text', 'links', 'images']) {
          check('T-SSR-2', `${id} ${fld} hydrated = client`, !differs(j[fld], c[fld]) || !!allowed('T-SSR-2', e, fld, country, vp), fld === 'text' ? firstDiff(c.text, j.text) : `${JSON.stringify(j[fld]).slice(0, 160)} vs ${JSON.stringify(c[fld]).slice(0, 160)}`);
        }
        if (!isToday(e, country)) for (const h of [...HEAD, 'robots']) check('T-SSR-2', `${id} head ${h} hydrated = client`, !differs(j.head[h], c.head[h]) || !!allowed('T-SSR-2', e, h, country, vp), `${JSON.stringify(j.head[h]).slice(0, 160)} vs ${JSON.stringify(c.head[h]).slice(0, 160)}`);
        const base = [...c.errors];
        // a 404 answer: Chrome reports the document's own status as console errors (twice, measured); the client got 200
        if (want404(e, country)) base.push(...Array(2).fill('console: Failed to load resource: the server responded with a status of 404 (Not Found)'));
        const extra = j.errors.filter((x) => { const i = base.indexOf(x); if (i < 0) return true; base.splice(i, 1); return false; });
        check('T-SSR-8', `${id} no error beyond the baseline's`, extra.length === 0 || !!allowed('T-SSR-8', e, 'errors', country, vp), extra.join(' | ').slice(0, 200));
        if (!isToday(e, country)) check('T-SSR-9', `${id} CLS added ≤ 0.01`, (j.cls ?? 0) - (c.cls ?? 0) <= 0.01 || !!allowed('T-SSR-9', e, 'cls', country, vp), `${j.cls} vs ${c.cls}`);
      }
      // GR vs non-GR: the SSR differs between the sets exactly where the client does
      if (country === 'gr') {
        const CO = load(runs.client, `other.${vp}.ndjson`), JO = load(runs.js, `other.${vp}.ndjson`), NO = load(runs.nojs, `other.${vp}.ndjson`);
        for (const e of matrix) {
          const cd = differs(C.get(e.key)?.text, CO.get(e.key)?.text);
          const sd = differs(N.get(e.key)?.text, NO.get(e.key)?.text);
          const jd = differs(J.get(e.key)?.text, JO.get(e.key)?.text);
          if (cd) grDiff.client++;
          if (sd) grDiff.ssr++;
          const cs = differs(C.get(e.key)?.textStatic, CO.get(e.key)?.textStatic);
          check('T-SSR-1', `${vp} ${e.key} GR ≠ other exactly where the client's differ`, isToday(e, 'gr') || isToday(e, 'other') || cs === sd || !!allowed('T-SSR-1', e, 'text', 'gr', vp));
          check('T-SSR-2', `${vp} ${e.key} GR ≠ other (hydrated) exactly where the client's differ`, isToday(e, 'gr') || isToday(e, 'other') || cd === jd);
        }
      }
    }
  }
  if (!RAW_ONLY) check('T-SSR-1', 'the GR fixture makes some pages differ between GR and other', grDiff.client > 0, JSON.stringify(grDiff));

  // T-SSR-6: timeout 1 ms → today's page, 200, counted
  {
    const to = await server('timeout', { RW_SSR: '1', RW_SSR_PREWARM: '0', RW_SSR_TIMEOUT_MS: '1', RW_SSR_TEST_FIXED_TIME: FIXED_TIME });
    const sample = matrix.filter((e) => !isToday(e, 'other')).slice(0, 12);
    for (const e of sample) {
      const r = await get(to.base, e.url);
      check('T-SSR-6', `${e.key} timeout → today's page, 200`, r.status === 200 && (await r.text()) === today(pageOf(e.url)));
    }
    const h = await (await get(to.base, '/healthz')).json();
    check('T-SSR-6', '/healthz counts the fallbacks', h.ssr.fallback >= sample.length, JSON.stringify(h.ssr).slice(0, 200));
    check('T-SSR-6', 'one log line per fallback', to.log.join('').split('[rewize-site] ssr fallback').length - 1 >= sample.length);
  }

  // T-SSR-5: live mode with a fake CRM; a signed-in member vs a guest
  await memberTest();

  // Phase 4 (sites #641): the render worker serves the pages above (its counters), and the pre-warm fills the hubs
  {
    check('P4', 'the SSR server renders in the worker', !!hzAfter.ssr.worker && hzAfter.ssr.worker.started >= 1, JSON.stringify(hzAfter.ssr.worker));
    const w = await server('warm', { RW_SSR: '1', RW_SSR_TEST_FIXED_TIME: FIXED_TIME });
    let h;
    for (let i = 0; i < 600; i++) {   // ≤ 2 min: about 130 renders
      h = (await (await get(w.base, '/healthz')).json()).ssr;
      if (h.prewarm.runs >= 1 && h.pending.background === 0 && !h.busy) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    check('P4', 'pre-warm at start: every hub, both sets, both languages', h.prewarm.runs === 1 && h.backgroundRenders >= 120 && h.prewarm.queued === h.backgroundRenders, JSON.stringify({ prewarm: h.prewarm, bg: h.backgroundRenders }));
    const renders = h.renders;
    for (const u of ['/', '/list.html?page=3', '/areas.html?lang=en', '/prices.html']) for (const c of ['GR', 'US']) {
      const r = await get(w.base, u, { 'cf-ipcountry': c });
      check('P4', `${u} ${c} served from the pre-warmed cache`, r.status === 200 && (await r.text()).includes('data-rw-ssr'));
    }
    const h2 = (await (await get(w.base, '/healthz')).json()).ssr;
    check('P4', 'no render for a pre-warmed hub', h2.renders === renders && h2.cacheHits - h.cacheHits === 8, `${h2.renders} vs ${renders}, hits +${h2.cacheHits - h.cacheHits}`);
  }

  // Report
  const timing = Object.fromEntries(Object.entries(reqMs).map(([t, xs]) => [t, { n: xs.length, p50: Math.round(pct(xs, 0.5)), p95: Math.round(pct(xs, 0.95)) }]));
  const report = { quick: QUICK, urls: matrix.length, warmSeconds, fallbackUrls: slowSeen, requestMsColdCache: timing, rendererMs: hzAfter.ssr.ms, peakRssMb: peakRss,
    cache: { entries: hzAfter.ssr.entries, bytes: hzAfter.ssr.bytes, hits: hzAfter.ssr.hits, renders: hzAfter.ssr.renders }, runs, grDiff, results };
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(join(RESULTS, `${tag}-report.json`), JSON.stringify(report, null, 1) + '\n');
  console.log('request ms on a cold cache (type: n p50 p95):');
  for (const [t, v] of Object.entries(timing)) console.log(`  ${t.padEnd(14)} ${String(v.n).padStart(5)} ${String(v.p50).padStart(6)} ${String(v.p95).padStart(6)}`);
  console.log(`renderer ms per page: ${JSON.stringify(hzAfter.ssr.ms)}`);
  console.log(`peak RSS of the SSR server (NODE_OPTIONS ${IMAGE_NODE_OPTIONS}): ${peakRss} MB (target < 350); warm pass ${warmSeconds} s; report ${join(RESULTS, `${tag}-report.json`)}`);
  const p95 = (t) => timing[t]?.p95 ?? 0;
  console.log(`targets: property p95 ${p95('property')} ms, list p95 ${p95('list')} ms (< 800); RSS ${peakRss} MB (< 350)`);
} catch (e) {
  bad++; console.log('FAIL', e.stack || e.message);
} finally {
  stopAll();
}
finish();

function finish() {
  for (const [t, r] of Object.entries(results).sort()) console.log(`${t}: ${r.ok} ok, ${r.bad} failed`);
  console.log(`== ${ok} ok, ${bad} failed`);
  process.exit(bad ? 1 : 0);
}

async function memberTest() {
  const member = { email: 'ssr-member@example.test', name: 'Μέλος Δοκιμής', phone: '+306900009999', favorites: ['20001'] };
  const crm = http.createServer((req, res) => {
    const path = req.url.replace(/^\/api\/site\//, '');
    const send = (s, b) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (path === 'member/me') return req.headers['x-member-token'] === 'tok-ssr' ? send(200, { ...member, level: 'member' }) : send(401, {});
    if (path === 'member/searches') return send(200, { items: [{ id: 's1', q: 'mode=sale&p=pref|Μυστικό', label: 'Μυστική αναζήτηση', createdAt: '2026-12-01T00:00:00Z' }] });
    send(404, {});
  });
  await new Promise((r) => crm.listen(PORT_BASE ? PORT_BASE + 8 : 0, '127.0.0.1', r));
  try {
    const live = await server('live', { RW_SSR: '1', RW_SSR_PREWARM: '0', RW_SSR_TEST_FIXED_TIME: FIXED_TIME, RW_LIVE: '1', SITE_KEY: 'test-key', EALIDA_API: `http://127.0.0.1:${crm.address().port}/api` });
    const strip = (h) => h.replace(/\n  <script>window\.RWLive=[^\n]*<\/script>/, '');
    const sample = buildMatrix({ quick: true }).filter((e) => !isTodayType(e) && !SLOW.has(e.key));
    for (const e of sample) {
      const guest = await (await get(live.base, e.url)).text();
      const mine = await (await get(live.base, e.url, { cookie: 'rw_member=tok-ssr' })).text();
      check('T-SSR-5', `${e.key} the member's page carries the member (per request)`, /window\.RWLive=\{"on":true,"session":\{/.test(mine) && mine.includes(member.email));
      check('T-SSR-5', `${e.key} the guest's page has session null`, /window\.RWLive=\{"on":true,"session":null/.test(guest));
      check('T-SSR-5', `${e.key} server render byte-equal for member and guest`, strip(mine) === strip(guest) && guest.includes('data-rw-ssr'));
      const body = strip(mine);
      check('T-SSR-5', `${e.key} no member data in the server render`, ![member.email, member.name, member.phone, 'Μυστική αναζήτηση', 'tok-ssr'].some((s) => body.includes(s)));
    }
  } finally { crm.close(); }
}
// served as today's page: the panel pages and black-friday (not in SSR_CAPABLE, src/lib/ssr/ssr.ts), and Theo's not-found
// states of area.js and seo.js (his not-found branch replaces the container his boot code listens on, so it cannot run
// again on its own result; renderer.ts asToday): those answer 404 with his page
function isTodayType(e) { return e.type === 'panel' || e.key.endsWith('|black-friday') || (e.type === 'notfound' && /^(area|seo-kind|seo-place)$/.test(e.key.split('|')[2])); }
// HTTP 404 with RW_SSR=1 (sites #640): every not-found case of the matrix, and a listing hidden from Greek visitors for them
function want404(e, country) { return e.type === 'notfound' || (country === 'gr' && e.type === 'property' && GR_HIDDEN.has(Number(e.key.split('|')[2]))); }

async function unit() {
  const T = 'unit';
  const { mediaMatches } = await import('../src/lib/ssr/shims.ts');
  const { RenderCache, cacheKey, QueueFull, Deadline } = await import('../src/lib/ssr/cache.ts');
  const { renderPage, RenderError } = await import('../src/lib/ssr/renderer.ts');
  const { scriptOrder } = await import('../src/lib/ssr/transplant.ts');
  check(T, 'media: desktop min-width', mediaMatches('(min-width: 1024px) and (hover: hover) and (pointer: fine)'));
  check(T, 'media: not a phone', !mediaMatches('(max-width: 760px)') && !mediaMatches('(hover: none) and (pointer: coarse)'));
  check(T, 'media: or-list, not', mediaMatches('(max-width: 600px), (min-width: 1200px)') && mediaMatches('not print'));
  const k = (search, extra = {}) => cacheKey({ page: 'list', search, set: 'all', version: 'v1', day: 'd', theo: 't', mode: 'demo', ...extra });
  check(T, 'cache key: query order does not matter', k('?b=2&a=1') === k('?a=1&b=2'));
  check(T, 'cache key: the set, the data version and the day are in it', k('') !== k('', { set: 'gr' }) && k('') !== k('', { version: 'v2' }) && k('') !== k('', { day: 'e' }));
  const c = new RenderCache({ entries: 2, bytes: 100, queue: 1 });
  let renders = 0;
  const slow = (v, ms = 20) => async () => { renders++; await new Promise((r) => setTimeout(r, ms)); return { v, size: 10 }; };
  const [x, y] = await Promise.all([c.get('a', slow(1), 1000), c.get('a', slow(2), 1000)]);
  check(T, 'cache: one render per key at a time', renders === 1 && x.v === 1 && y.v === 1);
  await c.get('b', slow(2), 1000); await c.get('c', slow(3), 1000);
  check(T, 'cache: LRU keeps at most `entries`', !c.peek('a') && !!c.peek('b') && !!c.peek('c'));
  await c.get('big', async () => ({ v: 0, size: 101 }), 1000);
  check(T, 'cache: an entry over the byte limit is not kept', !c.peek('big'));
  const q = new RenderCache({ queue: 1 });
  const p1 = q.get('1', slow(1, 60), 1000), p2 = q.get('2', slow(2, 60), 1000);
  let full = false; try { await q.get('3', slow(3), 1000); } catch (e) { full = e instanceof QueueFull; }
  check(T, 'cache: a full queue answers at once (fallback)', full);
  await Promise.all([p1, p2]);
  const d = new RenderCache();
  let late = false; try { await d.get('x', slow(9, 80), 10); } catch (e) { late = e instanceof Deadline; }
  await new Promise((r) => setTimeout(r, 120));
  check(T, 'cache: past the deadline → fallback, the render still fills the cache', late && d.peek('x')?.v === 9);
  // stale-while-revalidate (sites #641): a newer data version serves the older page at once and renders once behind it
  const sw = new RenderCache();
  const kv = (version) => cacheKey({ page: 'list', search: '', set: 'all', version, day: 'd', theo: 't', mode: 'demo' });
  await sw.get(kv('v1'), slow(1, 5), 1000);
  renders = 0;
  const [s1, s2] = await Promise.all([sw.get(kv('v2'), slow(2, 40), 1000), sw.get(kv('v2'), slow(3, 40), 1000)]);
  check(T, 'cache: a new data version answers with the stale page at once', s1.v === 1 && s2.v === 1 && sw.stats.stale === 2);
  await new Promise((r) => setTimeout(r, 80));
  check(T, 'cache: … and renders the page once in the background, which replaces the old one', renders === 1 && sw.peek(kv('v2'))?.v === 2 && !sw.peek(kv('v1')) && sw.stats.entries === 1);
  const dayKey = cacheKey({ page: 'list', search: '', set: 'all', version: 'v2', day: 'e', theo: 't', mode: 'demo' });
  const nd = await sw.get(dayKey, slow(4, 5), 1000);
  check(T, 'cache: a new day is never served a stale page (the catalogue date is printed)', nd.v === 4);
  const failed = new RenderCache();
  await failed.get(kv('v1'), async () => ({ v: 'failed', size: 1 }), 1000);
  const fr = await failed.get(kv('v2'), slow(5, 5), 1000, (v) => v.v !== 'failed');
  check(T, 'cache: a failed entry is not served stale', fr.v === 5);
  // background renders wait behind requests
  const pr = new RenderCache();
  const order = [];
  const job = (n, ms = 15) => async () => { order.push(n); await new Promise((r) => setTimeout(r, ms)); return { v: n, size: 1 }; };
  const first = pr.get('a', job('a'), 1000);
  pr.background('bg1', job('bg1')); pr.background('bg2', job('bg2'));
  const second = pr.get('b', job('b'), 1000);
  await Promise.all([first, second]); await new Promise((r) => setTimeout(r, 60));
  check(T, 'cache: background renders run after the waiting requests', order.join(',') === 'a,b,bg1,bg2', order.join(','));
  check(T, 'cache: background never renders a key twice', pr.background('bg1', job('x')) === true && pr.stats.backgroundRenders === 2);

  // The renderer on Theo's own demo data
  const { readFile } = await import('node:fs/promises');
  const data = async (rel) => { try { return { status: 200, body: await readFile(join('theo/data', rel)) }; } catch { return { status: 404, body: 'Not found' }; } };
  const tpl = (p) => readFileSync(join('theo', p), 'utf8');
  const src = (p) => { const h = tpl(p); const i = h.search(/<head[^>]*>/i), e = h.indexOf('>', i) + 1; return h.slice(0, e) + '\n  <script src="/_rw/bridge.js"></script>' + h.slice(e); };
  const now = new Date(FIXED_TIME);
  const r = (page, search = '', o = {}) => renderPage({ page, search, template: tpl(page), source: src(page), data, timeoutMs: 5000, now, ...o });
  const demoId = JSON.parse(readFileSync('theo/data/listings.json', 'utf8')).listings.find((l) => existsSync(`theo/data/property/${l.id}.json`)).id;
  const a = await r('property.html', `?id=${demoId}`);
  check(T, 'render: property drawn (title and JSON-LD)', /<h1[^>]*>[^<]{3,}/.test(a.html) && a.html.includes('data-rw-ssr') && a.html.includes('application/ld+json'));
  check(T, 'render: script tags and order = template', JSON.stringify(scriptOrder(a.html)) === JSON.stringify(scriptOrder(tpl('property.html'))), scriptOrder(a.html).join(','));
  check(T, 'render: no per-request tag inside', !a.html.includes('/_rw/bridge.js') && !a.html.includes('window.RWLive'));
  check(T, 'render: <html data-rw-ssr>', /<html[^>]* data-rw-ssr/.test(a.html));
  check(T, 'render: added head tags before his first script', a.html.indexOf('rel="canonical"') < a.html.indexOf('<script src="rw-route.js"'));
  // sites #652, #656: the first paint waits until <main> is parsed (its last element with an id, or the element
  // right after it), so no block at the top is drawn half-built and then moved by the parser
  const { paintHoldTarget } = await import('../src/lib/ssr/renderer.ts');
  const { JSDOM } = await import('jsdom');
  const held = (html) => /<head[\s\S]*<link rel="expect" href="#([\w-]+)" blocking="render">[\s\S]*<\/head>/.exec(html)?.[1] ?? null;
  const pages = { home: await r('mix.html'), company: await r('company.html'), prices: await r('prices.html'), property: a };
  for (const [name, p] of Object.entries(pages)) {
    const doc = new JSDOM(p.html).window.document;
    const t = held(p.html), el = t && doc.getElementById(t), main = doc.querySelector('main');
    const ids = main ? [...main.querySelectorAll('[id]')] : [];
    const top = main && [...main.children].find((c) => c.tagName !== 'NAV');   // the block under the crumbs
    check(T, `render: ${name} holds the first paint until <main> is parsed (#${t})`, !!el && (p.html.split(`id="${t}"`).length === 2)
      && (el === main.nextElementSibling || el === ids.at(-1)) && !!top && !!(top.compareDocumentPosition(el) & 4) && !top.contains(el));
  }
  check(T, 'render: home holds past its centred hero and #best (#652)', pages.home.html.indexOf(`id="${held(pages.home.html)}"`) > pages.home.html.indexOf('id="best"', pages.home.html.indexOf('<body')));
  const pick = (body) => paintHoldTarget(new JSDOM(`<!DOCTYPE html><body>${body}</body>`).window.document);
  check(T, 'paint hold: no <main>, no hold', pick('<div id="a"></div>') === null);
  check(T, 'paint hold: the element right after <main> when it has an id', pick('<main><p id="a"></p></main><footer id="f"></footer><script src="x.js"></script>') === 'f');
  check(T, 'paint hold: else the last element with an id inside <main>', pick('<main><section id="a"><p id="b"></p></section><p>tail</p></main><div class="foot"></div>') === 'b');
  check(T, 'paint hold: a script after <main> is not a target', pick('<main><p id="a"></p></main><script id="s" src="x.js"></script>') === 'a');
  check(T, 'paint hold: never past an external script in <main>', pick('<main><p id="a"></p><script src="x.js"></script><p id="b"></p></main><div id="f"></div>') === 'a');
  check(T, 'paint hold: an async script in <main> does not stop it', pick('<main><p id="a"></p><script async src="x.js"></script><p id="b"></p></main>') === 'b');
  check(T, 'paint hold: a duplicated or unusual id is skipped', pick('<main><p id="a"></p><p id="b"></p><i id="b"></i><p id="c d"></p></main>') === 'a');
  const b = await r('property.html', `?id=${demoId}`);
  check(T, 'render: deterministic with a fixed clock', a.html === b.html);
  const en = await r('property.html', `?id=${demoId}&lang=en`);
  check(T, 'render: English through i18n.js (document.write of the dictionary)', /<html[^>]* lang="en"/.test(en.html) && !/>\s*Ακίνητα\s*</.test(en.html.slice(en.html.indexOf('<body'))));
  const nf = await r('property.html', '?id=99999999');
  check(T, 'render: Theo\'s not-found state is flagged', nf.notFound === true);
  check(T, 'render: a normal page is not flagged', a.notFound === false && a.robots === null);
  check(T, 'render: a property not-found state is served from the server, noindex', nf.html.includes('data-rw-ssr') && !nf.asToday && /noindex/.test(nf.robots || ''));
  const anf = await r('area.html', '?a=no-such-area');
  check(T, 'render: an area not-found state cannot run on its own result → his page', anf.notFound === true && anf.asToday === true && anf.html === '');
  // exists.ts on Theo's demo data (demo mode: no listing set, his data/property files)
  const { exists } = await import('../src/lib/ssr/exists.ts');
  const qs = (s) => new URLSearchParams(s);
  const area0 = JSON.parse(readFileSync('theo/data/areas.json', 'utf8'))[0].slug;
  const blogEl = JSON.parse(readFileSync('theo/data/blog.json', 'utf8')), blogEn = JSON.parse(readFileSync('theo/data/en/blog.json', 'utf8'));
  const elOnly = blogEl.articles.find((x) => !blogEn.articles.some((y) => y.slug === x.slug));
  const enOnly = blogEn.articles.find((x) => !blogEl.articles.some((y) => y.slug === x.slug));
  const verdicts = [
    ['property', `id=${demoId}`, 'yes'], ['property', 'id=99999999', 'no'], ['property', '', 'unknown'], ['property', 'id=abc', 'unknown'],
    ['area', `a=${area0}`, 'yes'], ['area', 'a=no-such-area', 'no'], ['area', '', 'unknown'],
    ['article', `a=${blogEl.articles[0].slug}`, 'yes'], ['article', 'a=no-such-article', 'no'], ['article', 'a=no-such-article&lang=en', 'no'],
    ...(elOnly ? [['article', `a=${elOnly.slug}&lang=en`, 'yes']] : []), ...(enOnly ? [['article', `a=${enOnly.slug}`, 'no'], ['article', `a=${enOnly.slug}&lang=en`, 'yes']] : []),
    ['blog', '', 'yes'], ['blog', `cat=${Object.keys(blogEl.cats)[0]}`, 'yes'], ['blog', 'cat=no-such-category', 'no'],
    ['seo', 'k=polisi&p=thessaloniki', 'unknown'], ['list', 'page=2', 'yes'], ['mix', '', 'yes'],
  ];
  for (const [p, s, want] of verdicts) { const got = await exists(p, qs(s), null, async () => null); check(T, `exists: ${p}?${s} → ${want}`, got === want, got); }
  const lst = await r('list.html', '?mode=rent');
  check(T, 'render: list page with cards', (lst.html.match(/href="(property\.html\?id=|https:\/\/rewize\.com\/akinito\/)\d+/g) || []).length >= 10);
  // page 2: list.js builds the title from the page's starting title; the browser must add « · σελίδα 2» once
  const pg2 = await r('list.html', '?page=2');
  const t2 = /<title>([^<]*)<\/title>/.exec(pg2.html)?.[1] ?? '';
  check(T, 'render: page-2 title once, and restored for the browser', (t2.match(/σελίδα 2/g) || []).length === 1 && /<\/title>\s*<script data-rw-ssr="title">document\.title=/.test(pg2.html), t2);
  check(T, 'render: no title restore where the title is idempotent', !a.html.includes('data-rw-ssr="title"'));
  // black-friday.js throws inside a .then when run on its own result: an unhandled rejection fails the render
  let rej = ''; try { await r('black-friday.html'); } catch (e) { rej = e instanceof RenderError && e.reason === 'error' ? e.message : ''; }
  check(T, 'render: an unhandled rejection of his is an error', /unhandled rejection/.test(rej), rej.slice(0, 160));
  let to = false; try { await r('list.html', '', { timeoutMs: 1 }); } catch (e) { to = e instanceof RenderError && e.reason === 'timeout'; }
  check(T, 'render: timeout → RenderError timeout', to);
  // the render worker (sites #641): the same page as in this thread, replaced after maxRenders
  const { RenderPool, workerFile } = await import('../src/lib/ssr/pool.ts');
  const wf = workerFile();
  check(T, 'worker: dist/server/ssr-worker.mjs is built', !!wf);
  if (wf) {
    const pool = new RenderPool(wf, { maxRenders: 2 });
    const opts = (page, search = '') => ({ page, search, template: tpl(page), source: src(page), data, timeoutMs: 5000, now, tag: 'demo' });
    const w1 = await pool.render(opts('property.html', `?id=${demoId}`));
    check(T, 'worker: renders the same page as the server thread', w1.html === a.html);
    const w2 = await pool.render(opts('list.html', '?mode=rent'));
    check(T, 'worker: a second page from the data it kept', w2.html === lst.html);
    const w3 = await pool.render(opts('property.html', '?id=99999999'));
    check(T, 'worker: replaced after maxRenders, and the new one works', pool.stats.started === 2 && pool.stats.recycled === 1 && w3.notFound === true);
    check(T, 'worker: the replacement says it is ready (ssr.ts waits for it while the budget allows)', (await pool.whenReady(10000)) === true && pool.ready === true);
    let wt = false; try { await pool.render({ ...opts('list.html'), timeoutMs: 1 }); } catch (e) { wt = e instanceof RenderError && e.reason === 'timeout'; }
    check(T, 'worker: a render past its budget → RenderError timeout', wt);
    await pool.close();
  }
  console.log(`unit: ${results.unit?.ok ?? 0} ok, ${results.unit?.bad ?? 0} failed (property ${a.ms} ms, list ${lst.ms} ms)`);
}
