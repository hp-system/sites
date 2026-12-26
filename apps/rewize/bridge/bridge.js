// rw-bridge: loaded before Theo's scripts on every page (src/lib/theo.ts), before his rw-route.js and rw-data.js.
// Demo (no window.RWLive): it only marks the page; his rw-data.js answers everything.
// Live (window.RWLive from the server, lib/live.ts): it defines window.RWData with live: true, so his rw-data.js keeps
// only what is left out here (photo, agentPhoto), and it writes the member's state into the localStorage keys his
// scripts read (rw-session, rw-favourites, rw-searches) before they run. Every call goes to our server (/rw-api/*),
// which holds the CRM ticket in an HttpOnly cookie; nothing here sees a token or the site key.
// Server-rendered pages (RW_SSR, src/lib/ssr: <html data-rw-ssr>): a JSON-LD block the server added carries data-rw-ssr. When one of
// Theo's scripts appends the same block again (property.js, area.js, seo.js… append theirs without a key), the
// server's copy is removed, so the page never carries a block twice (plan readiness-20261218-plan-rewize-ssr §4.7);
// and on a phone the app bar's place is held until his app.js draws it.
// Clean addresses (RW_CLEAN_URLS, sites #642; plan §4.7): only when the server put window.RWRouteInit in the page.
//   - RWRoute before his rw-route.js: the page and its parameters come from the address through /_rw/routes.js
//     (RWLinks, the mapping the server uses), so the path decides the language; setParams writes the clean address
//     of the new parameters (a category, a page number, filters as a query);
//   - his links keep his own href in the page, because his scripts find and read links by it (bf-window.js
//     a[href="list.html"], doc.js and legal.js '#id', rw-seo.js breadcrumbs, app.js and panel.js on click). A link
//     becomes its clean address when it is used (mousedown, touch, keyboard focus), so it is followed, opened in a new
//     tab or copied at that address. A '#section' link stays on the page (<base href="/"> would send it to /#…).
//     The server render writes the clean address in each href for crawlers and keeps his in data-rw-href
//     (src/lib/routes.ts cleanLinks); here his own is put back as each link is parsed, before his scripts run.
(() => {
  const I = window.RWRouteInit;
  if (!I || !window.RWLinks || !window.RWLinks.tables) return;
  const RL = window.RWLinks.make(window.RWLinks.tables);
  const now = () => RL.route(location.pathname, location.search) || { page: I.page, params: new URLSearchParams(I.params), lang: I.lang };
  // what the address itself names (kept when a script sets the rest of the query)
  const OWN = { property: ['id'], area: ['a'], seo: ['k', 'p'], article: ['a'], legal: ['doc'], order: ['doc'], guide: ['g'] };
  window.RWRoute = {
    page: (fallback) => I.page || fallback || 'mix',
    file: () => `${I.page}.html`,
    params: () => new URLSearchParams(now().params),
    param: (name) => now().params.get(name),
    setParams(p, opts = {}) {
      const q = new URLSearchParams(String(p || ''));
      const cur = now().params;
      for (const k of OWN[I.page] || []) if (!q.has(k) && cur.has(k)) q.set(k, cur.get(k));
      q.delete('lang');
      const to = RL.clean(I.page, q, I.lang) || `${location.pathname}${q.toString() ? `?${q}` : ''}`;
      history[opts.push ? 'pushState' : 'replaceState']('state' in opts ? opts.state : null, '', to + (opts.hash === false ? '' : location.hash));
    },
  };
  const fix = (a) => {
    const raw = a.getAttribute('href');
    const r = now();
    const to = RL.href(raw, { origin: location.origin, page: I.page, params: r.params, lang: I.lang, path: location.pathname, search: location.search });
    if (to && to !== raw) a.setAttribute('href', to);
  };
  // the server render's links: his own href back (as each is parsed; the rest at DOMContentLoaded at the latest)
  const restore = (a) => { const d = a.getAttribute('data-rw-href'); if (d !== null) { a.setAttribute('href', d); a.removeAttribute('data-rw-href'); } };
  const back = (n) => { if (n.nodeType !== 1) return; if (n.hasAttribute('data-rw-href')) restore(n); n.querySelectorAll('a[data-rw-href]').forEach(restore); };
  const parsed = new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach(back); });
  parsed.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => { parsed.takeRecords(); back(document.documentElement); parsed.disconnect(); }, { once: true });
  // a link in use: its clean address (not inside the iOS app, whose own click handler reads his hrefs; not on the
  // member pages, where panel.js adds its demo parameter to his hrefs on click)
  const member = new Set(window.RWLinks.tables.panel || []);
  const use = (e) => {
    if ((window.RWApp && window.RWApp.on) || member.has(I.page)) return;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const raw = a.getAttribute('href');
    if (raw && raw[0] !== '#') fix(a);
  };
  for (const t of ['mousedown', 'touchstart', 'focusin']) document.addEventListener(t, use, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    e.preventDefault();   // his own handlers (doc.js anchors) prevent it first; any other '#…' link stays here
    const h = a.getAttribute('href');
    if (h.length > 1) location.hash = h.slice(1);
  });
})();

