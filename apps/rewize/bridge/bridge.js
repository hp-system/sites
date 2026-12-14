// rw-bridge: loaded before Theo's scripts on every page (src/lib/theo.ts), before his rw-route.js and rw-data.js.
// Demo (no window.RWLive): it only marks the page; his rw-data.js answers everything.
// Live (window.RWLive from the server, lib/live.ts): it defines window.RWData with live: true, so his rw-data.js keeps
// only what is left out here (photo, agentPhoto), and it writes the member's state into the localStorage keys his
// scripts read (rw-session, rw-favourites, rw-searches) before they run. Every call goes to our server (/rw-api/*),
// which holds the CRM ticket in an HttpOnly cookie; nothing here sees a token or the site key.
(() => {
  window.RWBridge = { stage: 3, live: !!(window.RWLive && window.RWLive.on) };
  const L = window.RWLive;
  if (!L || !L.on) return;

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
  const lang = () => (new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'el');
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
  function signedOut() { keep('rw-session', null); keep('rw-favourites', null); keep('rw-searches', null); }

  // The server's view wins on every page load: a ticket that ended (or a different member) replaces what the browser kept.
  if (L.session) {
    const old = load('rw-session', null);
    if (!old || old.email !== L.session.email) { keep('rw-favourites', null); keep('rw-searches', null); }
    signedIn({ ok: true, session: L.session, favourites: L.favourites, searches: L.searches });
  } else if (load('rw-session', null)) {
    signedOut();
  }

  let favTimer = 0, searchTimer = 0;
  window.RWData = {
    live: true,
    auth: {
      requestCode: ({ identifier, name }) => post('request-code', { identifier, name }),
      verifyCode: ({ identifier, code }) => post('verify-code', { identifier, code }).then(signedIn),
      completeStart: ({ name, mobile }) => post('complete-start', { name, mobile }),
      completeVerify: ({ code }) => post('complete-verify', { code }).then(signedIn),
      password: ({ email, password }) => post('password', { email, password }).then(signedIn),
      provider: () => Promise.resolve({ ok: false, error: 'unavailable' }),   // Google/Apple: not in the CRM yet
      signOut: () => post('sign-out').then(signedOut, signedOut),
    },
    send: (kind, payload) => {
      // Files (photos, documents) are not sent as JSON; the CRM's member uploads are a later step.
      const p = {};
      for (const [k, v] of Object.entries(payload || {})) if (!(v instanceof Blob) && !(Array.isArray(v) && v.some((x) => x instanceof Blob))) p[k] = v;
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
      }
      // rw-profile, rw-properties, rw-alerts: kept in the browser only until the CRM takes them (REQ-011 draft §D)
    },
  };
})();
