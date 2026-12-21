// Data and actions, in one place (rw-data.js): second in every page's <head>, after rw-route.js.
// Everything the site would ask a server for (sign-in codes, sending a form, keeping the user's lists,
// photo addresses) goes through window.RWData. This file is the demo: no email or SMS is sent, nothing
// leaves the browser, and it answers as the prototype always has. A backend defines window.RWData before
// this file loads, sets live: true and gives its own functions; any member it leaves out comes from here.
// With live: true the demo-only parts switch off: the panel's automatic demo sign-in (auth.js), the
// ?as= role switch and the demo notes (panel.js), and every "Δείγμα / Στο παράδειγμα…" note or toast.
//
// Every function returns a Promise (except changed, photo and agentPhoto). A session is what auth.js
// keeps in localStorage rw-session (plus via and at, which auth.js adds):
//   { name, email, mobile, fresh: true for an account made just now, news?, mobileVerified?, …anything the backend adds }
//
//   live                                         false here
//   auth.requestCode({ identifier, intent, name }) → { ok, channel: 'email'|'sms'|'whatsapp', hint, reason? }
//        intent: 'signin' (the email step), 'resend' (Ξαναστείλε τον κωδικό), 'password_fallback' (an email without a password)
//   auth.verifyCode({ identifier, code, intent }) → { ok, session? } | { ok, needs: ['name', 'mobile'] } | { ok: false, error: 'wrong_code'|'too_many'|'expired' }
//   auth.completeStart({ name, mobile, news, email, provider }) → { ok, channel: 'sms', hint } | { ok: false, error }   (new accounts: the SMS to the mobile)
//   auth.completeVerify({ code }) → { ok, session } | { ok: false, error: 'wrong_code'|'too_many'|'expired' }
//   auth.password({ email, password }) → { ok, session } | { ok: false, error: 'no_password'|'wrong_password' }
//   auth.provider('google'|'apple') → { ok, session } | { ok, needs: ['name', 'mobile'], profile: { email, name } } | { ok: false, error }
//   auth.signOut() → undefined
//   send(kind, payload) → { ok, queued?, error? }   kinds and payloads: docs/TECHNICAL.md, "Seams for a backend"
//   changed(key, value)   right after the site writes rw-favourites, rw-searches, rw-profile, rw-properties,
//                         rw-alerts (value: what was written), and rw-session on sign-out (value: null)
//   photo(id, file, size?) → the URL of a listing's photo (size: '800w' etc., a suffix before the extension)
//   srcset(id, file)       → a srcset of the photo's 400w and 800w versions, or '' when there are none
//   agentPhoto(agent)      → the URL of an agent's photo or office logo (rewize.com's agent object), or ''

(() => {
  const D = window.RWData = window.RWData || {};
  const MEDIA = 'https://media.rewize.com/properties/ums_';
  const AGENT_IMG = 'https://api.rewize.com/public/images/';
  // The demo's accounts: nikos.athanasiou@example.com has one ("Google" signs into it); any other email is
  // new, and "Apple" starts a new one for Μαρία.
  const KNOWN = { email: 'nikos.athanasiou@example.com', name: 'Νίκος Αθανασίου', mobile: '+30 690 000 1234' };
  const NEWBIE = { name: 'Μαρία Παπαδοπούλου', email: 'maria.p@privaterelay.example' };
  const wait = (ms, v) => new Promise((ok) => { setTimeout(() => ok(v), ms); });
  let pending = null;  // the new account between completeStart and completeVerify

  if (!('live' in D)) D.live = false;
  if (!D.live) D.demo = { account: KNOWN };  // the panel pages' automatic sign-in (auth.js)

  const demoAuth = {
    // No email is sent.
    requestCode: ({ identifier }) => Promise.resolve({ ok: true, channel: 'email', hint: identifier }),
    // Any 6 digits are right, 000000 is wrong. The known email is in; any other is a new account.
    verifyCode: ({ identifier, code }) => Promise.resolve(code === '000000' ? { ok: false, error: 'wrong_code' }
      : identifier === KNOWN.email ? { ok: true, session: { ...KNOWN, fresh: false } } : { ok: true, needs: ['name', 'mobile'] }),
    // No SMS is sent.
    completeStart: (p) => { pending = { ...p }; return Promise.resolve({ ok: true, channel: 'sms', hint: p.mobile }); },
    completeVerify: ({ code }) => {
      if (code === '000000') return Promise.resolve({ ok: false, error: 'wrong_code' });
      const { name, email, mobile, news } = pending || {};
      return Promise.resolve({ ok: true, session: { name, email, mobile, news, mobileVerified: true, fresh: true } });
    },
    // Only the known account has a password, and any password is right.
    password: ({ email }) => Promise.resolve(email === KNOWN.email ? { ok: true, session: { ...KNOWN, fresh: false } } : { ok: false, error: 'no_password' }),
    // The provider's own window would open here.
    provider: (name) => wait(700, name === 'google'
      ? { ok: true, session: { ...KNOWN, fresh: false } }
      : { ok: true, needs: ['name', 'mobile'], profile: { email: NEWBIE.email, name: NEWBIE.name } }),
    signOut: () => Promise.resolve(),
  };
  D.auth = D.auth || {};
  for (const [k, f] of Object.entries(demoAuth)) D.auth[k] ||= f;

  // Nothing is sent. The property page's contact dialog took 0.7 s to "send"; the other forms answer at once.
  const DELAY = { property_request: 700 };
  D.send ||= (kind) => wait(DELAY[kind] || 0, { ok: true });
  D.changed ||= () => {};

  // rewize.com's photo addresses: ums_<listing id>/<file>, the size as a suffix ("a.jpg" + 800w → "a_800w.jpg").
  // A full URL is used as it is (the size goes before its extension); the artifact's local photos (assets/…) too.
  const sized = (file, size) => {
    if (!size) return file;
    const dot = file.lastIndexOf('.');
    return `${file.slice(0, dot)}_${size}${file.slice(dot)}`;
  };
  D.photo ||= (id, file, size) => {
    const f = String(file);
    if (/^https?:\/\//.test(f)) {
      if (!size) return f;
      const u = new URL(f);
      u.pathname = sized(u.pathname, size);
      return u.href;
    }
    if (f.startsWith('assets/')) return f;
    return `${MEDIA}${id}/${encodeURIComponent(sized(f, size))}`;
  };
  // rewize.com keeps every listing photo also at 400 and 800 px wide (_400w, _800w; no other size). A card
  // 330 px wide then loads ~40 KB instead of the 300-600 KB original (Lighthouse, 2026-12-17). Only for
  // rewize.com's own files: a full URL or a local photo may have no such versions.
  D.srcset ||= (id, file) => {
    const f = String(file || '');
    if (!f || /^https?:\/\//.test(f) || f.startsWith('assets/')) return '';
    return `${D.photo(id, f, '400w')} 400w, ${D.photo(id, f, '800w')} 800w`;
  };
  // An office's logo is under groups/<group_id>, a single agent's photo under users/<id>.
  D.agentPhoto ||= (a = {}) => (/^https?:\/\//.test(a.photo_url || '') ? a.photo_url
    : a.image ? `${AGENT_IMG}${a.group_id ? `groups/${a.group_id}` : `users/${a.id}`}/${a.image}` : '');
})();
