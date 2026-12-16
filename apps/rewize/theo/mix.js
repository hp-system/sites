// Version C, "Mix". The header is rewize.com's own markup (its menus are wired here); the hero is the
// concept's search with rewize.com's copy: filters for sale or rent, or a sentence (AI αναζήτηση,
// a demo). Both open list.html with the filters. Also the featured rail, area guide and back-to-top.

const $ = (id) => document.getElementById(id);

const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }
}, { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

const rail = $('rail');
document.querySelectorAll('[data-rail]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const card = rail.querySelector('.card');
    const step = card ? card.getBoundingClientRect().width + 20 : 320;
    rail.scrollBy({ left: step * Number(btn.dataset.rail), behavior: 'smooth' });
  });
});

// Popular searches. On desktop (≥1024px, a mouse or trackpad) the row is pinned: while the section is on screen,
// scrolling down moves it sideways, one pixel across for one pixel down, then the page goes on. Elsewhere it is a
// row to swipe. The arrows move it by 60% of its width: the row itself, or, when pinned, the page.
const DESK = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
const searchesBox = $('searches');
const srail = $('srail');
let pinFrom = 0, pinDist = 0;
function pinSearches() {
  if (!searchesBox) return;
  const on = DESK.matches;
  searchesBox.classList.toggle('is-pinned', on);
  searchesBox.style.height = '';
  srail.scrollLeft = 0;
  if (!on) return;
  pinDist = Math.max(0, srail.scrollWidth - srail.clientWidth);
  const pin = searchesBox.querySelector('.searches__pin');
  const top = Math.max(80, Math.round((innerHeight - pin.offsetHeight) / 2));
  searchesBox.style.setProperty('--pin-top', `${top}px`);
  searchesBox.style.height = `${searchesBox.offsetHeight + pinDist}px`;
  pinFrom = top;
  moveSearches();
}
function moveSearches() {
  if (!searchesBox?.classList.contains('is-pinned')) return;
  // How far the pin has been held: where it would be without sticking (the section's top + its padding) vs where it is held.
  const done = pinFrom - (searchesBox.getBoundingClientRect().top + parseFloat(getComputedStyle(searchesBox).paddingTop));
  srail.scrollLeft = Math.min(pinDist, Math.max(0, done));
}
let pinFrame = 0;
addEventListener('scroll', () => { if (!pinFrame) pinFrame = requestAnimationFrame(() => { pinFrame = 0; moveSearches(); }); }, { passive: true });
addEventListener('resize', pinSearches);
DESK.addEventListener?.('change', pinSearches);
addEventListener('load', pinSearches);
pinSearches();
document.querySelectorAll('[data-srail]').forEach((btn) => btn.addEventListener('click', () => {
  const by = srail.clientWidth * 0.6 * Number(btn.dataset.srail);
  if (searchesBox.classList.contains('is-pinned')) scrollBy({ top: by, behavior: 'smooth' });
  else srail.scrollBy({ left: by, behavior: 'smooth' });
}));

const toTop = document.querySelector('.toTop');
addEventListener('scroll', () => toTop.classList.toggle('is-on', scrollY > 600), { passive: true });
toTop.addEventListener('click', (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); });

// ---------- Popups (header menus) ----------

const popups = []; // { btn, panel, onClose }
function registerPopup(btn, panel, extra = []) {
  const p = { btn, panel, extra };
  popups.push(p);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = panel.hidden;
    closePopups();
    if (open) {
      panel.hidden = false;
      extra.forEach((x) => { x.hidden = false; });
      btn.setAttribute('aria-expanded', 'true');
      btn.dispatchEvent(new CustomEvent('popup-open'));
    }
  });
  [panel, ...extra].forEach((x) => x.addEventListener('click', (e) => e.stopPropagation()));
  return p;
}
function closePopups() {
  for (const p of popups) {
    if (!p.panel.hidden) {
      p.panel.hidden = true;
      p.extra.forEach((x) => { x.hidden = true; });
      p.btn.setAttribute('aria-expanded', 'false');
    }
  }
}
document.addEventListener('click', closePopups);

// Header: mobile menu (icon turns into an X, as on rewize.com), language and user menus.
const menuBtn = $('rw-menu-btn');
const menuPath = menuBtn.querySelector('path');
menuBtn.addEventListener('click', () => {
  const panel = $('rw-menu-panel');
  panel.hidden = !panel.hidden;
  menuBtn.setAttribute('aria-expanded', String(!panel.hidden));
  menuPath.setAttribute('d', panel.hidden ? menuPath.dataset.closed : menuPath.dataset.open);
});
registerPopup($('rw-lang-btn'), $('rw-lang-menu'));
registerPopup($('rw-user-btn'), $('rw-user-menu'));

