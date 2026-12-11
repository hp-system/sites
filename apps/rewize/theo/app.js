// The site as an app on phones (app.css says what changes and where). Draws the app bar and the tab
// bar, the menu sheet that holds the header's and footer's links, swipe-down to close a sheet, and
// tells the page transition whether a step goes forward, back or to another tab. Every text is Greek,
// as on the rest of the site; i18n.js puts it into English.

// On touch screens no form opens the keyboard by itself (Theo, 2026-11-13): the visitor first sees the whole form,
// and the keyboard comes up only when they tap a text box. So a script's focus() on a text box does nothing there,
// except while the keyboard is up (a text box has focus or just had it: Send in the chat, phone → SMS code); a field
// it meant to point at (a wrong value) is scrolled into view instead. A dialog with a form, opened with showModal(),
// would focus its first field (or its × with a ring) itself: the dialog takes the focus instead. Desktops keep the focus on the first field.
// app.js is deferred, so a page script may have focused a field while the page loaded: that focus is let go here.
(() => {
  const touch = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
  const typing = (el) => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable
    || (el.tagName === 'INPUT' && /^(text|email|tel|search|number|password|url)$/.test(el.type)));
  let typedAt = 0;
  addEventListener('focusout', (e) => { if (typing(e.target)) typedAt = Date.now(); }, true);
  const keyboardUp = () => typing(document.activeElement) || Date.now() - typedAt < 1000;
  if (touch() && typing(document.activeElement)) { document.activeElement.blur(); typedAt = 0; }
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (opts) {
    if (touch() && typing(this) && !keyboardUp()) {
      if (!opts?.preventScroll) this.scrollIntoView({ block: 'nearest' });
      return;
    }
    return focus.call(this, opts);
  };
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () {
    const r = showModal.call(this);
    if (touch() && [...this.querySelectorAll('input, textarea, [contenteditable]')].some(typing)) {
      if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '-1');
      focus.call(this, { preventScroll: true });
    }
    return r;
  };
})();

