// The sign-in return target (`?next=`) stays on our site and is ASCII (lib/safe-next.ts).
// 1. unit: safeNext() on hostile and non-ASCII values;
// 2. the built site: a signed-in member opening /en/login?next=… gets 302 to a same-origin, encoded path —
//    never `/\evil.com` (open redirect), never a 500 for a Greek or Cyrillic `next`.
// Ports: HP_TEST_SITE_PORT (4331) and HP_TEST_STUB_PORT (4339). Usage (from apps/hp, after `pnpm build`):
//   node --experimental-strip-types scripts/test-safe-next.mjs   → exit 1 on any FAIL.
import { spawn } from 'node:child_process';
import { startStub } from './stub-api.mjs';
import { safeNext } from '../src/lib/safe-next.ts';

const PORT = process.env.HP_TEST_SITE_PORT || '4331', STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`, O = 'https://www.halkidikiproperties.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

// 1. unit
for (const bad of ['/\\evil.com', '//evil.com', '/\\/evil.com', '\\\\evil.com', 'https://evil.com/x', 'javascript:alert(1)', 'evil.com', '', null, '/\t/evil.com']) {
  const v = safeNext(bad, O);
  check(`rejects ${JSON.stringify(bad)}`, v === null, String(v));
}
for (const [inp, want] of [
  ['/en/panel/favorites', '/en/panel/favorites'],
  ['/en/properties?page=2&sort=new', '/en/properties?page=2&sort=new'],
  ['/ακινητα', '/%CE%B1%CE%BA%CE%B9%CE%BD%CE%B7%CF%84%CE%B1'],
  ['/bg/имоти?x=я', '/bg/%D0%B8%D0%BC%D0%BE%D1%82%D0%B8?x=%D1%8F'],
  ['/en/x#frag', '/en/x'],
]) {
  const v = safeNext(inp, O);
  check(`keeps ${inp}`, v === want, String(v));
  check(`${inp} → ASCII`, v !== null && /^[\x21-\x7e]+$/.test(v), String(v));
}

// 2. the built site
const stub = await startStub({ port: STUB, n: 10 });
const site = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT, EALIDA_API: stub.base, SITE_ENV: 'preview' },
});
for (let i = 0; i < 80; i++) { try { await fetch(SITE + '/robots.txt'); break; } catch { await sleep(250); } }
const login = (next) => fetch(`${SITE}/en/login?next=${encodeURIComponent(next)}`, { redirect: 'manual', headers: { cookie: 'member_token=stub-token' } });
try {
  for (const next of ['/\\evil.com', '//evil.com', 'https://evil.com']) {
    const r = await login(next);
    check(`member /en/login?next=${next} → the panel`, r.status === 302 && r.headers.get('location') === '/en/panel', `${r.status} ${r.headers.get('location')}`);
  }
  const g = await login('/ακινητα');
  check('member, Greek next → 302 encoded', g.status === 302 && g.headers.get('location') === '/%CE%B1%CE%BA%CE%B9%CE%BD%CE%B7%CF%84%CE%B1', `${g.status} ${g.headers.get('location')}`);
  const c = await login('/bg/имоти');
  check('member, Cyrillic next → 302 encoded', c.status === 302 && c.headers.get('location') === '/bg/%D0%B8%D0%BC%D0%BE%D1%82%D0%B8', `${c.status} ${c.headers.get('location')}`);
  const ok = await login('/en/property/10008');
  check('member, own path → kept', ok.status === 302 && ok.headers.get('location') === '/en/property/10008', `${ok.status} ${ok.headers.get('location')}`);
  // a guest: the sign-in window carries only a same-origin target
  const h = await (await fetch(`${SITE}/en/login?next=${encodeURIComponent('/\\evil.com')}`)).text();
  check('guest, hostile next → data-next="/"', /data-next="\/"/.test(h), (h.match(/data-next="[^"]*"/) ?? ['none'])[0]);
} finally {
  site.kill(); stub.server.close();
}
console.log(fails ? `\n${fails} FAIL` : '\nall OK');
process.exit(fails ? 1 : 0);