// Sign-in and sign-up (auth.js, auth.css) load with the header, so every page can open them.
(function auth() {
  if (window.RWAuth || document.querySelector('script[src="auth.js"]')) return;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'auth.css';
  document.head.appendChild(css);
  const js = document.createElement('script');
  js.src = 'auth.js';
  document.head.appendChild(js);
})();

// What an account gives (#join): both buttons open the sign-up dialog (one dialog signs in and up); signed in, a link to
// the account instead. Painted again after a sign-in here or in another tab.
const signedIn = () => { try { return !!(window.RWAuth?.session() || JSON.parse(localStorage.getItem('rw-session'))); } catch { return false; } };
function paintJoin() {
  const box = $('join');
  if (!box) return;
  const on = signedIn();
  box.querySelector('[data-join-out]').hidden = on;
  box.querySelector('[data-join-in]').hidden = !on;
}
document.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => {
  window.RWAuth?.open({ reason: b.dataset.join === 'up' ? 'για να κρατάς αναζητήσεις, αγαπημένα και ειδοποιήσεις' : '', onDone: paintJoin });
}));
paintJoin();
addEventListener('storage', (e) => { if (e.key === 'rw-session') paintJoin(); });

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopups(); });

// ---------- Search state ----------

// rewize.com's three categories, mapped onto the catalogue's property types.
const CATEGORY = {
  res: ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'],
  land: ['Οικόπεδο', 'Αγροτεμάχιο'],
  pro: ['Κατάστημα', 'Γραφείο', 'Κτήριο', 'Κτίριο', 'Βιομηχανικό Κτίριο', 'Ξενοδοχείο', 'Αποθήκη', 'Πάρκινγκ'],
};

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)}\u00A0€`;

// Price caps of the "Τιμή έως" list, as in the property list.
const PRICE_CAPS = {
  sale: [50000, 100000, 150000, 200000, 300000, 400000, 500000, 750000, 1000000, 2000000],
  rent: [300, 500, 750, 1000, 1500, 2000, 3000],
};

const state = { mode: 'sale', ai: false };
let listings = [];
let placeIndex = [];
let features = {};  // feature id -> name (data/listings.json)

const form = $('search');
const fPlace = $('f-place');
const fCat = $('f-cat');
const fBed = $('f-bed');
const fPrice = $('f-price');
const hint = $('rw-hint');
const aiInput = $('rw-ai-input');
const aiRead = $('rw-ai-read');

// ---------- Places ----------

function buildPlaces() {
  const map = new Map();
  const add = (key, label, short, test, l) => {
    if (!map.has(key)) map.set(key, { key, label, short, test, count: 0, n: RWSearch.searchKey(label) });
    map.get(key).count += 1;
  };
  for (const l of listings) {
    add(`pref|${l.pref}`, `${l.pref} - Νομός`, l.pref, (x) => x.pref === l.pref, l);
    if (l.muni) add(`muni|${l.muni}|${l.pref}`, `${l.muni}, ${l.pref} - Δήμος`, l.muni, ((m, p) => (x) => x.muni === m && x.pref === p)(l.muni, l.pref), l);
    if (l.area && l.area !== l.muni) add(`area|${l.area}|${l.muni}|${l.pref}`, `${l.area}, ${l.muni}, ${l.pref}`, l.area, ((a, m, p) => (x) => x.area === a && x.muni === m && x.pref === p)(l.area, l.muni, l.pref), l);
  }
  placeIndex = [...map.values()];
}

// The area field's panel, in the AI panel's look: before typing the places with the most listings
// ("Δημοφιλείς:"), then the matches ("Προτάσεις:"), Greek or Latin letters in either language (RWSearch.placeHit).
// Each round button: the name, what it is (Νομός, Δήμος, or an area's municipality) and its listings. A click
// puts the place in the field; typing again forgets it.
const placePanel = $('place-panel');
let chosenPlace = null;
function placePill(p) {
  const [kind, , muni] = p.key.split('|');
  const sub = kind === 'pref' ? 'Νομός' : kind === 'muni' ? 'Δήμος' : muni;
  return `<button type="button" class="place-pill" data-key="${esc(p.key)}" title="${esc(p.label)}"><span>${esc(p.short)}</span>`
    + `${sub ? `<em>${esc(sub)}</em>` : ''}<b>${num(p.count)}</b></button>`;
}
const placeMatches = (typed, n) => placeIndex.map((p) => [p, RWSearch.placeHit(p.n, typed)]).filter(([, h]) => h)
  .sort(([a, ha], [b, hb]) => (hb - ha) || b.count - a.count).slice(0, n).map(([p]) => p);
function renderPlacePanel() {
  const typed = fPlace.value.trim();
  const show = !!placeIndex.length && !state.ai && !/^\d{1,7}$/.test(typed);   // digits: a property code
  placePanel.hidden = !show;
  fPlace.setAttribute('aria-expanded', String(show));
  if (!show) return;
  // It floats over what follows, just under the field (the whole bar's width), so the hero does not move.
  const bar = $('rw-filters');
  const under = placeField.offsetTop + placeField.offsetHeight;
  placePanel.style.top = `${(bar.offsetHeight < under + 40 ? bar.offsetHeight : under) + 10}px`;   // one row: under the bar
  const short = norm(typed).length < 2;
  const items = short ? [...placeIndex].sort((a, b) => b.count - a.count).slice(0, 8) : placeMatches(typed, 12);
  placePanel.innerHTML = `<div class="place-panel__row"><span class="ai-panel__k">${short ? 'Δημοφιλείς:' : 'Προτάσεις:'}</span>`
    + (items.length ? items.map(placePill).join('') : '<span class="ai-panel__hint">Καμία περιοχή με αυτό το όνομα</span>') + '</div>';
}
const hidePlacePanel = () => { placePanel.hidden = true; fPlace.setAttribute('aria-expanded', 'false'); };
fPlace.addEventListener('focus', renderPlacePanel);
const placeField = fPlace.closest('.field');   // its label sits over part of it: a click there counts too
placeField.addEventListener('click', () => { if (placePanel.hidden) renderPlacePanel(); });
fPlace.addEventListener('input', () => { chosenPlace = null; renderPlacePanel(); });
fPlace.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePlacePanel(); });
placePanel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-key]'); if (!b) return;
  const p = placeIndex.find((x) => x.key === b.dataset.key); if (!p) return;
  chosenPlace = p.key;
  fPlace.value = RWSearch.shown(p.short);
  hint.hidden = true;
  hidePlacePanel();
});
document.addEventListener('click', (e) => { if (!placeField.contains(e.target) && !placePanel.contains(e.target)) hidePlacePanel(); });
document.addEventListener('focusin', (e) => { if (!placeField.contains(e.target) && !placePanel.contains(e.target)) hidePlacePanel(); });

// ---------- Mode: Πώληση / Ενοικίαση show the filters, AI αναζήτηση the sentence ----------

// The AI search is off for now (RWSearch.AI_SEARCH): its tab goes; sale and rent stay.
if (!RWSearch.AI_SEARCH) form.querySelector('input[name="mode"][value="ai"]').closest('label').hidden = true;
function paintMode() {
  const v = form.elements.mode.value;
  state.ai = v === 'ai';
  if (!state.ai) state.mode = v;
  $('rw-filters').hidden = state.ai;
  $('rw-ai').hidden = !state.ai;
  $('rw-ai-panel').hidden = !state.ai;
  hidePlacePanel();
  hint.hidden = true;
  fillPrices();
  fillAreaCounts();
  if (state.ai) { readAi(); aiInput.focus(); }
}
form.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener('change', paintMode));

function fillPrices() {
  const prev = fPrice.value;
  fPrice.innerHTML = '<option value="">Χωρίς όριο</option>'
    + PRICE_CAPS[state.mode].map((v) => `<option value="${v}">${euro(v)}${state.mode === 'rent' ? ' / μήνα' : ''}</option>`).join('');
  if ([...fPrice.options].some((o) => o.value === prev)) fPrice.value = prev;
}

// Bedrooms only mean something for homes.
fCat.addEventListener('change', () => {
  fBed.disabled = fCat.value !== 'res';
  if (fBed.disabled) fBed.value = '';
  fillAreaCounts();
});

// ---------- Search: opens the property list (list.html) with these filters ----------

// f: a search-core.js filter set. The list shows the AI sentence too, so people see where the filters came from.
function goList(f, { view = '', ai = '' } = {}) {
  closePopups();
  const params = RWSearch.toParams(f);
  if (view) params.set('view', view);
  if (ai) params.set('ai', ai);
  window.location.href = `list.html?${params}`;
}
const filtersHere = (patch) => ({ ...RWSearch.empty(state.mode), cat: fCat.value, ...patch });

// The area field takes a place from the list, any place name in a sentence, or a property code.
function placeFromField(text) {
  const n = norm(text);
  const order = { pref: 0, muni: 1, area: 2 };
  const l = RWSearch.latin(text);
  const exact = placeIndex.filter((p) => norm(p.short) === n || norm(p.label) === n || norm(RWSearch.shown(p.short)) === n
    || RWSearch.latin(p.short) === l || RWSearch.latin(RWSearch.enNames(p.short)) === l)
    .sort((a, b) => order[a.key.split('|')[0]] - order[b.key.split('|')[0]] || b.count - a.count);
  return exact.length ? [exact[0]] : RWSearch.placesIn(text, placeIndex);
}

function searchFilters() {
  const text = fPlace.value.trim();
  if (/^\d{1,7}$/.test(text)) { window.location.href = `https://rewize.com/akinito/${text}`; return; }
  // The place picked in the panel; else what the text names; else the best suggestion for it ("kala" → Καλαμαριάς).
  let places = chosenPlace ? placeIndex.filter((p) => p.key === chosenPlace) : text ? placeFromField(text) : [];
  if (text && !places.length) places = placeMatches(text, 1);
  if (text && !places.length) {
    hint.innerHTML = `Δεν βρήκα την περιοχή «<span translate="no">${esc(text)}</span>». Διάλεξε μία από τη λίστα ή άφησε το πεδίο κενό.`;
    hint.hidden = false;
    fPlace.focus();
    return;
  }
  goList(filtersHere({ places, max: fPrice.value ? Number(fPrice.value) : null, bed: Number(fBed.value || 0) }));
}
fPlace.addEventListener('input', () => { hint.hidden = true; });  // (the panel follows the typing above)

