// What legal.html and order.html share (doc.js, before legal.js / order.js).
// The four legal texts are rewize.com's, word for word: data/legal/<doc>.json in Greek and data/en/legal/<doc>.json
// in English (tools/fetch_legal.py). They are loaded in the page's language, not translated: their container is
// translate="no", so i18n.js leaves them as they are; everything around them is Greek and goes through the dictionary.
//
//   RWDoc.doc(allowed, fallback)   the ?doc= of this page, if it is one of allowed
//   RWDoc.load(doc)                the text in the page's language (Greek if the English one is missing)
//   RWDoc.body(el, data)           the sections into el, each heading with its own #id and a link to it
//   RWDoc.toc(ol, sections)        a contents list that follows the reading position
//   RWDoc.nav(doc), crumbs(doc)    the "Νομικά κείμενα" row and the breadcrumbs
//   RWDoc.tools(textEl)            the print, copy-text and copy-link buttons
(() => {
  const en = () => window.RWI18n && RWI18n.lang === 'en';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const NAMES = { terms: 'Όροι χρήσης', privacy: 'Πολιτική απορρήτου', anathesi: 'Εντολή ανάθεσης', upodeiksi: 'Εντολή υπόδειξης' };
  const HREF = { terms: 'legal.html?doc=terms', privacy: 'legal.html?doc=privacy', anathesi: 'order.html?doc=anathesi', upodeiksi: 'order.html?doc=upodeiksi' };

  function doc(allowed, fallback) {
    const d = RWRoute.param('doc');
    return allowed.includes(d) ? d : fallback;
  }

  async function load(d) {
    const get = (p) => fetch(p).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (en()) {
      const e = await get(`data/en/legal/${d}.json`);
      if (e) return { ...e, lang: 'en' };
    }
    return { ...(await get(`data/legal/${d}.json`)), lang: 'el' };
  }

  // Links inside the texts that point at these four pages (in any of the forms rewize.com uses) open them here.
  function localHref(href) {
    const m = String(href).match(/^https?:\/\/(?:www\.)?rewize\.com(\/(?:el|en)?\/?[\w-]*)\/?$/i);
    if (!m) return null;
    const p = m[1].toLowerCase().replace(/^\/el\//, '/').replace(/^\/en\//, '/');
    const map = { '/entoli-anathesis': 'anathesi', '/assignment-order': 'anathesi', '/entoli-upodeiksis': 'upodeiksi',
      '/indication-order': 'upodeiksi', '/oroi-kai-proupotheseis': 'terms', '/terms-of-services': 'terms',
      '/politiki-aporritou': 'privacy', '/privacy-policy': 'privacy', '/': 'home', '': 'home' };
    const k = map[p];
    return k === 'home' ? 'mix.html' : k ? HREF[k] : null;
  }

  function body(el, data) {
    el.setAttribute('translate', 'no');
    el.lang = data.lang;
    el.innerHTML = (data.sections || []).map((s) => {
      const lvl = Math.min(s.level || 1, 3);
      const tag = lvl === 1 ? 'h2' : lvl === 2 ? 'h3' : 'h4';
      const head = s.title
        ? `<${tag} id="${esc(s.id)}" class="lg-h lg-h--${lvl}"><a class="lg-anchor" href="#${esc(s.id)}" aria-label="Σύνδεσμος στην ενότητα" data-anchor>#</a>${esc(s.title)}</${tag}>`
        : '';
      return `<section class="lg-sec lg-sec--${lvl}" data-sec="${esc(s.id)}">${head}${s.html || ''}</section>`;
    }).join('');
    el.querySelectorAll('a[href]').forEach((a) => {
      if (a.hasAttribute('data-anchor')) return;
      const local = localHref(a.getAttribute('href'));
      if (local) { a.setAttribute('href', local); a.removeAttribute('target'); a.removeAttribute('rel'); }
      else if (/^https?:/.test(a.getAttribute('href')) && !/rewize\.com/i.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; }
    });
    el.querySelectorAll('[data-anchor]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const id = a.getAttribute('href').slice(1);
      history.replaceState(history.state, '', `${location.pathname}${location.search}#${id}`);
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      copy(location.href, 'Ο σύνδεσμος της ενότητας αντιγράφηκε');
    }));
  }

  // Contents: the sections with a heading (level 1 and 2), the one being read marked.
  function toc(ol, sections, { levels = 2, label } = {}) {
    const list = sections.filter((s) => s.title && (s.level || 1) <= levels);
    ol.setAttribute('translate', 'no');
    ol.innerHTML = list.map((s) => `<li class="lv${s.level || 1}"><a href="#${esc(s.id)}">${esc(label ? label(s) : s.title)}</a></li>`).join('');
    const links = new Map([...ol.querySelectorAll('a')].map((a) => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const a = links.get(e.target.id);
        if (!a) return;
        links.forEach((x) => x.classList.remove('is-on'));
        a.classList.add('is-on');
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    links.forEach((a, id) => { const h = document.getElementById(id); if (h) io.observe(h); });
  }

  function nav(d) {
    document.querySelectorAll('.lg-docs a[data-doc]').forEach((a) => {
      if (a.dataset.doc === d) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    // On a phone the row scrolls sideways: start it at the text shown.
    const on = document.querySelector('.lg-docs a[aria-current]');
    if (on) { const l = on.parentElement; l.scrollLeft += on.getBoundingClientRect().left - l.getBoundingClientRect().left - 16; }
  }

  function crumbs(d) {
    const ol = document.getElementById('lg-crumbs');
    if (ol) ol.innerHTML = `<li><a href="mix.html">Αρχική</a></li><li><span aria-current="page">${esc(NAMES[d])}</span></li>`;
  }

  let toastT;
  function toast(msg) {
    const t = document.getElementById('lg-toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2600);
  }

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { toast('Η αντιγραφή δεν έγινε. Επίλεξε το κείμενο και αντέγραψέ το.'); }
  }

  // The text as plain lines: headings, paragraphs and list items, one per line (for "Αντιγραφή κειμένου").
  function plain(el, title) {
    const lines = title ? [title, ''] : [];
    el.querySelectorAll('h2, h3, h4, p, li').forEach((n) => {
      const t = n.cloneNode(true);
      t.querySelectorAll('[data-anchor]').forEach((a) => a.remove());
      const s = t.textContent.replace(/\s+/g, ' ').trim();
      if (!s) return;
      if (/^H/.test(n.tagName)) lines.push('', s); else lines.push(n.tagName === 'LI' ? `• ${s}` : s);
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function tools(textEl, title) {
    document.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));
    document.querySelectorAll('[data-copy-link]').forEach((b) => b.addEventListener('click', () => {
      copy(location.href.replace(/#.*$/, ''), 'Ο σύνδεσμος αντιγράφηκε');
    }));
    document.querySelectorAll('[data-copy-text]').forEach((b) => b.addEventListener('click', () => {
      copy(plain(textEl, title ? title() : ''), 'Το κείμενο αντιγράφηκε');
    }));
  }

  // After the text is in: open the section the address points at (#s6), as the browser would on a static page.
  function jump() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    const t = document.getElementById(id);
    if (t) requestAnimationFrame(() => t.scrollIntoView({ block: 'start' }));
  }

  window.RWDoc = { doc, load, body, toc, nav, crumbs, tools, toast, copy, jump, esc, en, NAMES, HREF };
})();
