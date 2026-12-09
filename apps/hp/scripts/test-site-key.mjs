// sites#490 (REQ-008 S1): with SITE_KEY set every call the site makes to the CRM carries
// `x-site-key`; without it none does; the key never appears in a page. A recording proxy sits
// between the built site and the stub CRM and keeps the headers of every request.
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { startStub } from './stub-api.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };
const stub = await startStub({ port: 4346, n: 20 });
const seen = [];
const proxy = createServer((req, res) => {
  seen.push({ path: req.url, key: req.headers['x-site-key'] });
  const up = request({ host: '127.0.0.1', port: 4346, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  req.pipe(up);
}).listen(4347);

async function run(env, port) {
  seen.length = 0;
  const site = spawn(process.execPath, ['dist/server/entry.mjs'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), EALIDA_API: 'http://127.0.0.1:4347/api', SITE_ENV: 'preview', ...env }, stdio: 'ignore' });
  const S = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) { try { await fetch(S + '/robots.txt'); break; } catch { await sleep(250); } }
  await fetch(`${S}/en/properties`); await sleep(2500);
  const html = await (await fetch(`${S}/en/properties`)).text();
  await fetch(`${S}/api/auth/request`, { method: 'POST', headers: { 'content-type': 'application/json', origin: S }, body: JSON.stringify({ identifier: 'a@example.com', lang: 'en' }) });
  await sleep(300);
  site.kill(); await sleep(500);
  return { calls: [...seen], html };
}

const on = await run({ SITE_KEY: 'test-site-key-1' }, 4348);
check('key set: CRM was called', on.calls.length > 0, `${on.calls.length} calls`);
const miss = on.calls.filter((c) => c.key !== 'test-site-key-1');
check('key set: every CRM call carries it', !miss.length, miss.map((c) => c.path).slice(0, 5).join(', ') || 'all');
check('key set: a sign-in call carries it', on.calls.some((c) => c.path.includes('member/request-code') && c.key), on.calls.filter((c) => c.path.includes('member')).map((c) => c.path).join(','));
check('the key is not in the page', !on.html.includes('test-site-key-1'), 'html clean');
const off = await run({}, 4349);
check('key unset: no call carries a key', off.calls.length > 0 && off.calls.every((c) => !c.key), `${off.calls.length} calls`);

proxy.close(); stub.server?.close?.(); stub.close?.();
console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
