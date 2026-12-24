// test-live.mjs — live mode (stage 3) against a fake CRM that answers like ealida's /site/* (shapes from
// apps/api/src/site/site.controller.ts at origin/dev 6843d14). Checks: the site key on every CRM call, the member ticket
// only in an HttpOnly cookie, the sign-in flows in Theo's words, lists synced as differences, forms mapped, stubs honest.
import http from 'node:http';
import { spawn } from 'node:child_process';

let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name); } };

// ── fake CRM ──
const calls = [];
const members = new Map();   // token → { email, name, phone, favorites, searches }
let keyMissing = 0;
let released = false;   // REQ-013 C3–C10 in the fake CRM (before: 404, like today's CRM)
const alerts = new Map(); const chat = new Map();
const crm = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const b = raw ? JSON.parse(raw) : {};
    const path = req.url.replace(/^\/api\/site\//, '');
    if (req.headers['x-site-key'] !== 'test-key') keyMissing++;
    calls.push({ method: req.method, path, body: b, token: req.headers['x-member-token'], origin: req.headers.origin, ip: req.headers['x-real-ip'] });
    const m = members.get(req.headers['x-member-token']);
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (path === 'member/request-code') return b.identifier === 'closed@x.gr' ? send(200, { ok: false, reason: 'signup_closed' }) : send(201, { ok: true, delivered: true, channel: 'email', hint: 'n***@x.gr' });
    if (path === 'member/verify-code') {
      if (b.code !== '123456') return send(401, { message: 'Λάθος κωδικός. Απομένουν 4 προσπάθειες.' });
      const isNew = b.identifier === 'new@x.gr';
      const t = `tok-${b.identifier}`;
      members.set(t, { email: b.identifier, name: isNew ? '' : 'Νίκος Παπάς', phone: isNew ? '' : '+306900000000', favorites: ['20001'], searches: [{ id: 's1', q: 'mode=sale', label: 'Όλα', createdAt: '2026-12-01T00:00:00Z' }] });
      return send(201, { ok: true, token: t, needs: isNew ? ['name', 'phone'] : [] });
    }
    if (path === 'member/complete') { if (!m) return send(401, {}); m.pendingName = `${b.name} ${b.surname}`.trim(); m.pendingPhone = b.phone; return send(201, { ok: true, hint: '+30***99' }); }
    if (path === 'member/complete-verify') { if (!m || b.code !== '654321') return send(401, { message: 'Λάθος κωδικός.' }); m.name = m.pendingName; m.phone = m.pendingPhone; return send(201, { ok: true }); }
    if (path === 'member/me') return m ? send(200, { email: m.email, name: m.name, phone: m.phone, favorites: m.favorites, level: 'member',
      ...(released ? { agent: { name: 'Ελένη Δήμου', role: 'Σύμβουλος', photo: 'https://media.rewize.com/a.jpg', office_phone: '+302310000000' }, profile: { first: 'Νίκος', last: 'Παπάς', contactBy: 'phone', hours: ['morning'], notify: { channels: ['email'], newSearches: 'weekly', favourites: true, ownerReport: false, news: false } }, createdAt: '2026-01-05T00:00:00Z' } : {}) }) : send(401, {});
    if (path === 'member/preferences' && req.method === 'PATCH') return send(200, released ? { gender: '', notify: b.notify } : { gender: '', contactWays: [], frequency: '' });
    if (path === 'member/provider' && released) return b.id_token === 'good' ? (members.set('tok-g', { email: 'g@x.gr', name: 'Γ Γ', phone: '+306900000001', favorites: [], searches: [] }), send(201, { ok: true, token: 'tok-g', needs: [] })) : send(401, { message: 'bad token' });
    if (released && m) {
      if (path === 'member/messages' && req.method === 'GET') return send(200, { items: chat.get(m.email) || [{ from: 'agent', at: '2026-12-15T10:00:00Z', text: 'Καλημέρα' }] });
      if (path === 'member/messages' && req.method === 'POST') { const l = chat.get(m.email) || []; l.push({ from: 'me', at: 'now', text: b.text }); chat.set(m.email, l); return send(201, { ok: true }); }
      if (path === 'member/requests') return send(200, { items: [{ id: 20003, kind: 'viewing', step: 2, date: '2026-12-20', note: '11:00' }] });
      if (path === 'member/alerts' && req.method === 'GET') return send(200, { items: [...(alerts.get(m.email) || [])].map((ref) => ({ ref })) });
      if (path === 'member/alerts' && req.method === 'POST') { const a = alerts.get(m.email) || new Set(); a.add(b.ref); alerts.set(m.email, a); return send(201, { ok: true }); }
      if (path.startsWith('member/alerts/') && req.method === 'DELETE') { alerts.get(m.email)?.delete(decodeURIComponent(path.split('/')[2])); return send(200, { ok: true }); }
      if (path === 'member/profile') return send(200, { ok: true });
      if (path === 'member/password') return b.current === 'old-password' ? (b.password.length >= 10 ? send(201, { ok: true }) : send(400, { message: 'short' })) : send(403, {});
      if (path === 'member/photo') return send(req.method === 'DELETE' ? 200 : 201, { ok: true });
      if (/^member\/properties\/\d+\/(documents|price-proposal)/.test(path)) return send(201, { ok: true });
    }
    if (path === 'member/favorite') { const i = m.favorites.indexOf(b.ref); i >= 0 ? m.favorites.splice(i, 1) : m.favorites.push(b.ref); return send(201, { favorite: i < 0 }); }
    if (path === 'member/searches' && req.method === 'GET') return send(200, { items: m.searches });
    if (path === 'member/searches' && req.method === 'POST') { const s = { id: `s${m.searches.length + 2}`, q: b.q, label: b.label, createdAt: '2026-12-11T00:00:00Z' }; m.searches.push(s); return send(201, s); }
    if (path.startsWith('member/searches/') && req.method === 'DELETE') { m.searches = m.searches.filter((s) => s.id !== decodeURIComponent(path.split('/')[2])); return send(200, { ok: true }); }
    if (path === 'member/properties') return m ? send(200, { items: [
      { id: '20003', title: 'apartment · Καλαμαριά', status: 'published', published: true, createdAt: '2026-11-02T10:00:00Z', views: { members: 4, visitors: 30, last30: 12, ...(released ? { weeks: [3, 5, 4] } : {}) }, attributes: { photos: [{ url: 'https://media.rewize.com/x.jpg' }], description_el: 'Κείμενο' },
        ...(released ? { saves: 0, inquiries: 2, viewings: 1, assignmentEnds: '2027-05-01', events: [{ date: '2026-12-01', kind: 'viewing', text: 'Επίσκεψη' }], stats: { start: '2026-11-02', views: [1, 2], visitors: [1, 1], saves: [], requests: ['2026-12-01'], viewings: [], offers: [], countries: [['GR', 20], ['DE', 3]] } } : {}) },
      { id: 'b6f1c2d4-0000-4000-8000-000000000001', title: 'Διαμέρισμα 80 τ.μ.', status: 'draft', published: false, createdAt: '2026-12-10T09:00:00Z', views: { members: 0, visitors: 0, last30: 0 }, attributes: {} },
    ] }) : send(401, {});
    if (path === 'member/logout') return send(201, { ok: true });
    if (path === 'member/delete-request') return send(200, { ok: true });
    if (path === 'member-login') return b.password === 'right' ? (members.set('tok-pw', { email: b.email, name: 'Π', phone: '', favorites: [], searches: [] }), send(201, { token: 'tok-pw' })) : send(401, { message: 'Λάθος' });
    if (path === 'inquiry' || path === 'property-submission') return b.email ? send(201, { ok: true }) : send(404, { message: 'name+email required' });
    send(404, {});
  });
});
// RW_TEST_PORT_BASE=<n>: run on ports n, n+1, … instead of the defaults (a machine where the defaults are taken)
const PORT_BASE = Number(process.env.RW_TEST_PORT_BASE) || 0;
await new Promise((r) => crm.listen(PORT_BASE ? PORT_BASE + 1 : 0, '127.0.0.1', r));
const CRM = `http://127.0.0.1:${crm.address().port}/api`;

