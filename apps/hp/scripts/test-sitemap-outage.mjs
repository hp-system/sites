// B3 (sites#578, #154): a CRM outage never shrinks the sitemap. Starts the stub CRM and the BUILT site in production
// mode, then kills the stub mid-run:
//   1. stub up → the sitemap lists every stub property;
//   2. stub killed, same site → the same list (memory);
//   3. stub still down, site restarted → the same list (the last good file on the volume);
//   4. stub down, site restarted, no last good file → 503, Retry-After, Cache-Control: no-store (never 200 + 0).
//   5. stub back (site restarted: the stub's own guard wants 4331 free) → 200 with every property again.
// Ports: HP_TEST_SITE_PORT (4331) and HP_TEST_STUB_PORT (4339). Usage (from apps/hp, after `pnpm build`):
//   node scripts/test-sitemap-outage.mjs   → exit 1 on any FAIL.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStub, assertSitePortFree } from './stub-api.mjs';

const PORT = Number(process.env.HP_TEST_SITE_PORT || 4331), STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`, N = 45;
await assertSitePortFree(PORT);
const dir = mkdtempSync(join(tmpdir(), 'hp-sitemap-last-'));
const LAST = join(dir, 'last', 'hp-sitemap-properties.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

let stub = await startStub({ port: STUB, n: N });
const stubBase = stub.base;
const stopStub = async () => { stub.server.closeAllConnections?.(); await new Promise((r) => stub.server.close(r)); stub = null; };

let site;
const startSite = async () => {
  site = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), EALIDA_API: stubBase, SITE_ENV: 'production',
      PUBLIC_ORIGIN: 'https://www.halkidikiproperties.com', SITEMAP_LAST_FILE: LAST, LAST_DATA_FILE: join(dir, 'last', 'sets.json') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  site.stdout.on('data', () => {}); site.stderr.on('data', () => {});
  for (let i = 0; i < 60; i++) { try { await fetch(SITE + '/robots.txt'); return; } catch { await sleep(250); } }
  throw new Error('site did not start');
};
const stopSite = async () => { if (!site) return; const s = site; site = null; s.kill(); await new Promise((r) => s.once('exit', r)); };

/** The sitemap: status, headers, and how many distinct properties it lists (one id across 9 languages). */
const sitemap = async () => {
  const r = await fetch(SITE + '/sitemap.xml');
  const body = await r.text();
  const ids = new Set([...body.matchAll(/<loc>[^<]*\/(?:[^/<]+)\/((?:HP-)?\d+)<\/loc>/g)].map((m) => m[1]));
  return { status: r.status, cc: r.headers.get('cache-control'), ra: r.headers.get('retry-after'), ids: ids.size, body };
};
/** Waits for the first full sitemap (the site pulls the stub in the background at start). */
const firstFull = async (tries = 40) => {
  let s;
  for (let i = 0; i < tries; i++) { s = await sitemap(); if (s.status === 200 && s.ids >= N - 5) return s; await sleep(500); }
  return s;
};

try {
  await startSite();
  const s1 = await firstFull();
  const full = s1.ids;
  check('1. stub up: the sitemap lists the properties', s1.status === 200 && full > 0, `${s1.status}, ${full} properties`);
  check('1. the last good list is written to the volume', existsSync(LAST), LAST);

  await stopStub();
  const s2 = await sitemap();
  check('2. stub killed mid-run: same properties', s2.status === 200 && s2.ids === full, `${s2.status}, ${s2.ids}/${full}`);

  await stopSite(); await startSite();
  const s3 = await sitemap();
  check('3. stub down, site restarted: same properties from the file', s3.status === 200 && s3.ids === full, `${s3.status}, ${s3.ids}/${full}`);
  check('3. the last good copy is kept at the edge 5 min only', /s-maxage=300\b/.test(s3.cc ?? ''), `Cache-Control: ${s3.cc}`);
  check('3. the facet and content pages are still there', /<loc>[^<]*\/en\/properties<\/loc>/.test(s3.body), 'list page in the sitemap');

  await stopSite(); rmSync(LAST, { force: true }); await startSite();
  const s4 = await sitemap();
  check('4. stub down, no last good copy: 503', s4.status === 503, `${s4.status}`);
  check('4. 503 carries Retry-After', /^\d+$/.test(s4.ra ?? ''), `Retry-After: ${s4.ra}`);
  check('4. 503 is not cacheable', s4.cc === 'no-store', `Cache-Control: ${s4.cc}`);
  check('4. never a 200 with 0 properties', !(s4.status === 200 && s4.ids === 0), `${s4.status}, ${s4.ids}`);

  // startStub refuses to start while a site answers on 4331 (its safety guard), so the site is restarted around it
  await stopSite();
  stub = await startStub({ port: STUB, n: N });
  await startSite();
  const s5 = await firstFull();
  check('5. stub back: every property again', s5.status === 200 && s5.ids === full, `${s5.status}, ${s5.ids}/${full}`);
  check('5. a full sitemap stays cacheable', /s-maxage=\d+/.test(s5.cc ?? ''), `Cache-Control: ${s5.cc}`);
} finally {
  await stopSite();
  if (stub) await stopStub();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
