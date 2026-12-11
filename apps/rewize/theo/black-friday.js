// Black Friday (black-friday.html): every real owner price drop of the campaign window, openly.
// Data: data/black-friday.json, built by tools/build_black_friday.py ({generated, start, end, sample, rises, items}).
// Items come sorted by the drop in %. Identical listings carry the same `group` and show as one card ("8 διαμερίσματα…"),
// but count one by one in the numbers. Spec: docs/superpowers/specs/2026-11-13-black-friday-design.md.
(() => {
  const MEDIA = 'https://media.rewize.com/properties/ums_';
  const SHORT = ['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μαΐ', 'Ιουν', 'Ιουλ', 'Αυγ', 'Σεπ', 'Οκτ', 'Νοε', 'Δεκ'];
  const SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // A group's title: "8 διαμερίσματα 40 τ.μ."
  const PLURAL = { Διαμέρισμα: 'διαμερίσματα', Κτήριο: 'κτήρια', Μονοκατοικία: 'μονοκατοικίες', Μεζονέτα: 'μεζονέτες', Στούντιο: 'στούντιο',
    Αποθήκη: 'αποθήκες', Κατάστημα: 'καταστήματα', Γραφείο: 'γραφεία', Οικόπεδο: 'οικόπεδα', Λοφτ: 'λοφτ' };
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const euro = (n) => `${n.toLocaleString('el-GR')} €`;
  const price = (n, o) => (o.mode === 'rent' ? `${euro(n)}/μήνα` : euro(n));
  const pct = (o) => Math.round(((o.was - o.now) / o.was) * 100);
  const img = (o) => (o.img.startsWith('assets/') ? o.img : `${MEDIA}${o.id}/${encodeURIComponent(o.img)}`);  // the artifact copy has local photos
  const ymd = (iso) => iso.split('-').map(Number);
  const day = (iso) => { const [, m, d] = ymd(iso); return `${d} ${SHORT[m - 1]}`; };
  // As the h1 mockup: the place as "area, municipality", the size in m² on the cards and the tag (τ.μ. in the tile).
  // The area alone when it already names the municipality («Κέντρο Θεσσαλονίκης», «Θέρμη» of the municipality Θέρμης).
  const place = (o) => (!o.area ? o.muni : o.area.includes(o.muni) || o.muni.startsWith(o.area) ? o.area : `${o.area}, ${o.muni}`);
  const what = (o) => (o.count > 1 ? `${o.count} ${PLURAL[o.type] || o.type}` : o.type);
  const sqm = (o) => Number(o.sqm).toLocaleString('el-GR');  // 57.478 m², as the prices (i18n turns it into 57,478)
  const title = (o) => `${what(o)} ${sqm(o)} τ.μ.`;
  const titleM2 = (o) => `${esc(what(o))} ${sqm(o)} m<sup>2</sup>`;
  const link = (id) => (window.RWSearch ? RWSearch.listingLink(id) : `href="https://rewize.com/akinito/${id}" target="_blank" rel="noopener"`);
  const drops = (o) => o.changes.filter((c) => c.to < c.from);
  const lastDate = (o) => (drops(o).at(-1) || o.changes.at(-1)).date;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Cards: one per item, a group as one entry (its first member, with count).
  function entries(items) {
    const out = [], byGroup = {};
    for (const o of items) {
      if (o.group && byGroup[o.group]) { byGroup[o.group].count += 1; continue; }
      const e = { ...o, count: 1 };
      if (o.group) byGroup[o.group] = e;
      out.push(e);
    }
    return out;
  }

  // ---------- Favourites (as on the list: rw-favourites; a group's heart keeps its first listing) ----------
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
  const session = () => window.RWAuth?.session() || load('rw-session', null);
  const isFav = (id) => (load('rw-favourites', {}).added || []).some((f) => f.id === id);
  function setFav(o, on) {
    const fav = load('rw-favourites', {});
    fav.added = (fav.added || []).filter((f) => f.id !== o.id);
    fav.removed = (fav.removed || []).filter((x) => x !== o.id);
    if (on) fav.added.unshift({ id: o.id, saved: new Date().toISOString().slice(0, 10), savedPrice: o.now });
    else fav.removed.push(o.id);
    keep('rw-favourites', fav);
  }
  function onFav(e) {
    const b = e.target.closest('[data-fav]'); if (!b) return;
    const o = data.items.find((x) => x.id === Number(b.dataset.fav)); if (!o) return;
    const toggle = () => { setFav(o, !isFav(o.id)); b.setAttribute('aria-pressed', String(isFav(o.id))); };
    if (session()) toggle();
    else window.RWAuth?.open({ reason: 'για να κρατήσεις το ακίνητο στα αγαπημένα σου', onDone: toggle });
  }

  // ---------- Hero: the tag ----------
  function hero(all) {
    const list = entries(all).slice(0, 6);
    if (!list.length) return;
    const wrap = $('bf-tag-wrap'), tag = $('bf-tag'), body = $('bf-tag-body');
    const bgs = [...document.querySelectorAll('.bfh__bg')];
    // After the campaign: a short note in the tag's place, the largest drop's photo still behind.
    if (window.RWBF?.state() === 'ended') {
      $('bf-ended').hidden = false;
      bgs[0].onload = () => bgs[0].classList.add('on');
      bgs[0].src = img(list[0]);
      return;
    }
    let i = 0, front = 0, timer;
    wrap.hidden = false;
    // Two photo layers cross-fade: the next photo loads in the hidden one, then swaps in.
    const photo = (o) => {
      const back = bgs[1 - front];
      back.onload = () => { back.classList.remove('on'); void back.offsetWidth; back.classList.add('on'); bgs[front].classList.remove('on'); front = 1 - front; };
      back.src = img(o);
    };
    list.slice(1).forEach((o) => { new Image().src = img(o); });
    const paint = () => {
      const o = list[i];
      photo(o);
      body.innerHTML = `<a class="tag__link" ${link(o.id)}><div class="tag__what">${titleM2(o)}</div><div class="tag__where">${esc(place(o))}</div>
        <div class="tag__was">${price(o.was, o)}</div><div class="tag__now">${price(o.now, o)}</div>
        <span class="tag__cut">−${pct(o)}% · −${price(o.was - o.now, o)}</span></a>`;
      tag.querySelector('.tag__n').textContent = `${i + 1} / ${list.length}`;
    };
    const next = () => {
      i = (i + 1) % list.length;
      if (still) { paint(); return; }
      body.classList.add('out');
      tag.classList.remove('flip'); void tag.offsetWidth; tag.classList.add('flip');
      setTimeout(() => { paint(); body.classList.remove('out'); }, 300);
      setTimeout(() => tag.classList.remove('flip'), 720);
    };
    // It turns by itself every 4.2 s, and stops while the pointer or the keyboard is on it (WCAG 2.2.2).
    let held = false;
    const start = () => { clearInterval(timer); if (!still && !held) timer = setInterval(next, 4200); };
    const hold = (on) => { held = on; if (on) clearInterval(timer); else start(); };
    tag.addEventListener('mouseenter', () => hold(true));
    tag.addEventListener('mouseleave', () => hold(tag.contains(document.activeElement)));
    tag.addEventListener('focusin', () => hold(true));
    tag.addEventListener('focusout', (e) => { if (!tag.contains(e.relatedTarget)) hold(tag.matches(':hover')); });
    tag.querySelector('.tag__next').addEventListener('click', () => { next(); start(); });
    paint();
    start();
  }

  // ---------- Numbers, cards, method ----------
  function tiles(items) {
    const total = items.filter((o) => o.mode === 'sale').reduce((s, o) => s + o.was - o.now, 0);
    const top = entries([...items].sort((a, b) => pct(b) - pct(a)))[0];
    const of = items.length < data.items.length ? `από ${data.items.length} συνολικά` : 'μείωσαν την τιμή τους';
    $('bf-tops').innerHTML = `
      <div class="pr-top"><div class="pr-top__name">Λιγότερα συνολικά</div><div class="pr-top__value">${euro(total)}</div><div class="pr-top__meta">Άθροισμα μειώσεων στις πωλήσεις</div></div>
      <div class="pr-top"><div class="pr-top__name">Ακίνητα</div><div class="pr-top__value">${items.length}</div><div class="pr-top__meta">${of}</div></div>
      ${top ? `<a class="pr-top pr-top--dear" ${link(top.id)}><div class="pr-top__name"><em>Η μεγαλύτερη μείωση</em><span>${esc(title(top))}</span>, <span>${esc(place(top))}</span></div>
        <div class="pr-top__value">${price(top.now, top)}<s>${price(top.was, top)}</s></div><div class="pr-top__meta">−${pct(top)}% · −${price(top.was - top.now, top)}</div></a>`
        : '<div class="pr-top pr-top--dear"><div class="pr-top__name"><em>Η μεγαλύτερη μείωση</em>Καμία</div><div class="pr-top__value">—</div><div class="pr-top__meta">&nbsp;</div></div>'}`;
  }

  function dateLine(o) {
    const d = drops(o);
    // A title is not translated by i18n.js (only whole strings are): it is written in the page's language here.
    const en = window.RWI18n?.lang === 'en';
    const tr = (t) => (en ? RWI18n.t(t) : t);  // numbers and €/μήνα in English use
    const when = (iso) => { const [, m, dd] = ymd(iso); return `${dd} ${(en ? SHORT_EN : SHORT)[m - 1]}`; };
    const all = o.changes.map((c) => `${when(c.date)}: ${tr(price(c.from, o))} → ${tr(price(c.to, o))}`).join('\n');
    return d.length > 1
      ? `<div class="bf-date" title="${esc(all)}">${d.length} μειώσεις, τελευταία στις ${day(lastDate(o))}</div>`
      : `<div class="bf-date">Μειώθηκε στις ${day(lastDate(o))}</div>`;
  }

  function card(o) {
    const each = o.count > 1 ? ' το καθένα' : '';
    return `<article class="card bf-card" data-id="${o.id}"><a class="card__link" ${link(o.id)}>
      <div class="card__media"><img src="${img(o)}" alt="" loading="lazy"><span class="bf-badge">−${pct(o)}%</span></div>
      <div class="card__price">${price(o.now, o)} <s class="bf-was">${price(o.was, o)}</s></div>
      <div class="card__title">${titleM2(o)}</div>
      ${o.count > 1 ? `<div class="bf-same">${o.count} ίδιες αγγελίες με την ίδια μείωση</div>` : ''}
      <div class="card__area">${esc(place(o))}</div>
      <div class="chips"><span>−${price(o.was - o.now, o)}${each}</span>${o.mode === 'rent' ? '<span>Ενοικίαση</span>' : ''}</div>
      ${data.dates === false ? '' : dateLine(o)}
    </a><button type="button" class="card__fav" data-fav="${o.id}" aria-pressed="${isFav(o.id)}" aria-label="Αποθήκευση στα αγαπημένα">${HEART}</button></article>`;
  }

  // ---------- Filters and sort (in the URL: ?mode=sale|rent&pref=<νομός>&sort=pct|eur|recent|price) ----------
  // The filters apply to the tiles too, so the numbers always match the cards on screen.
  const SORTS = {
    pct: null, // the data's order
    eur: (a, b) => (b.was - b.now) - (a.was - a.now),
    recent: (a, b) => lastDate(b).localeCompare(lastDate(a)),
    price: (a, b) => a.now - b.now,
  };
  const state = (() => {
    const q = new URLSearchParams(location.search);
    const mode = ['sale', 'rent'].includes(q.get('mode')) ? q.get('mode') : '';
    return { mode, pref: q.get('pref') || '', sort: q.get('sort') in SORTS ? q.get('sort') : 'pct' };
  })();

  function writeUrl() {
    const q = new URLSearchParams(location.search);
    for (const [k, v, d] of [['mode', state.mode, ''], ['pref', state.pref, ''], ['sort', state.sort, 'pct']]) {
      if (v && v !== d) q.set(k, v); else q.delete(k);
    }
    const s = q.toString();
    history.replaceState(history.state, '', location.pathname + (s ? `?${s}` : '') + location.hash);
  }

  function pills() {
    // The prefectures that have drops, most drops first (as the mockup's row of places).
    const count = {};
    for (const o of data.items) count[o.pref] = (count[o.pref] || 0) + 1;
    const prefs = Object.keys(count).sort((a, b) => count[b] - count[a]);
    const b = (label, on, attrs) => `<button type="button" aria-pressed="${on}" ${attrs}>${esc(label)}</button>`;
    $('bf-pills').innerHTML = b('Όλα', !state.mode && !state.pref, 'data-all')
      + b('Πώληση', state.mode === 'sale', 'data-mode="sale"') + b('Ενοικίαση', state.mode === 'rent', 'data-mode="rent"')
      + prefs.map((p) => b(p, state.pref === p, `data-pref="${esc(p)}"`)).join('');
    $('bf-sort').value = state.sort;
    $('bf-sort-box').hidden = false;
  }

  function clearFilters() { state.mode = ''; state.pref = ''; state.sort = 'pct'; update(); }
  function update() { writeUrl(); pills(); render(); }

  $('bf-pills').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-all')) { state.mode = ''; state.pref = ''; }
    else if (t.dataset.mode) state.mode = state.mode === t.dataset.mode ? '' : t.dataset.mode;
    else if (t.dataset.pref) state.pref = state.pref === t.dataset.pref ? '' : t.dataset.pref;
    update();
  });
  $('bf-sort').addEventListener('change', (e) => { state.sort = e.target.value; update(); });

  // The cards as an ItemList for search engines (rw-seo.js writes canonical, hreflang and the rest).
  function itemList(list) {
    let el = document.head.querySelector('script[data-seo="itemlist"]');
    if (!el) { el = Object.assign(document.createElement('script'), { type: 'application/ld+json' }); el.dataset.seo = 'itemlist'; document.head.append(el); }
    const abs = (p) => (window.RWSeo ? RWSeo.abs(p) : `https://rewize.com${p}`);
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'ItemList', name: document.title, numberOfItems: list.length,
      itemListElement: list.map((o, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(`/akinito/${o.id}`), name: `${title(o)}, ${place(o)}` })),
    });
  }

  let data = { items: [] };
  const shown = () => data.items.filter((o) => (!state.mode || o.mode === state.mode) && (!state.pref || o.pref === state.pref));
  function render() {
    const items = shown();
    tiles(items);
    const list = entries(items);
    if (SORTS[state.sort]) list.sort(SORTS[state.sort]);
    itemList(list);
    $('bf-grid').innerHTML = list.length ? list.map(card).join('')
      : '<div class="bf-empty"><p>Καμία μείωση με αυτά τα φίλτρα.</p><button class="btn" type="button" data-clear>Δες όλες τις μειώσεις</button></div>';
  }

  window.RWBFPage = { get items() { return data.items; }, render };

  $('bf-grid').addEventListener('click', onFav);
  $('bf-grid').addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) clearFilters(); });
  fetch('data/black-friday.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => {
      data = d;
      $('bf-sample').hidden = !d.sample;
      if (d.dates === false) {  // no days: no «Πιο πρόσφατη» sort either
        $('bf-sort').querySelector('option[value="recent"]').remove();
        delete SORTS.recent;
        if (state.sort === 'recent') { state.sort = 'pct'; writeUrl(); }
      }
      hero(d.items);
      pills();
      render();
    }, () => {
      $('bf-numbers').hidden = true;
      $('bf-grid').innerHTML = '<p class="bf-error">Δεν φορτώθηκαν οι μειώσεις. Δοκίμασε ξανά σε λίγο.</p>';
    });
})();
