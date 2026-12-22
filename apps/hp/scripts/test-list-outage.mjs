// A property list with no data answers 503, never 200 + noindex (sites #616), and a 503 is never cached (#8).
//   1. stub up → /en/properties 200, public cache;
//   2. no CRM at all (nothing listens), site started cold → /en/properties and a themed list 503, Retry-After: 120,
//      Cache-Control: no-store; the property page's 503 is no-store too;
//   3. the CRM answers with 0 properties (really empty) → 200 as today (its own noindex rule).
// Ports: HP_TEST_SITE_PORT (4331) and HP_TEST_STUB_PORT (4339). Usage (from apps/hp, after `pnpm build`):
//   node scripts/test-list-outage.mjs   → exit 1 on any FAIL.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStub } from './stub-api.mjs';

const PORT = Number(process.env.HP_TEST_SITE_PORT || 4331), STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), 'hp-list-outage-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

let site;
const startSite = async (api) => {
  site = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), EALIDA_API: api, SITE_ENV: 'production',
      PUBLIC_ORIGIN: 'https://www.halkidikiproperties.com', LAST_DATA_FILE: join(dir, 'sets.json'), SITEMAP_LAST_FILE: join(dir, 'sitemap.json') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  site.stdout.on('data', () => {}); site.stderr.on('data', () => {});
  for (let i = 0; i < 80; i++) { try { await fetch(SITE + '/robots.txt'); return; } catch { await sleep(250); } }
  throw new Error('site did not start');
};
const stopSite = async () => { if (!site) return; const s = site; site = null; s.kill(); await new Promise((r) => s.once('exit', r)); };
const get = async (p) => { const r = await fetch(SITE + p); const h = await r.text(); return { s: r.status, cc: r.headers.get('cache-control'), ra: r.headers.get('retry-after'), h }; };
const robots = (h) => (h.match(/<meta name="robots" content="([^"]*)"/) ?? [, 'none'])[1];

try {
  // 1. data
  let stub = await startStub({ port: STUB, n: 30 });
  await startSite(stub.base);
  let r;
  for (let i = 0; i < 40; i++) { r = await get('/en/properties'); if (r.s === 200) break; await sleep(500); }
  check('1. stub up: list 200, public cache', r.s === 200 && /^public/.test(r.cc ?? ''), `${r.s} ${r.cc}`);
  await stopSite(); stub.server.closeAllConnections?.(); await new Promise((x) => stub.server.close(x));

  // 2. no data at all
  await startSite(`http://127.0.0.1:${STUB}/api`);
  for (const p of ['/en/properties', '/en/properties/kassandra', '/ακινητα']) {
    r = await get(p);
    check(`2. no CRM: ${p} → 503, Retry-After 120, no-store`, r.s === 503 && r.ra === '120' && r.cc === 'no-store', `${r.s} ra=${r.ra} cc=${r.cc}`);
  }
  r = await get('/en/property/10001');
  check('2. no CRM: property page 503 is no-store too', r.s === 503 && r.ra === '120' && r.cc === 'no-store', `${r.s} ra=${r.ra} cc=${r.cc}`);
  r = await get('/en/no-such-page-xyz');
  check('2. no CRM: an unknown page stays 404', r.s === 404, String(r.s));
  await stopSite();

  // 3. really empty
  stub = await startStub({ port: STUB, n: 0 });
  await startSite(stub.base);
  r = await get('/en/properties');
  for (let i = 0; i < 10 && r.s !== 200; i++) { await sleep(500); r = await get('/en/properties'); }
  check('3. CRM answers, 0 properties: list 200 (as today)', r.s === 200 && /^public/.test(r.cc ?? ''), `${r.s} ${r.cc} robots=${robots(r.h)}`);
  await stopSite(); stub.server.close();
} finally {
  await stopSite();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAIL` : '\nall OK');
process.exit(fails ? 1 : 0);