(() => {
  const page = (location.pathname.split('/').pop() || 'mix.html').replace(/\.html$/, '') || 'mix';
  // Each page: its tab, and for a page inside a tab its short title and where Back goes without history.
  const PAGES = {
    mix: { tab: 'home', top: true }, index: { tab: 'home', top: true },
    list: { tab: 'search', top: true },
    favorites: { tab: 'saved', top: true },
    sell: { tab: 'home', title: 'Πώληση μαζί μας', parent: 'mix.html' },   // no tab of its own since 2026-11-06: menu and home page
    me: { tab: 'account', top: true },
    property: { tab: 'search', title: 'Ακίνητο', parent: 'list.html', flow: true },
    area: { tab: 'search', title: 'Οδηγός περιοχής', parent: 'areas.html' },
    seo: { tab: 'search', title: 'Ακίνητα', parent: 'list.html' },
    areas: { tab: 'search', title: 'Περιοχές', parent: 'mix.html' },
    prices: { tab: 'search', title: 'Τιμές ακινήτων', parent: 'mix.html' },
    'black-friday': { tab: 'search', title: 'Black Friday', parent: 'list.html' },
    searches: { tab: 'saved', title: 'Οι αναζητήσεις μου', parent: 'favorites.html' },
    properties: { tab: 'account', title: 'Τα ακίνητά μου', parent: 'me.html' },
    stats: { tab: 'account', title: 'Στατιστικά', parent: 'me.html' },
    profile: { tab: 'account', title: 'Το προφίλ μου', parent: 'me.html' },
    'list-property': { tab: 'home', title: 'Καταχώρηση ακινήτου', parent: 'sell.html', flow: true },
    login: { title: 'Σύνδεση', parent: 'mix.html', flow: true },
    blog: { title: 'Blog', parent: 'mix.html' },
    article: { title: 'Άρθρο', parent: 'blog.html' },
    company: { title: 'Η εταιρεία', parent: 'mix.html' },
    contact: { title: 'Επικοινωνία', parent: 'mix.html' },
  };
  // The homepage is also the artifact's root page, whose address has no file name: known by its hero.
  const me = PAGES[page] || (document.getElementById('hero') ? PAGES.mix : { title: '', parent: 'mix.html' });
  const home = () => document.querySelector('#main-header-nav a[alt="Logo Rewize"]')?.getAttribute('href') || 'mix.html';

  const svg = (d, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${d}</svg>`;
  const I = {
    home: '<path class="fill" d="M3.5 10.5 12 3.8l8.5 6.7V20a1 1 0 0 1-1 1h-4.8v-6.2H9.3V21H4.5a1 1 0 0 1-1-1z"/>',
    search: '<circle class="fill" cx="11" cy="11" r="6.8"/><path d="m20.5 20.5-4.7-4.7"/>',
    saved: '<path class="fill" d="M12 20.3s-8.3-4.9-8.3-11A4.6 4.6 0 0 1 12 6.4a4.6 4.6 0 0 1 8.3 2.9c0 6.1-8.3 11-8.3 11z"/>',
    sell: '<path class="fill" d="M4 10.2 12 4l8 6.2V20H4z"/><path d="M12 11v6M9 14h6"/>',
    account: '<circle class="fill" cx="12" cy="8.2" r="3.9"/><path d="M4.5 20.2c1.2-3.6 4.2-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    go: '<path d="m9 6 6 6-6 6"/>',
    list: '<path d="M4 6h16M4 12h16M4 18h10"/>', map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6zM9 4v14M15 6v14"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', tag: '<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.4"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6 8.5 7 8.5-7"/>',
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.3 6.5-5.3s5.7 1.8 6.5 5.3M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.9c2 .6 3.2 2.4 3.6 5.1"/>',
    out: '<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M10 16l-4-4 4-4M6 12h10"/>',
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const session = () => window.RWAuth?.session() || (() => { try { return JSON.parse(localStorage.getItem('rw-session')); } catch { return null; } })();

  // ---------- App bar: the logo on a tab's own page, else Back and the page's title ----------
  function bar() {
    const el = document.createElement('header');
    el.className = 'app-bar';
    el.innerHTML = (me.top
      ? `<a class="app-bar__logo" href="${home()}" aria-label="ReWize"><img src="assets/img/logo-rewize.svg" alt="ReWize"></a><span class="app-bar__spacer"></span>`
      : `<button class="app-icon" type="button" data-back aria-label="Πίσω">${svg(I.back)}</button><p class="app-bar__title">${esc(me.title)}</p>`)
      + `<button class="app-icon" type="button" data-menu aria-label="Μενού" aria-haspopup="dialog">${svg(I.menu)}</button>`;
    document.body.prepend(el);
    el.querySelector('[data-back]')?.addEventListener('click', back);
    el.querySelector('[data-menu]').addEventListener('click', menu);
    // Hides while reading down, comes back on the way up.
    let last = scrollY;
    addEventListener('scroll', () => {
      const y = scrollY;
      el.classList.toggle('is-scrolled', y > 4);
      if (Math.abs(y - last) < 6) return;
      const hide = y > last && y > 120 && !document.querySelector('.app-sheet:not([hidden]), dialog[open]');
      // Reading down, both bars step aside and the page has the whole screen; any move up brings them back.
      el.classList.toggle('is-hidden', hide);
      const root = document.documentElement;
      root.classList.toggle('app-reading', hide);
      // What is pinned to the page's top or bottom follows: --app-top and --app-tab-now are where the bars now end.
      root.style.setProperty('--app-top', hide ? '0px' : 'var(--app-bar)');
      root.style.setProperty('--app-tab-now', hide ? 'env(safe-area-inset-bottom, 0px)' : 'var(--app-tab)');
      last = y;
    }, { passive: true });
  }

  // Back: the page before, when it was this site; else the page this one belongs to.
  function back() {
    let same = false;
    try { same = document.referrer && new URL(document.referrer).origin === location.origin; } catch { /* no referrer */ }
    if (same && history.length > 1) history.back();
    else location.href = me.parent === 'mix.html' ? home() : me.parent;
  }

  // ---------- Tab bar ----------
  function tabs() {
    const items = [
      ['home', home(), 'Αρχική'], ['search', 'list.html', 'Αναζήτηση'], ['saved', 'favorites.html', 'Αγαπημένα'],
      ['account', 'me.html', 'Λογαριασμός'],
    ];
    const el = document.createElement('nav');
    el.className = 'app-tabs';
    el.setAttribute('aria-label', 'Κύριες ενότητες');
    el.dataset.i18n = 'tab';  // tab labels have their own English keys ("tab|…")
    el.innerHTML = items.map(([k, href, label]) => `<a href="${href}" data-tab="${k}"${k === me.tab ? ' aria-current="page"' : ''}><span class="app-tabs__ico">${svg(I[k])}</span><span>${label}</span></a>`).join('');
    document.body.append(el);
    // The tab you are on takes you to its top, as in an app.
    el.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (a?.dataset.tab === me.tab && me.top) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (a) sessionStorage.setItem('app-nav', 'tab');
    });
  }

  // ---------- Menu sheet: what the header and the footer held ----------
  function menu() {
    let sheet = document.getElementById('app-menu');
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.className = 'app-sheet';
      sheet.id = 'app-menu';
      sheet.hidden = true;
      document.body.append(sheet);
    }
    const s = session();
    const lang = window.RWI18n?.lang || 'el';
    const link = (href, icon, text, out) => `<li><a class="app-sheet__link" href="${href}"${out ? ' target="_blank" rel="noopener"' : ''}>${svg(I[icon])}<span>${text}</span>${svg(I.go, 'app-sheet__go')}</a></li>`;
    const initials = s ? s.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() : '';
    sheet.innerHTML = `<button class="app-sheet__backdrop" type="button" aria-label="Κλείσιμο" data-close></button>
      <div class="app-sheet__panel" role="dialog" aria-modal="true" aria-label="Μενού">
        <span class="app-sheet__grab" aria-hidden="true"></span>
        <div class="app-sheet__who">${s
          ? `<span class="app-sheet__avatar" translate="no">${esc(initials)}</span><span><b translate="no">${esc(s.name)}</b><small translate="no">${esc(s.email)}</small></span>`
          : `<span class="app-sheet__avatar">${svg(I.account)}</span><span><b>Δεν έχεις μπει</b><small>Αγαπημένα, αναζητήσεις, ειδοποιήσεις</small></span><button class="btn" type="button" data-signin>Σύνδεση</button>`}</div>
        <h2>Ακίνητα</h2>
        <ul class="app-sheet__list">
          ${link('list.html', 'list', 'Όλα τα ακίνητα')}${window.RWBF?.state() === 'live' ? link('black-friday.html', 'tag', 'Black Friday') : ''}${link('areas.html', 'map', 'Περιοχές')}${link('prices.html', 'chart', 'Τιμές ακινήτων')}
        </ul>
        <h2>Για ιδιοκτήτες</h2>
        <ul class="app-sheet__list">${link('sell.html', 'sell', 'Πώληση μαζί μας')}${link('list-property.html', 'pen', 'Καταχώρηση ακινήτου')}</ul>
        <h2>ReWize</h2>
        <ul class="app-sheet__list">
          ${link('blog.html', 'book', 'Το Blog μας')}${link('company.html', 'info', 'Η εταιρεία')}${link('contact.html', 'mail', 'Επικοινωνία')}
          ${link('https://agents.rewize.com/become-an-agent/', 'team', 'Έλα στην ReWize', true)}
          ${s ? `<li><button class="app-sheet__link" type="button" data-signout>${svg(I.out)}<span>Αποσύνδεση</span></button></li>` : ''}
        </ul>
        <h2>Γλώσσα</h2>
        <div class="app-sheet__lang" translate="no">
          <a href="${window.RWI18n?.href('el') || '?lang=el'}" lang="el"${lang === 'el' ? ' aria-current="true"' : ''}>Ελληνικά</a>
          <a href="${window.RWI18n?.href('en') || '?lang=en'}" lang="en"${lang === 'en' ? ' aria-current="true"' : ''}>English</a>
        </div>
        <p class="app-sheet__fine"><a href="https://rewize.com/politiki-aporritou" target="_blank" rel="noopener">Πολιτική απορρήτου</a><a href="https://rewize.com/oroi-kai-proupotheseis" target="_blank" rel="noopener">Όροι παροχής υπηρεσιών</a><span translate="no">© 2026 ReWize</span></p>
      </div>`;
    const close = () => { sheet.hidden = true; document.documentElement.classList.remove('app-locked'); opener?.focus(); };
    const opener = document.activeElement;
    sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    sheet.querySelector('[data-signin]')?.addEventListener('click', () => { close(); window.RWAuth?.open(); });
    sheet.querySelector('[data-signout]')?.addEventListener('click', () => { window.RWAuth?.signOut(); location.href = home(); });
    sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    sheet.hidden = false;
    document.documentElement.classList.add('app-locked');
    sheet.querySelector('.app-sheet__link').focus({ preventScroll: true });
    swipeToClose(sheet.querySelector('.app-sheet__panel'), close);
  }

  // ---------- Demo: on a phone the proposal's sample note and its switches wait in a sheet ----------
  // The note (.pn-demo on the account pages, #pp-demo on a property) took the first screen; a Demo
  // button in the app bar opens it. The note itself moves, so the pages' own code keeps finding it.
  function demo() {
    const note = document.querySelector('.pn-demo, #pp-demo');
    const bar = document.querySelector('.app-bar');
    if (!note || !bar) return;
    const spot = document.createComment('demo note');
    note.before(spot);
    const btn = document.createElement('button');
    btn.className = 'app-demo';
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.textContent = 'Demo';
    bar.querySelector('[data-menu]').before(btn);
    const sheet = document.createElement('div');
    sheet.className = 'app-sheet app-sheet--demo';
    sheet.hidden = true;
    sheet.innerHTML = `<button class="app-sheet__backdrop" type="button" aria-label="Κλείσιμο" data-close></button>
      <div class="app-sheet__panel" role="dialog" aria-modal="true" aria-label="Επίδειξη">
        <span class="app-sheet__grab" aria-hidden="true"></span><h2>Επίδειξη</h2><div class="app-demo__body"></div>
      </div>`;
    document.body.append(sheet);
    const place = () => (phone.matches ? sheet.querySelector('.app-demo__body').append(note) : spot.after(note));
    place();
    phone.addEventListener('change', place);
    let opener = null;
    const close = () => { sheet.hidden = true; document.documentElement.classList.remove('app-locked'); opener?.focus(); };
    sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    btn.addEventListener('click', () => {
      opener = btn;
      sheet.hidden = false;
      document.documentElement.classList.add('app-locked');
      sheet.querySelector('a, button:not([data-close])')?.focus({ preventScroll: true });
    });
    swipeToClose(sheet.querySelector('.app-sheet__panel'), close);
  }

  // ---------- Sheets close with a swipe down from their top ----------
  function swipeToClose(panel, close) {
    let y0 = null, dy = 0;
    panel.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || panel.scrollTop > 0 || e.clientY - panel.getBoundingClientRect().top > 72) return;
      y0 = e.clientY; dy = 0;
    });
    panel.addEventListener('pointermove', (e) => {
      if (y0 == null) return;
      dy = Math.max(0, e.clientY - y0);
      panel.style.transform = `translateY(${dy}px)`;
      panel.style.transition = 'none';
    });
    const end = () => {
      if (y0 == null) return;
      panel.style.transition = 'transform 0.22s ease';
      if (dy > 90) { panel.style.transform = 'translateY(100%)'; setTimeout(() => { panel.style.transform = ''; close(); }, 200); }
      else panel.style.transform = '';
      y0 = null;
    };
    panel.addEventListener('pointerup', end);
    panel.addEventListener('pointercancel', end);
  }
  // The pages' own dialogs (contact form, sign-in, compare, delete) are sheets on a phone: same swipe.
  const phone = matchMedia('(max-width: 760px)');
  new MutationObserver((list) => list.forEach((m) => {
    const d = m.target;
    if (d.tagName === 'DIALOG' && d.open && phone.matches && !d.dataset.appSwipe && !d.classList.contains('pp-lightbox')) {
      d.dataset.appSwipe = '1';
      swipeToClose(d, () => d.close());
    }
  })).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });

  // ---------- Page transitions: forward slides in, Back slides out, a tab cross-fades ----------
  addEventListener('pagereveal', (e) => {
    if (!e.viewTransition) return;
    const nav = window.navigation?.activation;
    const kind = sessionStorage.getItem('app-nav');
    sessionStorage.removeItem('app-nav');
    if (kind === 'back' || (nav?.navigationType === 'traverse' && nav.entry && nav.from && nav.entry.index < nav.from.index)) e.viewTransition.types.add('back');
    else if (kind === 'tab') e.viewTransition.types.add('tab');
  });
  // The app bar's Back reads as going back, also when it opens the parent page instead of the history.
  document.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) sessionStorage.setItem('app-nav', 'back'); }, true);

  // ---------- Inside the iOS app: its own bars, chat and sign-in ----------
  // Every way into the chat ("Μήνυμα", "Ζήτα επίσκεψη", the unread tile) opens the app's native chat,
  // and the sign-in page its native sign-in. In a browser with ?app=ios the links work as on the site.
  if (window.RWApp?.on) {
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented) return;
      const href = a.getAttribute('href');
      const chat = /(^|\/)me\.html#chat$/.test(href) || (href === '#chat' && page === 'me');
      const login = /(^|\/)login\.html(\?|$)/.test(href);
      // The property photo's back arrow goes back (to the list as it was), as the app's own Back does.
      if (a.matches('.pp-round--back, .pp-back') && history.length > 1) { e.preventDefault(); history.back(); return; }
      if (chat && RWApp.post({ type: 'chat' })) e.preventDefault();
      else if (login && RWApp.post({ type: 'signIn', reason: '', next: new URL(href, location.href).searchParams.get('next') || '' })) e.preventDefault();
    }, true);
  }

  function start() {
    if (window.RWApp?.on) return;  // the app draws the bars and the menu
    if (me.flow) document.body.classList.add('app-flow');
    bar();
    tabs();
    demo();
  }
  // ---------- Over 760px: the site's header slides away reading down, comes back on any move up ----------
  // (app.css). --hdr on <html> is what it covers now, for whatever else sticks to the top. Not inside the iOS
  // app (it has its own bar) and not while one of the header's menus is open.
  function header() {
    const wide = matchMedia('(min-width: 761px)');
    const root = document.documentElement;
    const box = document.getElementById('main-header-nav')?.closest('.rwold');
    if (!box) return;
    let last = scrollY, queued = false;
    const paint = () => {
      queued = false;
      const y = Math.max(0, scrollY);
      if (!wide.matches || root.classList.contains('rw-app')) {
        root.classList.remove('hdr-hidden', 'hdr-stuck');
        root.style.removeProperty('--hdr');
        last = y;
        return;
      }
      const h = box.offsetHeight;
      const menuOpen = !!box.querySelector('[aria-expanded="true"]');
      let hidden = root.classList.contains('hdr-hidden');
      if (y <= h || menuOpen) hidden = false;
      else if (y - last > 6) hidden = true;
      else if (last - y > 6) hidden = false;
      else return;  // a small move: keep it as it is
      root.classList.toggle('hdr-hidden', hidden);
      root.classList.toggle('hdr-stuck', !hidden && y > 0);
      root.style.setProperty('--hdr', hidden ? '0px' : `${h}px`);
      last = y;
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
    wide.addEventListener?.('change', paint);
    paint();
  }

  // ---------- The chat button (chat.js, chat.css), on every page; not inside the iOS app ----------
  function chat() {
    // Not inside the iOS app, not twice, and not on a page that opts out (<meta name="rw-no-chat">: the Black Friday
    // page on its own, where the prototype's chat would answer nobody).
    if (document.documentElement.classList.contains('rw-app') || document.querySelector('script[src="chat.js"], meta[name="rw-no-chat"]')) return;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'chat.css';
    document.head.append(css);
    const js = document.createElement('script');
    js.src = 'chat.js';
    document.head.append(js);
  }

  // ---------- The Black Friday window (bf-window.js): the header link while it runs ----------
  function blackFriday() {
    if (window.RWBF || document.querySelector('script[src="bf-window.js"]')) return;
    const js = document.createElement('script');
    js.src = 'bf-window.js';
    document.head.append(js);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { start(); header(); chat(); blackFriday(); }, { once: true });
  else { start(); header(); chat(); blackFriday(); }
})();