// ---------- AI search (demo): a sentence in Greek becomes the same filters ----------
// The proposal reads sale/rent, category, place, price, bedrooms, size and luxury with plain
// rules, and the page says so; on rewize.com an AI model would do the reading. What was
// understood shows as tags with the number of matches; the list's chips let people correct it.

function readAi() {
  const text = aiInput.value.trim();
  if (!text) { aiRead.innerHTML = ''; return null; }
  const q = RWSearch.parse(text, { placeIndex, features, mode: state.mode });
  const n = listings.length ? listings.filter((l) => RWSearch.matches(l, q)).length : null;
  aiRead.innerHTML = `<span class="ai-panel__k">Κατάλαβα:</span>${RWSearch.understood(q, features).map((t) => `<span class="ai-panel__tag">${esc(t)}</span>`).join('')}`
    + (n == null ? '' : `<span class="ai-panel__n">${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'}</span>`)
    + (n === 0 ? '<span class="ai-panel__hint">Δοκίμασε μεγαλύτερη τιμή ή ευρύτερη περιοχή.</span>' : '');
  return q;
}
aiInput.addEventListener('input', readAi);
document.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => {
  aiInput.value = b.dataset.example;
  readAi();
  aiInput.focus();
}));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!state.ai) { searchFilters(); return; }
  const q = readAi();
  if (!q) { aiInput.focus(); return; }
  goList(q, { ai: aiInput.value.trim() });
});

