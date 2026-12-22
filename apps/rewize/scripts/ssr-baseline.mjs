// ssr-baseline.mjs — the SSR oracle's baseline: today's client render of every matrix URL (sites #571, plan
// readiness-20261218-plan-rewize-ssr §5 phase 1). Starts the built server (dist/, flags off, CRM-shaped fixture), opens
// each URL in Chromium at 390×844 and 1280×800, for a Greek and a non-Greek visitor (D-20261221-SS-1 §2: the data routes
// pick the listing set from `cf-ipcountry`), and writes the facts to test-results/ssr-baseline/<run>/ (git-ignored).
//
//   node scripts/ssr-baseline.mjs [--quick] [--out <name>] [--workers 6] [--port 4471] [--base <url>]
//                                 [--countries gr,other] [--viewports phone,desktop] [--types property,seo] [--js off]
//   --base: an already running server (scripts/test-ssr.mjs runs the server render so); --js off: JavaScript disabled
//   node scripts/ssr-baseline.mjs --compare [<runA> <runB>]   (default: the two newest runs) → exit 1 on any difference
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMatrix, counts } from './ssr-matrix.mjs';
import { FIXED_TIME, SETTLE_MS, VIEWPORTS, findBrowser, launch, visibleText } from './lib/visible-text.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(APP, 'test-results/ssr-baseline');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const list = (n, d) => opt(n, d).split(',').filter(Boolean);
// Country variants: the header the data routes read (src/lib/dataroute.ts). Only the tests send it.
const COUNTRIES = { gr: { 'cf-ipcountry': 'GR' }, other: { 'cf-ipcountry': 'US' } };

if (flag('compare')) process.exit(compare());
process.exit(await baseline());

async function baseline() {
  const quick = flag('quick');
  const countries = list('countries', 'gr,other');
  const viewports = list('viewports', 'phone,desktop');
  const types = opt('types', '') ? new Set(list('types', '')) : null;
  const workers = Number(opt('workers', 6));
  const js = opt('js', 'on') !== 'off';
  for (const c of countries) if (!COUNTRIES[c]) throw new Error(`unknown country variant ${c}`);
  for (const v of viewports) if (!VIEWPORTS[v]) throw new Error(`unknown viewport ${v}`);
  const fixture = process.env.FIXTURE_DOCS || 'fixtures/crm-docs.json';
  const matrix = buildMatrix({ quick }).filter((e) => !types || types.has(e.type));
  const run = opt('out', `${quick ? 'quick' : 'full'}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}`);
  const dir = join(ROOT, run);
  mkdirSync(dir, { recursive: true });

  let srv = null, base = opt('base', '');
  if (!base) {
    if (!existsSync(join(APP, 'dist/server/entry.mjs'))) { console.error('dist/ missing: run `corepack pnpm build` first'); return 2; }
    const port = Number(opt('port', 4471));
    base = `http://127.0.0.1:${port}`;
    // Today's server, flags off: no SSR, no clean URLs, no live mode, no public DB; the CRM-shaped fixture.
    const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), SITE_ENV: 'preview', FIXTURE_DOCS: fixture };
    for (const k of Object.keys(env)) if (/^(RW_|PUBLIC_DB_|SITE_KEY$)/.test(k)) delete env[k];
    srv = spawn(process.execPath, ['dist/server/entry.mjs'], { cwd: APP, env, stdio: ['ignore', 'ignore', 'inherit'] });
    const stop = () => { try { srv.kill(); } catch {} };
    process.on('exit', stop);
    process.on('SIGINT', () => { stop(); process.exit(130); });
    for (let i = 0; ; i++) {
      try { if ((await fetch(base + '/healthz')).ok) break; } catch {}
      if (i > 100) { stop(); console.error('server did not start'); return 2; }
      await new Promise((r) => setTimeout(r, 200));
    }
    console.log(`server pid ${srv.pid} on ${base} (fixture ${fixture})`);
  }

  const browser = await launch();
  console.log(`browser: ${findBrowser() || "Playwright's Chromium"}; ${matrix.length} URLs × ${viewports.length} viewports × ${countries.length} countries, ${workers} workers → ${dir}`);
  const t0 = Date.now();
  const timings = {};  // type → [ms]
  const errorsSeen = {};  // error line → count
  try {
    for (const country of countries) {
      for (const vp of viewports) {
        const jobs = [...matrix];
        const res = new Map();
        let done = 0;
        const worker = async () => {
          for (let e = jobs.shift(); e; e = jobs.shift()) {
            const t = Date.now();
            let r;
            for (let attempt = 0; attempt < 3; attempt++) {
              r = await visibleText(browser, base, e.url, { viewport: vp, headers: COUNTRIES[country], js });
              // a navigation timeout or a harness failure (reset socket) is not the page's fault: run the page again
              if (!r.errors.some((x) => /^(goto|harness):/.test(x))) break;
            }
            (timings[e.type] ??= []).push(Date.now() - t);
            for (const x of r.errors) errorsSeen[`${e.type} · ${x}`] = (errorsSeen[`${e.type} · ${x}`] || 0) + 1;
            res.set(e.key, { key: e.key, url: e.url, ...r });
            if (++done % 100 === 0) process.stdout.write(`  ${country}/${vp}: ${done}/${matrix.length} (${Math.round((Date.now() - t0) / 1000)} s)\n`);
          }
        };
        await Promise.all(Array.from({ length: workers }, worker));
        const lines = matrix.map((e) => JSON.stringify(res.get(e.key)));
        writeFileSync(join(dir, `${country}.${vp}.ndjson`), lines.join('\n') + '\n');
        console.log(`${country}/${vp}: ${matrix.length} pages`);
      }
    }
  } finally {
    await browser.close();
    if (srv) srv.kill();
  }
  const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const meta = {
    run, quick, countries, viewports, fixture, js, base: opt('base', '') || null, fixedTime: FIXED_TIME, settleMs: SETTLE_MS,
    theoCommit: readFileSync(join(APP, 'THEO_COMMIT'), 'utf8').trim(),
    matrix: counts(matrix), urls: matrix.length, pages: matrix.length * viewports.length * countries.length,
    seconds: Math.round((Date.now() - t0) / 1000), workers,
    msPerPage: Object.fromEntries(Object.entries(timings).map(([t, xs]) => [t, { n: xs.length, p50: pct(xs, 0.5), p95: pct(xs, 0.95) }])),
    errors: Object.fromEntries(Object.entries(errorsSeen).sort()),
  };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');
  console.log(`done in ${meta.seconds} s: ${meta.pages} pages; ${Object.keys(meta.errors).length} distinct page errors (meta.json)`);
  for (const [k, n] of Object.entries(meta.errors)) console.log(`  ${n}× ${k}`);
  return 0;
}

