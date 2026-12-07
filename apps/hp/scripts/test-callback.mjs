// Call-me-back (#82, mockup approved by George 21/10/2026): the link next to the phone, the mobile
// Call sheet, /api/callback (phone check, honeypot, member, limit) and the visit form's lead address.
// Starts the stub API (127.0.0.1:4339) and the BUILT site (127.0.0.1:4331). Exit 1 on any FAIL.
// Usage (from apps/hp, after `pnpm build`): node scripts/test-callback.mjs
import { spawn } from 'node:child_process';
import { startStub } from './stub-api.mjs';

const SITE = 'http://127.0.0.1:4331';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

const stub = await startStub({ port: 4339, n: 30, variety: true });
const site = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: '4331', EALIDA_API: stub.base, SITE_ENV: 'preview' },
});
for (let i = 0; i < 40; i++) { try { await fetch(SITE + '/robots.txt'); break; } catch { await sleep(250); } }

const post = (body, headers = {}) => fetch(SITE + '/api/callback', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, ...headers }, body: JSON.stringify(body),
});
const inquiries = async () => (await (await fetch(stub.base.replace(/\/api$/, '') + '/__captured')).json())
  .filter((c) => c.path === '/api/site/inquiry');
const t = Date.now() - 10_000;

try {
  const el = await (await fetch(SITE + '/' + encodeURIComponent('ακινητο') + '/10005')).text();
  check('Greek page: link next to the phone', /class="cb-open"[^>]*>να σε καλέσουμε</.test(el), 'cb-open');
  check('desktop panel starts closed', /<form[^>]*id="cb-d"[^>]*hidden/.test(el), 'hidden');
  check('panel title with the property', el.includes('Να σε καλέσουμε για το #10005'), 'title');
  check('three time choices', ['Όσο πιο σύντομα', 'Πρωί', 'Απόγευμα'].every((x) => el.includes(x)), 'when');
  check('country list with Greece and Germany', el.includes('value="30" data-cc="GR"') && el.includes('value="49" data-cc="DE"'), 'dial');
  // Sergei 2026-12-01: the phone bar's Call dials directly, as on desktop — the «call us now / we call you» sheet left (#421)
  check('mobile bar Call dials directly', /<a class="bar__i" href="tel:[^"]+" data-ev="call:property_bar"/.test(el) && !el.includes('id="callsheet"'), 'tel');
  check('no phone «we call you» form', !el.includes('id="cb-m"'), 'no cb-m');
  check('honeypot in the panel', /id="cb-d"[\s\S]*?name="website"/.test(el), 'hp');
  const en = await (await fetch(SITE + '/en/property/10005')).text();
  check('English texts', en.includes('we call you') && en.includes('Call me') && en.includes('When suits you?'), 'en');

  // sites#480 (Sergei 2026-12-07): a guest's number is checked, then the window asks for the SMS code; nothing is sent
  const n00 = (await inquiries()).length;
  const g1 = await post({ code: '30', phone: '694 512 3456', when: 'morning', propertyId: '10005', lang: 'el', t });
  check('guest: asked to confirm the mobile, nothing sent', g1.status === 401 && (await g1.json()).code === 'verify', `${g1.status}`);
  const noph = await post({ code: '30', phone: '694 512 3456', propertyId: '10005', t }, { cookie: 'member_token=stub-token' });
  check('member without a phone: asked to add one', noph.status === 401 && (await noph.json()).code === 'verify_add', `${noph.status}`);
  await sleep(150);
  check('guest and phoneless member: no lead sent', (await inquiries()).length === n00, 'none');
  // #330: a Greek mobile under a preselected +1 (en-US browser) is Greek — still accepted by the check before the window
  const us = await post({ code: '1', phone: '6945123457', when: 'morning', propertyId: '10005', lang: 'en', t });
  check('Greek mobile under +1 passes the check (then the window)', us.status === 401, `${us.status}`);

  const bad = await post({ code: '30', phone: '694 512', when: 'asap', propertyId: '10005', lang: 'el', t });
  check('short Greek number refused with code gr', bad.status === 400 && (await bad.json()).code === 'gr', `${bad.status}`);

  for (const [code, phone] of [['1', '694 512'], ['49', '151 23'], ['1', '415 555 01']]) {
    const r = await post({ code, phone, propertyId: '10005', t });
    check(`+${code} ${phone} refused as too short`, r.status === 400 && (await r.json()).code === 'short', `${r.status}`);
  }
  const n0 = (await inquiries()).length;
  const trap = await post({ code: '30', phone: '6945123456', website: 'x', propertyId: '10005', t });
  const fast = await post({ code: '30', phone: '6945123456', propertyId: '10005', t: Date.now() });
  await sleep(150);
  check('robots get a quiet ok and nothing is sent', trap.status === 200 && fast.status === 200 && (await inquiries()).length === n0, 'trap+timer');

  const mem = await post({ code: '30', phone: '6900000000', when: 'asap', propertyId: '10005', lang: 'en', t },
    { cookie: 'member_token=stub-phone' });
  await sleep(150);
  const caps = await inquiries();
  const m = caps.at(-1)?.body ?? {};
  check('member with a confirmed mobile: filed under their own contact and number', mem.status === 200 && m.email === 'stub@example.com' && m.name === 'Stub User' && m.phone === '+4915123456789', `${m.email} ${m.phone}`);
  check('member: message has time and the confirmed number', m.message === '[Call back] when=asap; phone=+4915123456789' && m.propertyId === '10005', m.message);

  let last = 0;
  for (let i = 0; i < 5; i++) last = (await post({ code: '44', phone: '7700 900123', propertyId: '10005', t }, { cookie: 'member_token=stub-phone' })).status;
  check('more than 5 an hour → 429', last === 429, `${last}`);
} finally {
  site.kill(); stub.server?.close?.(); stub.close?.();
}
console.log(fails ? `${fails} FAIL` : 'ALL OK');
process.exit(fails ? 1 : 0);
