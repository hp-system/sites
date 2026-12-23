// A property published after the site last read its set opens (200), not 410 (sites #618):
//   1. warm set → a property the CRM adds afterwards → 200 (the CRM is asked for that one property);
//   2. the CRM says «not found» → 410 (public cache, as before);
//   3. the CRM fails on that lookup → 503, Retry-After: 120, Cache-Control: no-store.
// Ports: HP_TEST_SITE_PORT (4331) and HP_TEST_STUB_PORT (4339). Usage (from apps/hp, after `pnpm build`):
//   node scripts/test-property-fresh.mjs   → exit 1 on any FAIL.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStub } from './stub-api.mjs';

const PORT = Number(process.env.HP_TEST_SITE_PORT || 4331), STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), 'hp-prop-fresh-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

const stub = await startStub({ port: STUB, n: 30 });
const site = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), EALIDA_API: stub.base, SITE_ENV: 'production',
    PUBLIC_ORIGIN: 'https://www.halkidikiproperties.com', LAST_DATA_FILE: join(dir, 'sets.json'), SITEMAP_LAST_FILE: join(dir, 'sitemap.json') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
site.stdout.on('data', () => {}); site.stderr.on('data', () => {});
const get = async (p) => { const r = await fetch(SITE + p, { redirect: 'manual' }); await r.text(); return { s: r.status, cc: r.headers.get('cache-control'), ra: r.headers.get('retry-after') }; };
try {
  for (let i = 0; i < 80; i++) { try { await fetch(SITE + '/robots.txt'); break; } catch { await sleep(250); } }
  let r;
  for (let i = 0; i < 40; i++) { r = await get('/en/property/10005'); if (r.s === 200) break; await sleep(500); }
  check('0. warm: a property in the set → 200', r.s === 200, String(r.s));
  // published in the CRM after the site read its set
  stub.items.push({ ...stub.items[5], id: '00000000-0000-4000-8000-000000019999', title: 'Just published',
    attributes: { ...stub.items[5].attributes, onsea_id: '19999' } });
  r = await get('/en/property/19999');
  check('1. just published (not in the set yet) → 200', r.s === 200, `${r.s} ${r.cc}`);
  r = await get('/en/property/18888');
  check('2. the CRM says not found → 410, public cache', r.s === 410 && /^public/.test(r.cc ?? ''), `${r.s} ${r.cc}`);
  stub.ctl.single = 'error';
  r = await get('/en/property/18887');
  check('3. the CRM fails on the lookup → 503, Retry-After 120, no-store', r.s === 503 && r.ra === '120' && r.cc === 'no-store', `${r.s} ra=${r.ra} cc=${r.cc}`);
  r = await get('/en/property/10005');
  check('3. …a property in the set still opens', r.s === 200, String(r.s));
} finally {
  site.kill(); stub.server.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAIL` : '\nall OK');
process.exit(fails ? 1 : 0);