(() => {
  if (!document.documentElement.hasAttribute('data-rw-ssr')) return;
  // On a phone his app.js (deferred) prepends the app bar, 56 px in the flow, to <body>. A server-rendered page is
  // drawn before that, so its content would jump down when the bar arrives (T-SSR-9, CLS 0.066 on lists). The same
  // height is held at the top until the bar is there, then the bar takes it. Not in the iOS app: --app-bar is 0 there.
  const hold = document.createElement('style');
  hold.textContent = '@media (max-width: 760px) { html[data-rw-ssr] body:not(:has(> .app-bar))::before { content: ""; display: block; height: var(--app-bar, 56px); } }';
  document.head.append(hold);
  const LD = 'script[type="application/ld+json"]';
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || !n.matches(LD) || n.hasAttribute('data-rw-ssr')) continue;
      for (const s of document.querySelectorAll(`${LD}[data-rw-ssr]`)) if (s !== n && s.textContent === n.textContent) s.remove();
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();

(() => {
  window.RWBridge = { stage: 4, live: !!(window.RWLive && window.RWLive.on) };
  const L = window.RWLive;
  if (!L || !L.on) return;

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
  const lang = () => ((window.RWRouteInit ? window.RWRouteInit.lang : new URLSearchParams(location.search).get('lang')) === 'en' ? 'en' : 'el');
  const post = (op, body) => fetch(`/rw-api/${op}`, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  }).then((r) => r.json()).catch(() => ({ ok: false, error: 'offline' }));

  // The member's lists in Theo's shapes. Favourites keep the date and price he saved them with, when known here.
  function writeLists(favourites, searches) {
    if (Array.isArray(favourites)) {
      const fav = load('rw-favourites', {});
      const before = new Map((fav.added || []).map((f) => [String(f.id), f]));
      fav.added = favourites.map((id) => before.get(String(id)) || { id: Number(id) || id, saved: null, savedPrice: null });
      fav.removed = [];
      keep('rw-favourites', fav);
    }
    if (Array.isArray(searches)) {
      const st = load('rw-searches', {});
      const before = new Map((st.added || []).map((x) => [x.query, x]));
      st.added = searches.map((x) => ({ ...(before.get(x.query) || {}), ...x }));
      keep('rw-searches', st);
    }
  }
  function signedIn(r) {
    if (!r || !r.ok || !r.session) return r;
    const old = load('rw-session', null);
    keep('rw-session', { ...r.session, via: (old && old.via) || 'code', at: (old && old.at) || new Date().toISOString() });
    writeLists(r.favourites, r.searches);
    return { ok: true, session: r.session };
  }
  function signedOut() { keep('rw-session', null); keep('rw-favourites', null); keep('rw-searches', null); keep('rw-alerts', null); }

  // The server's view wins on every page load: a ticket that ended (or a different member) replaces what the browser kept.
  if (L.session) {
    const old = load('rw-session', null);
    if (!old || old.email !== L.session.email) { keep('rw-favourites', null); keep('rw-searches', null); }
    signedIn({ ok: true, session: L.session, favourites: L.favourites, searches: L.searches });
    if (Array.isArray(L.alerts)) keep('rw-alerts', L.alerts.map((id) => Number(id) || id));
  } else if (load('rw-session', null)) {
    signedOut();
  }

  // Google / Apple (REQ-013 C9): the provider's own script gives an id token in the browser; our server checks it with
  // the CRM. Without a client id from the server (RWLive.providers) the button answers «not available».
  const script = (src) => new Promise((ok, no) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement('script'); s.src = src; s.async = true; s.onload = () => ok(); s.onerror = no; document.head.appendChild(s);
  });
  function idToken(provider) {
    const id = L.providers && L.providers[provider];
    if (!id) return Promise.reject(new Error('unavailable'));
    if (provider === 'google') {
      return script('https://accounts.google.com/gsi/client').then(() => new Promise((ok, no) => {
        window.google.accounts.id.initialize({ client_id: id, callback: (r) => (r && r.credential ? ok(r.credential) : no(new Error('cancelled'))) });
        window.google.accounts.id.prompt((n) => { if (n.isNotDisplayed() || n.isSkippedMoment()) no(new Error('cancelled')); });
      }));
    }
    return script('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js').then(() => {
      window.AppleID.auth.init({ clientId: id, scope: 'name email', redirectURI: `${location.origin}/`, usePopup: true });
      return window.AppleID.auth.signIn().then((r) => r && r.authorization && r.authorization.id_token);
    });
  }
  // A File for the CRM (documents, REQ-013 C10): { name, type, data URL }, at most 10 MB.
  const fileOf = (f) => new Promise((ok) => {
    if (!(f instanceof Blob) || f.size > 10e6) return ok(null);
    const r = new FileReader(); r.onload = () => ok({ name: f.name || 'file', type: f.type || '', data: r.result }); r.onerror = () => ok(null); r.readAsDataURL(f);
  });

  let favTimer = 0, searchTimer = 0, alertTimer = 0;
  window.RWData = {
    live: true,
    auth: {
      requestCode: ({ identifier, name }) => post('request-code', { identifier, name }),
      verifyCode: ({ identifier, code }) => post('verify-code', { identifier, code }).then(signedIn),
      completeStart: ({ name, mobile }) => post('complete-start', { name, mobile }),
      completeVerify: ({ code }) => post('complete-verify', { code }).then(signedIn),
      password: ({ email, password }) => post('password', { email, password }).then(signedIn),
      provider: (provider) => idToken(provider)
        .then((t) => (t ? post('provider', { provider, id_token: t }) : { ok: false, error: 'cancelled' }))
        .then((r) => (r && r.ok && r.session ? signedIn(r) : r), () => ({ ok: false, error: 'unavailable' })),
      signOut: () => post('sign-out').then(signedOut, signedOut),
    },
    send: async (kind, payload) => {
      // Files: a document goes as a data URL (REQ-013 C10); the profile photo already comes as one (profile.js `photo`).
      // Any other File is left out of the JSON.
      const p = {};
      for (const [k, v] of Object.entries(payload || {})) {
        if (kind === 'document' && k === 'file') { p.file = v == null ? null : await fileOf(v); if (v != null && !p.file) return { ok: false, error: 'bad_file' }; continue; }
        if (!(v instanceof Blob) && !(Array.isArray(v) && v.some((x) => x instanceof Blob))) p[k] = v;
      }
      return post('send', { kind, payload: p, lang: lang() });
    },
    changed: (key, value) => {
      if (key === 'rw-favourites') {
        clearTimeout(favTimer);
        favTimer = setTimeout(() => {
          const ids = ((value && value.added) || []).map((f) => String(f.id));
          post('favourites', { ids }).then((r) => { if (r.ok) writeLists(r.favourites, null); });
        }, 300);
      } else if (key === 'rw-searches') {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          const searches = ((value && value.added) || []).map((x) => ({ name: x.name, query: x.query }));
          post('searches', { searches }).then((r) => { if (r.ok) writeLists(null, r.searches); });
        }, 300);
      } else if (key === 'rw-alerts') {
        clearTimeout(alertTimer);
        alertTimer = setTimeout(() => {
          post('alerts', { ids: (Array.isArray(value) ? value : []).map(String) }).then((r) => { if (r.ok && Array.isArray(r.alerts)) keep('rw-alerts', r.alerts.map((id) => Number(id) || id)); });
        }, 300);
      }
      // rw-profile and rw-properties stay the browser's state: profile sections are saved through send('profile')
    },
  };
})();