function compare() {
  const runs = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'meta.json')))
    .sort((a, b) => statSync(join(ROOT, a, 'meta.json')).mtimeMs - statSync(join(ROOT, b, 'meta.json')).mtimeMs);
  const i = argv.indexOf('--compare');
  const [a, b] = argv[i + 1] && !argv[i + 1].startsWith('--') ? [argv[i + 1], argv[i + 2]] : runs.slice(-2);
  if (!a || !b) { console.error('need two runs in test-results/ssr-baseline/'); return 2; }
  console.log(`compare ${a} ↔ ${b}`);
  const files = (r) => readdirSync(join(ROOT, r)).filter((f) => f.endsWith('.ndjson'));
  const load = (r, f) => new Map(readFileSync(join(ROOT, r, f), 'utf8').split('\n').filter(Boolean).map((l) => { const o = JSON.parse(l); return [o.key, o]; }));
  const FIELDS = ['status', 'text', 'head', 'links', 'images', 'errors'];
  let diffs = 0, pages = 0;
  const byField = {};
  const shown = [];
  for (const f of files(a)) {
    if (!files(b).includes(f)) { console.log(`only in ${a}: ${f}`); diffs++; continue; }
    const A = load(a, f), B = load(b, f);
    for (const [k, x] of A) {
      const y = B.get(k);
      pages++;
      if (!y) { diffs++; (byField.missing ??= 0); byField.missing++; continue; }
      for (const fld of FIELDS) {
        if (JSON.stringify(x[fld]) === JSON.stringify(y[fld])) continue;
        diffs++;
        byField[fld] = (byField[fld] || 0) + 1;
        if (shown.length < 20) shown.push(`${f} ${k} [${fld}]\n${detail(fld, x[fld], y[fld])}`);
      }
    }
    for (const k of B.keys()) if (!A.has(k)) { diffs++; byField.extra = (byField.extra || 0) + 1; }
  }
  for (const f of files(b)) if (!files(a).includes(f)) { console.log(`only in ${b}: ${f}`); diffs++; }
  for (const s of shown) console.log(s);
  console.log(`${pages} pages compared, ${diffs} differences${diffs ? ' ' + JSON.stringify(byField) : ''}`);
  return diffs ? 1 : 0;
}

function detail(fld, x, y) {
  if (fld !== 'text') return `  - ${JSON.stringify(x).slice(0, 400)}\n  + ${JSON.stringify(y).slice(0, 400)}`;
  const X = x.split('\n'), Y = y.split('\n');
  const out = [];
  for (let i = 0; i < Math.max(X.length, Y.length) && out.length < 6; i++) if (X[i] !== Y[i]) out.push(`  line ${i + 1}\n  - ${X[i] ?? ''}\n  + ${Y[i] ?? ''}`);
  return out.join('\n');
}
