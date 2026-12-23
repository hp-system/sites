// Two small server fixes (sites #620):
//   1. a JSON body of `null` (or a number) to a form endpoint gets the normal validation answer, never a 500;
//   2. a 404 path with Latin capitals 301s to its lower-case form without encoding a %XX escape twice
//      (`/X%3F` → `/x%3F`, was `/x%253f`).
// Ports: HP_TEST_SITE_PORT (4331) and HP_TEST_STUB_PORT (4339). Usage (from apps/hp, after `pnpm build`):
//   node scripts/test-null-body.mjs   → exit 1 on any FAIL.
import { spawn } from 'node:child_process';
import { startStub } from './stub-api.mjs';

const PORT = process.env.HP_TEST_SITE_PORT || '4331', STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

const stub = await startStub({ port: STUB, n: 10 });
const site = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT, EALIDA_API: stub.base, SITE_ENV: 'preview' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
site.stdout.on('data', () => {}); site.stderr.on('data', () => {});
try {
  for (let i = 0; i < 80; i++) { try { await fetch(SITE + '/robots.txt'); break; } catch { await sleep(250); } }
  const endpoints = ['/api/inquiry', '/api/callback', '/api/auth/request', '/api/auth/verify', '/api/auth/complete',
    '/api/panel/favorite', '/api/panel/request', '/api/panel/searches', '/api/panel/submit'];
  for (const ep of endpoints) {
    for (const body of ['null', '42', '"x"']) {
      const r = await fetch(SITE + ep, { method: 'POST', redirect: 'manual',
        headers: { 'content-type': 'application/json', origin: SITE, cookie: 'member_token=stub-token' }, body });
      const t = await r.text();
      check(`POST ${ep} body ${body} → a JSON answer, not a crash`, r.status < 500 && /json/.test(r.headers.get('content-type') ?? ''), `${r.status} ${t.slice(0, 80)}`);
    }
  }
  const sent = (await (await fetch(`${stub.base.replace(/\/api$/, '')}/__captured`)).json()).filter((c) => /inquiry|callback|request-code|verify-code/.test(c.path));
  check('nothing reached the CRM from those bodies', sent.length === 0, `${sent.length} posts`);

  for (const [from, to] of [['/X%3F', '/x%3F'], ['/EN/NO-SUCH%2Fpage', '/en/no-such%2Fpage'], ['/EN/%CE%B1%CE%B2', '/en/%CE%B1%CE%B2'], ['/EN/PROPERTIES', '/en/properties']]) {
    const r = await fetch(SITE + from, { redirect: 'manual' });
    check(`404 ${from} → 301 ${to}`, r.status === 301 && r.headers.get('location') === to, `${r.status} ${r.headers.get('location')}`);
  }
  const lo = await fetch(SITE + '/x%3F', { redirect: 'manual' });
  check('lower-case 404 /x%3F stays 404 (no loop)', lo.status === 404, String(lo.status));
} finally {
  site.kill(); stub.server.close();
}
console.log(fails ? `\n${fails} FAIL` : '\nall OK');
process.exit(fails ? 1 : 0);