// ---------- Area guide ----------

const inCategory = (l) => CATEGORY[fCat.value].includes(l.type);

// Each card opens its area page (area.html); it shows how many listings that page holds for the
// selected mode and category, counted the way the page counts them (its municipality, or its area).
let areaPages = [];
function fillAreaCounts() {
  document.querySelectorAll('.area[data-slug]').forEach((card) => {
    const a = areaPages.find((x) => x.slug === card.dataset.slug);
    if (!a || !listings.length) return;
    const n = listings.filter((l) => l.mode === state.mode && inCategory(l)
      && l.pref === a.pref && l.muni === a.muni && (!a.area || l.area === a.area)).length;
    card.querySelector('.area__count').textContent =
      `${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'} ${state.mode === 'rent' ? 'προς ενοικίαση' : 'προς πώληση'}`;
  });
}
fetch(RWI18n.data('areas.json')).then((r) => r.json()).then((as) => { areaPages = as; fillAreaCounts(); }).catch(() => {});

// Popular searches (#searches): each tile's count, from the same filters as the page it opens ([data-q], a list
// query; places as "pref|Name", the only kind these tiles use).
function countSearches() {
  document.querySelectorAll('#searches [data-q]').forEach((a) => {
    const f = RWSearch.fromParams(new URLSearchParams(a.dataset.q), (key) => {
      const [level, name] = key.split('|');
      return level === 'pref' ? { key, test: (l) => l.pref === name } : null;
    });
    const n = listings.filter((l) => RWSearch.matches(l, f) && (!f.places.length || f.places.some((p) => p.test(l)))).length;
    const out = a.querySelector('[data-count]');
    if (out && n) out.textContent = `${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'}`;
  });
}

// ---------- Start ----------

fillPrices();
fetch('data/listings.json')
  .then((r) => r.json())
  .then((data) => {
    listings = data.listings;
    features = data.features || {};
    buildPlaces();
    fillAreaCounts();
    readAi();
    // About figures, from the catalogue.
    const count = { prefs: new Set(listings.map((l) => l.pref)).size, areas: new Set(listings.filter((l) => l.area).map((l) => `${l.area}|${l.muni}`)).size };
    document.querySelectorAll('[data-stat]').forEach((el) => { el.textContent = num(count[el.dataset.stat]); });
    countSearches();
  });
