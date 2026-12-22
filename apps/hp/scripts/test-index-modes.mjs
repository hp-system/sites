// Safety test T-A01 (readiness audit S8, sites#606, #154): the two modes never mix.
//   · Production (SITE_ENV=production): verify-seo.mjs --mode=production — robots, sitemap, and EVERY sitemap URL
//     answers 200, canonical = loc, `index, follow`, no X-Robots-Tag. The sitemap is the list of indexable pages,
//     so «no indexable page carries noindex» is checked on all of them.
//   · Preview (SITE_ENV=preview): verify-seo.mjs --mode=preview, then the SAME URLs (taken from the production
//     sitemap) each carry `noindex` in the meta tag AND in X-Robots-Tag — also when the request claims the
//     production host.
// Starts the stub CRM and the BUILT site. Ports: HP_TEST_SITE_PORT (4331), HP_TEST_STUB_PORT (4339).
// Usage (from apps/hp, after `pnpm build`): node scripts/test-index-modes.mjs   → exit 1 on any FAIL.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startStub, assertSitePortFree } from './stub-api.mjs';

const PORT = Number(process.env.HP_TEST_SITE_PORT || 4331), STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`, PROD = 'www.halkidikiproperties.com', ORIGIN = `https://${PROD}`;
const VERIFY = fileURLToPath(new URL('./verify-seo.mjs', import.meta.url));
await assertSitePortFree(PORT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

const stub = await startStub({ port: STUB, n: 40, variety: true });
let site = null;
const startSite = async (env) => {
  site = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), EALIDA_API: stub.base, ...env }, stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { await fetch(SITE + '/robots.txt'); break; } catch { await sleep(250); } }
  // the property set is pulled in the background at start: wait until the sitemap (production) or a list has it
  for (let i = 0; i < 40; i++) {
    const r = await fetch(SITE + '/en/properties', { headers: { 'x-forwarded-host': PROD } });
    if (/\/en\/property\/\w/.test(await r.text())) return;
    await sleep(500);
  }
};
const stopSite = async () => { if (!site) return; const s = site; site = null; s.kill(); await new Promise((r) => s.once('exit', r)); };
const verify = (mode) => {
  const r = spawnSync(process.execPath, [VERIFY, SITE, `--mode=${mode}`], { encoding: 'utf8' });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const bad = out.split('\n').filter((l) => /✗/.test(l));
  return { ok: r.status === 0, bad, tail: out.trim().split('\n').slice(-1)[0] };
};

let paths = [];
try {
  // ── production ──
  await startSite({ SITE_ENV: 'production', PUBLIC_ORIGIN: ORIGIN });
  const xml = await (await fetch(SITE + '/sitemap.xml')).text();
  paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(ORIGIN, '') || '/');
  check('production: the sitemap lists pages of every kind', paths.length > 100 && paths.some((p) => /\/property\//.test(p)) && paths.includes('/en/properties'),
    `${paths.length} URLs`);
  // S6 / decision D8 (D-20261106-SS-1, «ОК»): page N of an indexable list is indexed with its own canonical; any other
  // parameter makes the page `noindex, follow` with the canonical of page 1.
  const robotsOf = async (u) => {
    const h = await (await fetch(SITE + encodeURI(u), { headers: { 'x-forwarded-host': PROD } })).text();
    return { robots: (h.match(/<meta name="robots" content="([^"]+)"/) ?? [])[1] ?? '', canon: decodeURI((h.match(/<link rel="canonical" href="([^"]+)"/) ?? [])[1] ?? '') };
  };
  for (const u of ['/en/properties?page=2', '/ακινητα?page=2', '/ru/nedvizhimost?page=2']) {
    const x = await robotsOf(u);
    check(`production D8: ${u} is index, follow and self-canonical`, /^index, follow/.test(x.robots) && x.canon === ORIGIN + u, `${x.robots} · ${x.canon}`);
  }
  const srt = await robotsOf('/en/properties?page=2&sort=price');
  check('production: page 2 with a sort is noindex, follow, canonical = page 1', srt.robots === 'noindex, follow' && srt.canon === `${ORIGIN}/en/properties`, `${srt.robots} · ${srt.canon}`);
  const p = verify('production');
  check('production: every sitemap URL answers 200, canonical = loc, index, no X-Robots-Tag (verify-seo)', p.ok, p.bad.slice(0, 5).join(' | ') || p.tail);
  await stopSite();

  // ── preview ──
  await startSite({ SITE_ENV: 'preview', PUBLIC_ORIGIN: 'https://hp.rewize.app' });
  const v = verify('preview');
  check('preview: robots, sitemap 404, X-Robots-Tag everywhere (verify-seo)', v.ok, v.bad.slice(0, 5).join(' | ') || v.tail);
  const leaks = [];
  for (const path of paths) {
    for (const host of [undefined, PROD]) {
      const r = await fetch(SITE + path, { redirect: 'manual', headers: host ? { 'x-forwarded-host': host } : {} });
      const html = r.status === 200 ? await r.text() : '';
      const meta = /<meta name="robots" content="noindex/.test(html);
      const head = /noindex/.test(r.headers.get('x-robots-tag') ?? '');
      if (r.status !== 200 || !meta || !head) leaks.push(`${decodeURI(path)}${host ? ' (prod host)' : ''} → ${r.status} meta=${meta} header=${head}`);
    }
  }
  check(`preview: all ${paths.length} indexable URLs carry noindex (meta + header), also claiming the production host`,
    paths.length > 0 && leaks.length === 0, leaks.slice(0, 5).join(' | ') || 'none indexable');
} finally {
  await stopSite();
  stub.server.close();
}
console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