const PORT = PORT_BASE || 4398;
const srv = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), SITE_ENV: 'preview', RW_LIVE: '1', SITE_KEY: 'test-key', EALIDA_API: CRM, PUBLIC_ORIGIN: 'https://rewize-new.rewize.app', FIXTURE_DOCS: 'fixtures/crm-docs.json' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const base = `http://127.0.0.1:${PORT}`;
let cookie = '';
const api = async (op, body, extra = {}) => {
  const r = await fetch(`${base}/rw-api/${op}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, 'cf-connecting-ip': '203.0.113.9', ...extra }, body: JSON.stringify(body) });
  const sc = r.headers.get('set-cookie');
  if (sc) { cookie = sc.split(';')[0]; if (/rw_member=(;|deleted)|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(sc)) cookie = ''; }
  return { status: r.status, sc, body: await r.json() };
};
const page = async (p) => (await fetch(base + p, { headers: { cookie } })).text();
const liveOf = (html) => JSON.parse(html.match(/window\.RWLive=(.*?)<\/script>/)[1]);

try {
  for (let i = 0; ; i++) { try { await fetch(`${base}/healthz`); break; } catch { if (i > 50) throw new Error('server did not start'); await new Promise((r) => setTimeout(r, 200)); } }

  let h = await page('/list.html');
  check('guest page: RWLive with no session, before the bridge', liveOf(h).on === true && liveOf(h).session === null && h.indexOf('RWLive') < h.indexOf('/_rw/bridge.js') && h.indexOf('/_rw/bridge.js') < h.indexOf('rw-route.js'));
  check('guest page: not cached', (await fetch(base + '/list.html')).headers.get('cache-control') === 'private, no-store');

  let r = await api('request-code', { identifier: 'nikos@x.gr' });
  check('request-code: ok, channel and hint', r.body.ok && r.body.channel === 'email' && r.body.hint === 'n***@x.gr');
  const rc = calls.at(-1);
  check('request-code: origin and visitor IP forwarded', rc.origin === 'https://rewize-new.rewize.app' && rc.ip === '203.0.113.9');
  check('request-code: phone normalised to E.164', (await api('request-code', { identifier: '0030 690 111 2222' }), calls.at(-1).body.identifier === '+306901112222'));
  check('request-code: signup_closed passed as reason', (await api('request-code', { identifier: 'closed@x.gr' })).body.reason === 'signup_closed');

  r = await api('verify-code', { identifier: 'nikos@x.gr', code: '000000' });
  check('verify-code wrong → wrong_code, no cookie', r.body.ok === false && r.body.error === 'wrong_code' && !cookie);
  r = await api('verify-code', { identifier: 'nikos@x.gr', code: '123456' });
  check('verify-code → session in Theo shape + lists', r.body.ok && r.body.session.name === 'Νίκος Παπάς' && r.body.session.fresh === false && r.body.favourites[0] === '20001' && r.body.searches[0].query === 'mode=sale');
  check('ticket only in an HttpOnly cookie, Secure for https origin', /rw_member=tok-nikos/.test(r.sc) && /HttpOnly/i.test(r.sc) && /Secure/i.test(r.sc) && !JSON.stringify(r.body).includes('tok-'));

  h = await page('/favorites.html');
  const L = liveOf(h);
  check('member page: session and lists inlined', L.session.email === 'nikos@x.gr' && L.favourites.includes('20001') && L.searches.length === 1);
  check('member page: no ticket in the page', !h.includes('tok-nikos'));
  const du = await (await fetch(base + '/data/demo-user.json', { headers: { cookie } })).json();
  check('panel user = the member, no demo agent/chat', du.user.email === 'nikos@x.gr' && du.chat.length === 0 && du.favourites.length === 0 && du.searches.length === 0);
  check('my properties: published → active with CRM views, not published → in review, nothing invented',
    du.properties.length === 2 && du.properties[0].id === 20003 && du.properties[0].status === 'active' && du.properties[0].views.total === 34
    && du.properties[0].saves === null && du.properties[0].assignmentEnds === null && du.properties[0].stats.views.length === 0
    && du.properties[1].status === 'review' && du.properties[1].id === 'draft-1' && du.properties[1].submitted === '2026-12-10');

  r = await api('favourites', { ids: ['20001', '20005', '20007'] });
  check('favourites: only differences toggled', r.body.ok && JSON.stringify(r.body.favourites) === JSON.stringify(['20001', '20005', '20007']) && calls.filter((c) => c.path === 'member/favorite').length === 2);
  r = await api('favourites', { ids: ['20005'] });
  check('favourites: removal', JSON.stringify(r.body.favourites) === JSON.stringify(['20005']));

  r = await api('searches', { searches: [{ name: 'Νέα', query: 'mode=rent' }] });
  check('searches: new added, missing archived', r.body.ok && r.body.searches.length === 1 && r.body.searches[0].query === 'mode=rent' && calls.some((c) => c.method === 'DELETE' && c.path === 'member/searches/s1'));

  r = await api('send', { kind: 'property_request', payload: { property_id: 20005, intent: 'financing', name: 'Νίκος Παπάς', mobile: '+306900000000', email: 'nikos@x.gr', message: '' }, lang: 'en' });
  const inq = calls.filter((c) => c.path === 'inquiry').at(-1);
  check('property request → inquiry with property, lang, member ticket', r.body.ok && inq.body.propertyId === '20005' && inq.body.lang === 'en' && /Financing/.test(inq.body.message) && inq.token === 'tok-nikos@x.gr');
  check('financing request carries the CRM topic (REQ-012 R6)', inq.body.topic === 'financing');
  r = await api('send', { kind: 'contact', payload: { role: 'owner', name: 'Α', surname: 'Β', phone: '', email: 'a@b.gr', message: 'Γεια' } });
  check('contact → inquiry, role in message', r.body.ok && calls.filter((c) => c.path === 'inquiry').at(-1).body.message === '[owner] Γεια');
  check('phone-only contact → the CRM phone-lead address', (await api('send', { kind: 'contact', payload: { name: 'Α', surname: '', phone: '6901112222', email: '', message: 'x' } })).body.ok && calls.filter((c) => c.path === 'inquiry').at(-1).body.email === 'p306901112222@lead.local');
  r = await api('send', { kind: 'list_property', payload: { mode: 'sale', cat: 'res', type: 'Διαμέρισμα', sqm: '80', place: 'Καλαμαριά', address: 'Οδός 1', name: 'Α', phone: '690', email: '' } });
  const sub = calls.filter((c) => c.path === 'property-submission').at(-1);
  check('list property (signed in, no e-mail typed) → submission with the member e-mail', r.body.ok && sub.body.email === 'nikos@x.gr' && sub.body.category === 'residency' && sub.body.sqm === 80 && /type: Διαμέρισμα/.test(sub.body.description));
  check('list property: address in its own private field, never in the public description', sub.body.address === 'Οδός 1' && !sub.body.description.includes('Οδός'));
  check('message to agent → inquiry as the member', (await api('send', { kind: 'message', payload: { to: 'agent', text: 'Καλημέρα' } })).body.ok && calls.filter((c) => c.path === 'inquiry').at(-1).body.message === 'Καλημέρα');
  check('stub kinds answer unavailable (never «sent»)', (await api('send', { kind: 'password_change', payload: {} })).body.error === 'unavailable');
  check('account_delete → member/delete-request', (await api('send', { kind: 'account_delete', payload: {} })).body.ok && calls.some((c) => c.path === 'member/delete-request'));

  r = await api('sign-out', {});
  check('sign-out: CRM logout, cookie cleared', r.body.ok && calls.some((c) => c.path === 'member/logout') && !cookie);
  check('after sign-out the page has no session', liveOf(await page('/me.html')).session === null);

  // new account: e-mail code → needs → SMS → session fresh
  await api('request-code', { identifier: 'new@x.gr' });
  r = await api('verify-code', { identifier: 'new@x.gr', code: '123456' });
  check('new account: needs name + mobile (phone → mobile)', r.body.ok && JSON.stringify(r.body.needs) === JSON.stringify(['name', 'mobile']));
  r = await api('complete-start', { name: 'Μαρία Παπαδοπούλου', mobile: '6901234567' });
  const cs = calls.filter((c) => c.path === 'member/complete').at(-1);
  check('complete-start: name split, mobile E.164', r.body.ok && r.body.channel === 'sms' && cs.body.name === 'Μαρία' && cs.body.surname === 'Παπαδοπούλου' && cs.body.phone === '+306901234567');
  check('complete-verify wrong → error', (await api('complete-verify', { code: '111111' })).body.ok === false);
  r = await api('complete-verify', { code: '654321' });
  check('complete-verify → fresh session', r.body.ok && r.body.session.fresh === true && r.body.session.mobile === '+306901234567');

  check('password wrong → wrong_password', (await api('password', { email: 'p@x.gr', password: 'no' })).body.error === 'wrong_password');
  check('password right → session', (await api('password', { email: 'p@x.gr', password: 'right' })).body.ok);

  // ── REQ-013 C3–C10: before the CRM release every new call keeps today's behaviour ──
  await api('verify-code', { identifier: 'nikos@x.gr', code: '123456' });
  let u = await (await fetch(`${base}/data/demo-user.json`, { headers: { cookie } })).json();
  check('before C3: agent = the company, chat and requests empty', u.agent.name === 'ReWize' && u.chat.length === 0 && u.inquiries.length === 0);
  check('before C6: owner counts unknown (null), not zero', u.properties[0].saves === null && u.properties[0].inquiries === null && u.properties[0].views.weeks.length === 0);
  let n = calls.length;
  r = await api('send', { kind: 'message', payload: { text: 'Γεια' } });
  check('before C4: a message goes as an inquiry', r.body.ok && calls.slice(n).some((c) => c.path === 'inquiry' && c.body.message === 'Γεια'));
  for (const [kind, payload] of [['password_change', { current: 'a', password: 'b' }], ['profile', { section: 'contact', first: 'Ν' }], ['profile', { section: 'notify', notify: { channels: ['email'] } }], ['profile_photo', { photo: null }], ['document', { property_id: '20003', doc: 'deed', file: null }]]) {
    check(`before C7/C10: ${kind}${payload.section ? ' ' + payload.section : ''} → unavailable`, (await api('send', { kind, payload })).body.error === 'unavailable');
  }
  check('before C8: alerts → unavailable (the browser keeps them)', (await api('alerts', { ids: ['20003'] })).body.error === 'unavailable' && liveOf(await page('/me.html')).alerts === undefined);
  check('before C9: provider → unavailable', (await api('provider', { provider: 'google', id_token: 'good' })).body.error === 'unavailable');

  released = true; await api('sign-out', {}); await api('verify-code', { identifier: 'nikos@x.gr', code: '123456' });
  u = await (await fetch(`${base}/data/demo-user.json`, { headers: { cookie } })).json();
  check('C3: the member\'s agent', u.agent.name === 'Ελένη Δήμου' && u.agent.initials === 'ΕΔ' && u.agent.first === 'Ελένη' && u.agent.phone === '+302310000000');
  check('C7: profile fields and notify in Theo\'s user', u.user.contactBy === 'phone' && u.user.since === '2026-01-05' && u.user.notify.newSearches === 'weekly');
  check('C4/C5: chat and requests', u.chat[0].from === 'agent' && u.chat[0].text === 'Καλημέρα' && u.inquiries[0].kind === 'viewing' && u.inquiries[0].step === 2);
  const op = u.properties[0];
  check('C6: owner statistics, 0 kept as 0', op.saves === 0 && op.inquiries === 2 && op.views.weeks.join() === '3,5,4' && op.assignmentEnds === '2027-05-01' && op.stats.countries[0][0] === 'GR' && op.events.length === 1);
  n = calls.length;
  r = await api('send', { kind: 'message', payload: { text: 'Πότε;' } });
  check('C4: a message goes to the chat, not as an inquiry', r.body.ok && calls.slice(n).some((c) => c.path === 'member/messages' && c.body.text === 'Πότε;') && !calls.slice(n).some((c) => c.path === 'inquiry'));
  check('C7: a changed mobile is refused (only the SMS flow changes it)', (await api('send', { kind: 'profile', payload: { section: 'contact', first: 'Ν', mobile: '+306911111111', email: 'nikos@x.gr' } })).body.error === 'unavailable');
  check('C7: contact with the same mobile and e-mail saved', (await api('send', { kind: 'profile', payload: { section: 'contact', first: 'Ν', mobile: '+30 690 000 0000', email: 'Nikos@x.gr' } })).body.ok);
  check('C7: contact saved', (await api('send', { kind: 'profile', payload: { section: 'contact', first: 'Ν', last: 'Π', hours: ['morning'] } })).body.ok);
  check('C7: notify saved', (await api('send', { kind: 'profile', payload: { section: 'notify', notify: { channels: ['email'], newSearches: 'daily' } } })).body.ok);
  check('C7: wrong current password', (await api('send', { kind: 'password_change', payload: { current: 'x', password: 'longenough1' } })).body.error === 'wrong_password');
  check('C7: short password', (await api('send', { kind: 'password_change', payload: { current: 'old-password', password: 'short' } })).body.error === 'weak_password');
  check('C7: password changed', (await api('send', { kind: 'password_change', payload: { current: 'old-password', password: 'longenough1' } })).body.ok);
  check('C7: photo as data URL', (await api('send', { kind: 'profile_photo', payload: { photo: 'data:image/jpeg;base64,/9j/4AAQ' } })).body.ok && calls.at(-1).body.type === 'image/jpeg');
  check('C7: not an image → bad_file', (await api('send', { kind: 'profile_photo', payload: { photo: 'javascript:1' } })).body.error === 'bad_file');
  r = await api('alerts', { ids: ['20003', '20001'] });
  check('C8: alerts synced', r.body.ok && r.body.alerts.sort().join() === '20001,20003' && liveOf(await page('/me.html')).alerts.length === 2);
  check('C8: alert removed', (await api('alerts', { ids: ['20001'] })).body.alerts.join() === '20001');
  r = await api('send', { kind: 'document', payload: { property_id: '20003', doc: 'deed', file: { name: 'deed.pdf', data: 'data:application/pdf;base64,JVBERi0=' } } });
  check('C10: document to the own listing', r.body.ok && calls.at(-1).path === 'member/properties/20003/documents' && calls.at(-1).body.doc === 'deed');
  check('C10: document on a draft → unavailable', (await api('send', { kind: 'document', payload: { property_id: 'draft-1', doc: 'deed', file: null } })).body.error === 'unavailable');
  n = calls.length;
  check('C10: price proposal to the CRM', (await api('send', { kind: 'price_proposal', payload: { property_id: '20003', price: 250000 } })).body.ok && calls.slice(n).some((c) => c.path === 'member/properties/20003/price-proposal' && c.body.price === 250000));
  check('C9: bad provider token refused', (await api('provider', { provider: 'google', id_token: 'bad' })).body.ok === false);
  r = await api('provider', { provider: 'google', id_token: 'good' });
  check('C9: provider sign-in → session in the cookie', r.body.ok && r.body.session.email === 'g@x.gr' && /HttpOnly/i.test(r.sc || ''));
  check('C9: page carries no client id when none is set', JSON.stringify(liveOf(await page('/list.html')).providers) === '{}');

  check('another site\'s origin refused', (await api('send', { kind: 'contact', payload: {} }, { origin: 'https://evil.example' })).status === 403);
  check('site key on every CRM call', keyMissing === 0 && calls.length > 20);
} catch (e) { bad++; console.log('FAIL', e.message); } finally {
  // KEEP=1: leave both running for a browser check (code 123456, new account e-mail new@x.gr, SMS 654321)
  if (process.env.KEEP) { console.log(`KEEP: site ${base}, fake CRM ${CRM}`); await new Promise(() => {}); }
  srv.kill(); crm.close();
}

console.log(`== ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
