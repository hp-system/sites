// Property list (list.html): filters, sort, two views (cards / cards + map) over data/listings.json.
// rewize.com gives each listing an area-level location (data/coords.json), so the map shows one
// marker per prefecture, municipality or area depending on zoom, never a pin per listing.

const $ = (id) => document.getElementById(id);
const PAGE = 24;

// Opens rewize.com in a new tab through a real link (also works inside a sandboxed frame).
function openOut(url) {
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

// ---------- Helpers ----------

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)}\u00A0€`;
function short(n) {
  if (n >= 1e6) return '€' + (n / 1e6).toLocaleString('el-GR', { maximumFractionDigits: 1 }) + 'M';
  if (n >= 1e4) return '€' + Math.round(n / 1e3) + 'K';
  return '€' + num(n);
}

// ---------- Categories, price steps ----------

const CATEGORY = {
  res: ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'],
  pro: ['Κατάστημα', 'Γραφείο', 'Κτήριο', 'Κτίριο', 'Βιομηχανικό Κτίριο', 'Ξενοδοχείο', 'Αποθήκη', 'Πάρκινγκ'],
  land: ['Οικόπεδο', 'Αγροτεμάχιο'],
};
const CAT_NAME = { res: 'Κατοικία', pro: 'Επαγγελματικό', land: 'Γη', '': 'Όλες οι κατηγορίες' };
const CAT_RESULT = { res: ['κατοικία', 'κατοικίες'], pro: ['επαγγελματικό', 'επαγγελματικά'], land: ['ακίνητο γης', 'ακίνητα γης'], '': ['ακίνητο', 'ακίνητα'] };
const PRICES = {
  sale: [50000, 100000, 150000, 200000, 300000, 400000, 500000, 750000, 1000000, 2000000],
  rent: [300, 500, 750, 1000, 1500, 2000, 3000],
};
const BEDS = [0, 1, 2, 3, 4];
const SQMS = [0, 50, 75, 100, 150, 200];

// ---------- State (mirrored in the URL, so a search can be shared) ----------

// The filters are search-core.js's filter set; sort, view and follow belong to this page.
const state = { ...RWSearch.empty(), sort: 'new', view: 'grid', follow: false };
let features = {};  // feature id -> name (data/listings.json)
let aiText = '';    // the sentence of the last AI search, kept in the URL
let listings = [];
let placeIndex = [];
let matches = [];      // after filters
let visible = [];      // after the map-bounds filter (follow mode)
let shown = 0;
// Pages of 24, as rewize.com's /akinita?page=N: page N is where the cards start, "more" appends the next page
// and moves the address to it, and numbered links below let a crawler reach every page (docs/SEO-AUDIT-2026-12.md T3).
let page = 1;
let urlPage = 0;       // ?page=N from the address, used once, when the listings are in
const LIST_TITLE = document.title;

// ---------- Places: prefecture, municipality, area, or an area-guide name ----------

function buildPlaces() {
  const map = new Map();
  const add = (key, label, short, test) => {
    if (!map.has(key)) map.set(key, { key, label, short, test, count: 0, n: RWSearch.searchKey(label) });
    map.get(key).count += 1;
  };
  for (const l of listings) {
    add(`pref|${l.pref}`, `${l.pref} - Νομός`, l.pref, ((p) => (x) => x.pref === p)(l.pref));
    if (l.muni) add(`muni|${l.muni}|${l.pref}`, `${l.muni}, ${l.pref} - Δήμος`, l.muni, ((m, p) => (x) => x.muni === m && x.pref === p)(l.muni, l.pref));
    if (l.area && l.area !== l.muni) add(`area|${l.area}|${l.muni}|${l.pref}`, `${l.area}, ${l.muni}, ${l.pref}`, l.area, ((a, m, p) => (x) => x.area === a && x.muni === m && x.pref === p)(l.area, l.muni, l.pref));
  }
  placeIndex = [...map.values()];
}
function guidePlace(name, pref) {
  const q = norm(name);
  return { key: `guide|${name}|${pref}`, label: name, short: name, n: q, count: 0,
    test: (x) => x.pref === pref && norm(`${x.muni} ${x.area}`).includes(q) };
}
function placeFromKey(key) {
  const [kind, a, b] = key.split('|');
  if (kind === 'guide') return guidePlace(a, b);
  return placeIndex.find((p) => p.key === key) || null;
}

// ---------- Filtering ----------

const inPlaces = (l) => !state.places.length || state.places.some((p) => p.test(l));
const ppsqm = (l) => (!l.ask && l.sqm > 0 ? l.price / l.sqm : null);

function filter() {
  matches = listings.filter((l) => RWSearch.matches(l, state));
  const by = state.sort;
  const price = (l) => (l.ask ? Infinity : l.price);
  if (by === 'asc') matches.sort((a, b) => price(a) - price(b));
  else if (by === 'desc') matches.sort((a, b) => (b.ask ? -1 : b.price) - (a.ask ? -1 : a.price));
  else if (by === 'sqm') matches.sort((a, b) => b.sqm - a.sqm);
  else if (by === 'ppsqm') matches.sort((a, b) => (ppsqm(a) ?? Infinity) - (ppsqm(b) ?? Infinity));
  else matches.sort((a, b) => b.id - a.id);
}

function applyBounds() {
  if (state.follow && map && state.view === 'split') {
    const b = map.getBounds();
    visible = matches.filter((l) => l.lat != null && b.contains([l.lat, l.lng]));
  } else {
    visible = matches;
  }
}

// ---------- Cards ----------

const cards = $('cards');

function card(l) {
  const price = l.ask ? 'Τιμή κατόπιν αιτήματος' : euro(l.price) + (l.mode === 'rent' ? ' / μήνα' : '');
  const per = l.mode === 'sale' && ppsqm(l) ? `<span class="card__ppsqm">${euro(Math.round(ppsqm(l)))}/τ.μ.</span>` : '';
  const chips = [];
  if (l.bed > 0) chips.push(`${l.bed} ${l.bed === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`);
  if (l.bath > 0) chips.push(`${l.bath} ${l.bath === 1 ? 'μπάνιο' : 'μπάνια'}`);
  const place = l.area && l.area !== l.pref ? `${l.area} · ${l.pref}` : l.pref;
  // The heart sits beside the card's link, not inside it (a button can't be inside a link).
  return `<article class="card" data-id="${l.id}"><a class="card__link" ${RWSearch.listingLink(l.id)}>
    <div class="card__media"><img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">${l.lux ? '<span class="badge">Luxury</span>' : ''}</div>
    <div class="card__price">${esc(price)}${per}</div>
    <div class="card__title">${esc(l.type)} ${esc(l.sqm)} τ.μ.</div>
    <div class="card__area">${esc(place)}</div>
    ${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
  </a><button type="button" class="card__fav" data-fav="${l.id}" aria-pressed="${isFav(l.id)}" aria-label="Αποθήκευση στα αγαπημένα">${HEART}</button></article>`;
}

// Signed out, every 12th place in the grid is a card about the account (11 listings, then one): 12 cells fill whole rows
// at 2, 3 and 4 columns. Three reasons take turns; the first one, with filters set, saves this very search.
const JOIN_EVERY = 11;
const JOIN_ICON = {
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
};
const JOINS = [
  { icon: 'bell', title: 'Μη χάσεις κανένα νέο ακίνητο', search: true,
    text: 'Αποθήκευσε αυτή την αναζήτηση και θα σε ειδοποιούμε μόλις μπει ακίνητο που σου ταιριάζει.',
    plain: 'Αποθήκευσε μια αναζήτηση και θα σε ειδοποιούμε μόλις μπει ακίνητο που σου ταιριάζει.' },
  { icon: 'heart', title: 'Σου άρεσε κάποιο;', text: 'Κράτα το στα αγαπημένα σου και μάθε αμέσως αν αλλάξει η τιμή του.' },
  { icon: 'pin', title: 'Δες πού ακριβώς είναι', text: 'Με λογαριασμό βλέπεις στον χάρτη την ακριβή περιοχή κάθε ακινήτου, όχι μόνο κατά προσέγγιση.' },
];
function joinCard(n) {
  const j = JOINS[n % JOINS.length];
  const save = j.search && chipTexts().length > 0;
  return `<aside class="lt-join" data-join-card="${n % JOINS.length}" aria-label="Δωρεάν λογαριασμός">
    <span class="lt-join__icon"><svg viewBox="0 0 24 24" aria-hidden="true">${JOIN_ICON[j.icon]}</svg></span>
    <p class="lt-join__eyebrow">Δωρεάν λογαριασμός</p>
    <p class="lt-join__title">${esc(j.title)}</p>
    <p class="lt-join__text">${esc(save || !j.plain ? j.text : j.plain)}</p>
    <button type="button" class="lt-join__btn" data-join-save="${save}">${save ? 'Αποθήκευση αναζήτησης' : 'Κάνε εγγραφή'}</button>
    <span class="lt-join__note">Email, κινητό και ένας κωδικός SMS</span>
  </aside>`;
}
const withJoins = (list, from) => list.map((l, i) => card(l) + (!session() && (from + i + 1) % JOIN_EVERY === 0 ? joinCard((from + i + 1) / JOIN_EVERY - 1) : '')).join('');

cards.addEventListener('click', (e) => {
  const b = e.target.closest('.lt-join__btn');
  if (!b) return;
  if (b.dataset.joinSave === 'true') needAccount('για να σε ειδοποιούμε για νέα ακίνητα σε αυτή την αναζήτηση', () => { if (!searchSaved()) toggleSearch(); });
  else needAccount('για να κρατάς αναζητήσεις, αγαπημένα και ειδοποιήσεις', () => {});
});

function renderMore() {
  const next = visible.slice(shown, shown + PAGE);
  cards.insertAdjacentHTML('beforeend', withJoins(next, shown));
  shown += next.length;
  page = Math.max(1, Math.ceil(shown / PAGE));
  const left = visible.length - shown;
  $('more').hidden = left <= 0;
  $('more').textContent = `Περισσότερα ακίνητα (${num(left)})`;
  paintPager();
}

// The view the list opens with (homes for sale, no other filter, sort or map): /akinita itself, the only
// view with pages of its own. Its address still says mode=sale&cat=res.
const DEFAULT_QS = RWSearch.toParams(RWSearch.empty()).toString();
const plainList = () => writeParams().toString() === DEFAULT_QS;
function paintPager() {
  const pages = Math.ceil(visible.length / PAGE);
  $('pager').innerHTML = plainList() && window.RWSeo ? RWSeo.pager(page, pages, (n) => (n > 1 ? `list.html?page=${n}` : 'list.html')) : '';
  // The page's listings, the ones its canonical (?page=N) shows.
  const en = RWI18n.lang === 'en';
  window.RWSeo?.items(plainList() ? visible.slice((page - 1) * PAGE, page * PAGE).map((l) => (en ? `/en/property/${l.id}` : `/akinito/${l.id}`)) : []);
}

function renderList() {
  cards.innerHTML = '';
  const pages = Math.max(1, Math.ceil(visible.length / PAGE));
  if (urlPage && listings.length) { page = Math.min(urlPage, pages); urlPage = 0; } else page = 1;
  shown = (page - 1) * PAGE;
  renderMore();
  $('empty').hidden = visible.length > 0;
  const [one, many] = CAT_RESULT[state.cat];
  const where = state.places.map((p) => p.short).join(', ');
  const inMap = state.shape ? ' στην περιοχή που σχεδίασες' : state.follow && state.view === 'split' ? ' στην περιοχή του χάρτη' : '';
  $('count').innerHTML = `${num(visible.length)} ${visible.length === 1 ? one : many} ${state.mode === 'rent' ? 'προς ενοικίαση' : 'προς πώληση'}${inMap}` +
    (where ? ` <small>· ${esc(where)}</small>` : '');
}

$('more').addEventListener('click', () => { renderMore(); writeUrl(); });

// ---------- Saving: the heart on each card, and the search itself ----------
// Both ask for an account first (auth.js), then do what was asked. What they keep shows in the
// account panel: hearts in Αγαπημένα (rw-favourites.added, as on the property page), searches in
// Οι αναζητήσεις μου (rw-searches.added, panel.js). Kept in this browser only: a demo.

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const session = () => window.RWAuth?.session() || load('rw-session', null);
let demoFavs = [];  // the demo account's favourites (data/demo-user.json): saved unless removed

function needAccount(reason, then) {
  if (session()) { then(); return; }
  window.RWAuth?.open({ reason, onDone: () => { then(); paintSaved(); } });
}

function isFav(id) {
  const fav = load('rw-favourites', {});
  if ((fav.added || []).some((f) => f.id === id)) return true;
  const s = session();
  return !!s && !s.fresh && demoFavs.includes(id) && !(fav.removed || []).includes(id);
}

function setFav(l, on) {
  const fav = load('rw-favourites', {});
  fav.added = (fav.added || []).filter((f) => f.id !== l.id);
  fav.removed = (fav.removed || []).filter((x) => x !== l.id);
  if (on) fav.added.unshift({ id: l.id, saved: new Date().toISOString().slice(0, 10), savedPrice: l.ask ? null : l.price });
  else fav.removed.push(l.id);
  keep('rw-favourites', fav);
  RWData.changed('rw-favourites', fav);
  paintSaved();
  toast(on ? 'Αποθηκεύτηκε στα αγαπημένα σου.' : 'Αφαιρέθηκε από τα αγαπημένα σου.', on ? ['favorites.html', 'Αγαπημένα'] : null);
}

function onFav(e) {
  const b = e.target.closest('[data-fav]'); if (!b) return;
  const l = listings.find((x) => x.id === Number(b.dataset.fav)); if (!l) return;
  needAccount('για να κρατήσεις το ακίνητο στα αγαπημένα σου', () => setFav(l, !isFav(l.id)));
}
cards.addEventListener('click', onFav);
$('home-card').addEventListener('click', onFav);

// A search is saved as its filters (the URL's query, as searches.html reads them).
const searchQuery = () => RWSearch.toParams(state).toString();
const ownSearches = () => load('rw-searches', {}).added || [];
const searchSaved = () => ownSearches().some((s) => s.query === searchQuery());

// A name the user can change later in Οι αναζητήσεις μου: what, where (in the page's language).
function searchName() {
  const t = (s) => window.RWI18n?.t(s) ?? s;
  const what = state.types.length ? state.types.map(t).join(', ') : t(CAT_NAME[state.cat]);
  const where = state.places.length ? state.places.map((p) => t(p.short)).join(', ') : t(state.shape ? 'Περιοχή στον χάρτη' : 'Όλη η Ελλάδα');
  return `${what}, ${where}`;
}

function toggleSearch() {
  const store = load('rw-searches', {});
  const q = searchQuery();
  if (searchSaved()) {
    store.added = ownSearches().filter((s) => s.query !== q);
    keep('rw-searches', store);
    RWData.changed('rw-searches', store);
    toast('Η αναζήτηση αφαιρέθηκε από τις αναζητήσεις σου.');
  } else {
    const newest = listings.reduce((m, l) => Math.max(m, l.id), 0);
    store.added = [{ key: `u${Date.now()}`, name: searchName(), query: q, created: new Date().toISOString().slice(0, 10), lastSeenId: newest, freq: 'daily' }, ...ownSearches()];
    keep('rw-searches', store);
    RWData.changed('rw-searches', store);
    toast('Αποθηκεύτηκε. Θα σου στέλνουμε email για νέα ακίνητα μία φορά τη μέρα.', ['searches.html', 'Οι αναζητήσεις μου']);
    window.RWApp?.post({ type: 'alertsOn' });  // the iOS app may now ask to send notifications
  }
  paintSaved();
}
$('save-search').addEventListener('click', () => needAccount('για να σε ειδοποιούμε για νέα ακίνητα σε αυτή την αναζήτηση', toggleSearch));

function paintSaved() {
  if (session()) cards.querySelectorAll('.lt-join').forEach((c) => c.remove());  // signed in: no more account cards
  document.querySelectorAll('#cards [data-fav], #home-card [data-fav]').forEach((b) => b.setAttribute('aria-pressed', String(isFav(Number(b.dataset.fav)))));
  const on = searchSaved();
  $('save-search').setAttribute('aria-pressed', String(on));
  $('save-search').querySelector('span').textContent = on ? 'Αποθηκευμένη αναζήτηση' : 'Αποθήκευση αναζήτησης';
  if (on) hideNudge();
  appBar();
}
addEventListener('storage', (e) => { if (['rw-session', 'rw-favourites', 'rw-searches'].includes(e.key)) paintSaved(); });

// ---------- "Save this search?" card ----------
// With 3 or more filters (the chips: each place, the price, the rest; not buy/rent or the category) and
// some results, 3 s after the last change a card offers to save the search: bottom right, above the tab
// bar on phones. Once a visit; "Όχι τώρα" keeps it away for 7 days. It waits while a menu, the drawer
// or a dialog is open or the user is drawing, and never shows for a search already saved.

const NUDGE_MIN = 3, NUDGE_WAIT = 3000, NUDGE_REST = 7 * 864e5;
let nudgeTimer;

const chipTexts = () => [
  ...state.places.map((p) => p.short),
  ...RWSearch.labels(state, features).map(([k, t]) => (k === 'price' ? $('price-label').textContent : t)),
];
const nudgeFits = () => chipTexts().length >= NUDGE_MIN && visible.length > 0 && !searchSaved();
function nudgeAllowed() {
  try { if (sessionStorage.getItem('rw-nudge')) return false; } catch { /* private window */ }
  return nudgeFits() && Date.now() - load('rw-nudge-off', 0) > NUDGE_REST;
}
const busy = () => pops.some((p) => !p.hidden) || !$('drawer').hidden || !!drawing || !!document.querySelector('dialog[open]');

function showNudge() {
  if (!nudgeAllowed()) return;
  if (busy()) { nudgeTimer = setTimeout(showNudge, NUDGE_WAIT); return; }
  paintNudge();
  $('nudge').hidden = false;
  try { sessionStorage.setItem('rw-nudge', '1'); } catch { /* private window */ }
}
const hideNudge = () => { $('nudge').hidden = true; };
const paintNudge = () => { $('nudge-what').innerHTML = chipTexts().map((t) => `<span>${esc(t)}</span>`).join(''); };

// After every change of filters: wait again; a card already showing follows the search, or goes.
function nudgeAfterChange() {
  clearTimeout(nudgeTimer);
  if (!$('nudge').hidden) { if (nudgeFits()) paintNudge(); else hideNudge(); return; }
  nudgeTimer = setTimeout(showNudge, NUDGE_WAIT);
}

$('nudge-save').addEventListener('click', () => {
  hideNudge();
  needAccount('για να σε ειδοποιούμε για νέα ακίνητα σε αυτή την αναζήτηση', () => { if (!searchSaved()) toggleSearch(); });
});
$('nudge-later').addEventListener('click', () => { keep('rw-nudge-off', Date.now()); hideNudge(); });
$('nudge-x').addEventListener('click', hideNudge);

function toast(text, link) {
  let t = $('lt-toast');
  if (!t) { t = document.createElement('div'); t.id = 'lt-toast'; t.className = 'lt-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = `<span>${esc(text)}</span>${link ? `<a href="${link[0]}">${esc(link[1])}</a>` : ''}`;
  t.hidden = false;
  t.style.transform = '';
  clearTimeout(t.timer);
  t.timer = setTimeout(() => { t.hidden = true; }, 5000);
  // Right after signing in, auth.js shows its own toast in the same spot: this one goes above it.
  setTimeout(() => {
    const au = document.querySelector('.au-toast:not([hidden])');
    if (au) t.style.transform = `translate(-50%, -${au.offsetHeight + 12}px)`;
  });
}

// Hovering a card lights up the map marker that contains it.
cards.addEventListener('mouseover', (e) => {
  const c = e.target.closest('.card'); if (!c) return;
  hotListing(Number(c.dataset.id));
});
cards.addEventListener('mouseleave', () => hotListing(null));

// ---------- Toolbar ----------

const pops = [...document.querySelectorAll('.pop')];
function closePops(except) {
  pops.forEach((p) => { if (p !== except) p.hidden = true; });
  document.querySelectorAll('[data-pop]').forEach((b) => b.setAttribute('aria-expanded', String(!$(`pop-${b.dataset.pop}`).hidden)));
}
document.querySelectorAll('[data-pop]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = $(`pop-${btn.dataset.pop}`);
    const open = pop.hidden;
    closePops();
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open && btn.dataset.pop === 'place') { $('place-input').value = ''; renderSugg(); setTimeout(() => $('place-input').focus(), 20); }
  });
});
pops.forEach((p) => p.addEventListener('click', (e) => e.stopPropagation()));
document.addEventListener('click', () => closePops());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });

function paintToolbar() {
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === state.mode)));
  $('mode-label').textContent = state.mode === 'rent' ? 'Ενοικίαση' : 'Αγορά';
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === state.view)));

  // Category, with counts for the current mode and places
  const base = listings.filter((l) => l.mode === state.mode && inPlaces(l));
  $('cat-opts').innerHTML = ['res', 'pro', 'land', ''].map((c) => {
    const n = c ? base.filter((l) => CATEGORY[c].includes(l.type)).length : base.length;
    return `<button type="button" role="radio" data-cat="${c}" aria-checked="${state.cat === c}"><span>${CAT_NAME[c]} <small>${num(n)}</small></span></button>`;
  }).join('');
  $('cat-label').textContent = CAT_NAME[state.cat];

  // Places
  $('place-label').textContent = state.places.length ? state.places.map((p) => p.short).join(', ') : 'Περιοχή';
  $('place-picked').innerHTML = state.places.length ? '<span class="pop__k">Επέλεξες:</span>'
    + state.places.map((p) => `<button type="button" class="chip" data-unplace="${esc(p.key)}">${esc(p.short)}<b aria-label="Αφαίρεση">×</b></button>`).join('') : '';
  renderSugg();

  // Price
  const steps = PRICES[state.mode];
  const opt = (v, sel) => `<option value="${v}"${sel ? ' selected' : ''}>${v === '' ? 'Χωρίς όριο' : euro(v) + (state.mode === 'rent' ? '/μήνα' : '')}</option>`;
  $('price-min').innerHTML = opt('', state.min == null) + steps.map((v) => opt(v, v === state.min)).join('');
  $('price-max').innerHTML = opt('', state.max == null) + steps.map((v) => opt(v, v === state.max)).join('');
  $('price-label').textContent = state.min == null && state.max == null ? 'Τιμή'
    : state.min != null && state.max != null ? `${short(state.min)} – ${short(state.max)}`
    : state.min != null ? `Από ${short(state.min)}` : `Έως ${short(state.max)}`;

  // Bedrooms, area size, luxury
  $('bed-opts').innerHTML = BEDS.map((b) => `<button type="button" role="radio" data-bed="${b}" aria-checked="${state.bed === b}">${b ? b + '+' : 'Όλα'}</button>`).join('');
  $('bed-label').textContent = state.bed ? `${state.bed}+ υπνοδωμάτια` : 'Υπνοδωμάτια';
  const moreN = DRAWER_KEYS.filter((k) => (Array.isArray(state[k]) ? state[k].length : state[k])).length;
  $('more-count').hidden = !moreN; $('more-count').textContent = moreN;
  $('map-fcount').hidden = !moreN; $('map-fcount').textContent = moreN;
  renderQuick();
  if (!$('drawer').hidden) renderDrawer();

  document.querySelector('[data-pop="cat"]').classList.toggle('is-set', state.cat !== 'res');
  document.querySelector('[data-pop="place"]').classList.toggle('is-set', state.places.length > 0);
  document.querySelector('[data-pop="price"]').classList.toggle('is-set', state.min != null || state.max != null);
  document.querySelector('[data-pop="bed"]').classList.toggle('is-set', state.bed > 0);
  $('filters-btn').classList.toggle('is-set', moreN > 0);
  appBar();
  $('sort').value = state.sort;
  $('sort-m').value = state.sort;
  $('sort-m').parentElement.classList.toggle('is-set', state.sort !== 'new');

  // Active-filter chips
  const chips = [];
  state.places.forEach((p) => chips.push([`unplace:${p.key}`, p.short]));
  RWSearch.labels(state, features).forEach(([k, t]) => chips.push([k, k === 'price' ? $('price-label').textContent : t]));
  if (state.follow && state.view === 'split') chips.push(['follow', 'Όρια χάρτη']);
  $('chips').innerHTML = chips.map(([k, t]) => `<button type="button" class="chip" data-clear="${esc(k)}">${esc(t)}<b aria-label="Αφαίρεση">×</b></button>`).join('')
    + (chips.length > 1 ? '<button type="button" class="chip chip--clear" data-clear="all">Καθαρισμός όλων</button>' : '');
}

$('cat-opts').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; state.cat = b.dataset.cat; closePops(); update(); });
$('bed-opts').addEventListener('click', (e) => { const b = e.target.closest('[data-bed]'); if (!b) return; state.bed = Number(b.dataset.bed); closePops(); update(); });
$('price-min').addEventListener('change', (e) => { state.min = e.target.value ? Number(e.target.value) : null; if (state.max != null && state.min != null && state.min > state.max) state.max = null; update(); });
$('price-max').addEventListener('change', (e) => { state.max = e.target.value ? Number(e.target.value) : null; if (state.max != null && state.min != null && state.min > state.max) state.min = null; update(); });
['sort', 'sort-m'].forEach((id) => $(id).addEventListener('change', (e) => { state.sort = e.target.value; update({ fit: false }); }));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  closePops();
  if (state.mode === b.dataset.mode) return;
  state.mode = b.dataset.mode; state.min = state.max = null; update();
}));
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-clear]'); if (!b) return;
  const k = b.dataset.clear;
  if (k === 'all') clearAll();
  else if (k.startsWith('unplace:')) state.places = state.places.filter((p) => p.key !== k.slice(8));
  else if (k === 'price') state.min = state.max = null;
  else if (k === 'follow') { state.follow = false; $('follow').checked = false; }
  else clearFilter(k);
  update();
});
// One filter back to "any": a chip's key is the filter's name, or "ft:<id>" / "near:<place>" for one item of a list.
function clearFilter(k) {
  if (k.startsWith('ft:')) state.ft = state.ft.filter((id) => id !== Number(k.slice(3)));
  else if (k.startsWith('near:')) state.near = state.near.filter((x) => x !== k.slice(5));
  else state[k] = RWSearch.empty()[k];
}
// Everything but the transaction and the category.
function clearAll() {
  Object.assign(state, RWSearch.empty(state.mode), { cat: state.cat, follow: false });
  $('follow').checked = false;
}
$('empty-clear').addEventListener('click', () => { clearAll(); state.cat = ''; update(); });

// Area search box, in the AI search's look: the chosen places as green tags ("Επέλεξες:"), the suggestions as
// round buttons that wrap ("Προτάσεις:"; before typing, the places with the most listings: "Δημοφιλείς:"). Each
// button: the name, what it is (Νομός, Δήμος, or an area's municipality) and how many listings it has.
function suggPill(p, chosen) {
  const [kind, , muni] = p.key.split('|');
  const sub = kind === 'pref' ? 'Νομός' : kind === 'muni' ? 'Δήμος' : muni;
  return `<li role="option" data-key="${esc(p.key)}" aria-selected="${chosen.has(p.key)}" title="${esc(p.label)}"><span>${esc(p.short)}</span>`
    + `${sub ? `<em>${esc(sub)}</em>` : ''}<small>${num(p.count)}</small></li>`;
}
function renderSugg() {
  const typed = $('place-input').value;
  const chosen = new Set(state.places.map((p) => p.key));
  const sugg = $('place-sugg');
  const k = $('place-sugg-k');
  let items;
  if (norm(typed).length < 2) {
    items = [...placeIndex].sort((a, b) => b.count - a.count).slice(0, 8);
    k.textContent = 'Δημοφιλείς:';
  } else {
    // Greek or Latin letters, whatever the page's language (RWSearch.placeHit).
    items = placeIndex.map((p) => [p, RWSearch.placeHit(p.n, typed)]).filter(([, h]) => h)
      .sort(([a, ha], [b, hb]) => (hb - ha) || b.count - a.count).slice(0, 16).map(([p]) => p);
    k.textContent = 'Προτάσεις:';
  }
  k.hidden = !placeIndex.length;
  sugg.innerHTML = items.length ? items.map((p) => suggPill(p, chosen)).join('')
    : (placeIndex.length ? '<li class="sugg__empty" aria-disabled="true">Καμία περιοχή με αυτό το όνομα</li>' : '');
}
$('place-input').addEventListener('input', renderSugg);
$('place-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { const li = $('place-sugg').querySelector('li[data-key]'); if (li) li.click(); e.preventDefault(); }
});
$('place-sugg').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-key]'); if (!li) return;
  const key = li.dataset.key;
  const i = state.places.findIndex((p) => p.key === key);
  if (i >= 0) state.places.splice(i, 1); else state.places.push(placeFromKey(key));
  $('place-input').value = '';
  renderSugg(); update(); $('place-input').focus();
});
$('place-picked').addEventListener('click', (e) => {
  const b = e.target.closest('[data-unplace]'); if (!b) return;
  state.places = state.places.filter((p) => p.key !== b.dataset.unplace);
  update();
});

// Property ID opens the listing on rewize.com
$('id-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = $('id-input').value.trim().replace(/^#/, '');
  const hint = $('id-hint');
  if (!/^\d{1,7}$/.test(id)) { hint.hidden = false; hint.textContent = 'Το ID ακινήτου είναι αριθμός, π.χ. 7830.'; return; }
  hint.hidden = true;
  openOut(`https://rewize.com/akinito/${id}`);
});

// ---------- Filters drawer and quick filters ----------
// Every option shows how many listings it would leave, given the other filters, and is off when none.

const DRAWER_KEYS = ['types', 'sqm', 'bath', 'floor', 'park', 'lift', 'store', 'furn', 'lux', 'cond', 'en', 'yr', 'heat', 'fuel', 'ft', 'near'];
const NUMERIC = new Set(['sqm', 'bath', 'ft']);
// The quick row follows theprosperty.com's: the filters people reach for first, where the catalogue has the data.
const QUICK = [['park', 1, 'Πάρκινγκ', 'bool'], ['lift', 1, 'Ανελκυστήρας', 'bool'], ['furn', 1, 'Επιπλωμένο', 'bool'],
  ['cond', 'Ανακαινισμένο', 'Ανακαινισμένο', 'single'], ['cond', 'Νεόδμητο', 'Νεόδμητο', 'single'],
  ['cond', 'Υπό κατασκευή', 'Υπό κατασκευή', 'single'], ['lux', 1, 'Luxury', 'bool']];
const QUICK_FEATURES = [['Ιδανικό για Φοιτητές', 'Φοιτητικό'], ['Τζάκι', 'Τζάκι'], ['Διαθέτει Κήπο', 'Κήπος']];  // [name in the catalogue, label]
const CONDITIONS = ['Νεόδμητο', 'Υπό κατασκευή', 'Ανακαινισμένο', 'Καλή κατάσταση', 'Χρήζει Ανακαίνισης'];

const countWith = (patch) => {
  const f = { ...state, ...patch };
  let n = 0;
  for (const l of listings) if (RWSearch.matches(l, f)) n++;
  return n;
};

// kind: 'single' (one value, click again to clear), 'multi' (a list, all required) or 'bool'.
function option(key, value, label, kind) {
  const on = kind === 'multi' ? state[key].includes(value) : kind === 'bool' ? state[key] : state[key] === value;
  const patch = kind === 'multi' ? { [key]: on ? state[key] : [...state[key], value] } : { [key]: kind === 'bool' ? true : value };
  const n = countWith(patch);
  return `<button type="button" class="opt" data-f="${key}" data-v="${esc(String(value))}" data-k="${kind}" aria-pressed="${on}"${!n && !on ? ' disabled' : ''}>${esc(label)} <small>${num(n)}</small></button>`;
}
const group = (title, body, note = '') => (body ? `<section class="dr-sec"><h3>${title}${note ? ` <small>${note}</small>` : ''}</h3><div class="dr-opts">${body}</div></section>` : '');

// Most frequent values first, among the listings of this transaction and category.
function frequent(values, limit) {
  const n = new Map();
  values.forEach((v) => { if (v != null && v !== '') n.set(v, (n.get(v) || 0) + 1); });
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([v]) => v);
}

function renderDrawer() {
  const pool = listings.filter((l) => l.mode === state.mode && (!state.cat || CATEGORY[state.cat].includes(l.type)));
  const types = frequent(pool.map((l) => l.type), 12);
  const heats = frequent(pool.map((l) => l.heat), 5);
  const fuels = frequent(pool.map((l) => l.fuel), 5);
  // Features, one per name (the catalogue has a few twice), leaving out what other filters already say.
  const seen = new Set(['Υπό κατασκευή', 'Προεγκατάσταση Θέρμανσης']);
  const feats = frequent(pool.flatMap((l) => l.ft || []), 40).filter((id) => features[id] && !seen.has(features[id]) && seen.add(features[id])).slice(0, 16);
  $('drawer-sections').innerHTML = [
    group('Τύπος ακινήτου', types.map((t) => option('types', t, t, 'multi')).join(''), 'ένας από αυτούς'),
    group('Εμβαδόν από', SQMS.slice(1).map((v) => option('sqm', v, `${v} τ.μ.`, 'single')).join('')),
    group('Μπάνια', [1, 2, 3].map((v) => option('bath', v, `${v}+`, 'single')).join('')),
    group('Όροφος', ['g', '1', '3'].map((v) => option('floor', v, RWSearch.FLOOR[v], 'single')).join('')),
    group('Παροχές', [['park', 'Πάρκινγκ'], ['lift', 'Ανελκυστήρας'], ['store', 'Αποθήκη'], ['furn', 'Επιπλωμένο'], ['lux', 'Luxury']]
      .map(([k, t]) => option(k, 1, t, 'bool')).join('')),
    group('Κατάσταση', CONDITIONS.map((c) => option('cond', c, c, 'single')).join('')),
    group('Ενεργειακή κλάση', RWSearch.ENERGY.slice(0, 6).map((v) => option('en', v, v, 'single')).join(''), 'ή καλύτερη'),
    group('Έτος κατασκευής', ['new', '2010', '2000', '1980'].map((v) => option('yr', v, RWSearch.YEAR[v], 'single')).join('')),
    group('Θέρμανση', heats.map((h) => option('heat', h, h, 'single')).join('')),
    group('Καύσιμο θέρμανσης', fuels.map((h) => option('fuel', h, h, 'single')).join('')),
    group('Χαρακτηριστικά', feats.map((id) => option('ft', id, RWSearch.featureLabel(features[id]), 'multi')).join(''), 'όλα όσα επιλέξεις'),
    group('Κοντά, με τα πόδια', Object.entries(RWSearch.NEAR).map(([k, t]) => option('near', k, t, 'multi')).join(''), `έως ${RWSearch.WALK} λεπτά`),
  ].join('');
  $('drawer-done').textContent = `Δες ${num(visible.length)} ${visible.length === 1 ? 'ακίνητο' : 'ακίνητα'}`;
}

function renderQuick() {
  const byName = Object.fromEntries(Object.entries(features).map(([id, name]) => [name, Number(id)]));
  const items = [...QUICK, ...QUICK_FEATURES.filter(([n]) => byName[n]).map(([n, label]) => ['ft', byName[n], label, 'multi'])];
  $('quick').innerHTML = items.map(([k, v, t, kind]) => option(k, v, t, kind)).join('');
}

function toggleOption(b) {
  const key = b.dataset.f;
  const v = NUMERIC.has(key) ? Number(b.dataset.v) : b.dataset.v;
  if (b.dataset.k === 'bool') state[key] = !state[key];
  else if (b.dataset.k === 'multi') state[key] = state[key].includes(v) ? state[key].filter((x) => x !== v) : [...state[key], v];
  else state[key] = state[key] === v ? RWSearch.empty()[key] : v;
  update();
}
['drawer-sections', 'quick'].forEach((id) => $(id).addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (b && !b.disabled) toggleOption(b);
}));

function openDrawer() {
  closePops();
  renderDrawer();
  $('drawer').hidden = false;
  document.documentElement.classList.add('has-drawer');
  $('drawer').querySelector('.lt-drawer__x').focus();
}
function closeDrawer() {
  $('drawer').hidden = true;
  document.documentElement.classList.remove('has-drawer');
  $(document.documentElement.classList.contains('lt-mapfull') ? 'map-filters' : 'filters-btn').focus();
}
$('filters-btn').addEventListener('click', (e) => { e.stopPropagation(); openDrawer(); });
$('drawer').addEventListener('click', (e) => { e.stopPropagation(); if (e.target.closest('[data-close-drawer]')) closeDrawer(); });
$('drawer-done').addEventListener('click', closeDrawer);
$('drawer-clear').addEventListener('click', () => { DRAWER_KEYS.forEach(clearFilter); update(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('drawer').hidden) closeDrawer(); });

// ---------- AI search (demo) ----------
// The sentence becomes this page's filters (search-core.js reads it with plain rules); what was
// understood shows while typing, and after the search the filters show as chips to correct.

const aiInput = $('ai-input');
const aiPop = $('ai-pop');

function readAi() {
  const text = aiInput.value.trim();
  if (!text) { $('ai-read').innerHTML = ''; return null; }
  const q = RWSearch.parse(text, { placeIndex, features, mode: state.mode });
  if (!listings.length) return q;
  const n = listings.filter((l) => RWSearch.matches(l, q)).length;
  $('ai-read').innerHTML = `<span class="ai-k">Κατάλαβα:</span>${RWSearch.understood(q, features).map((t) => `<span class="ai-tag">${esc(t)}</span>`).join('')}`
    + `<span class="ai-n">${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'}</span>`;
  return q;
}
// The AI search is off for now (RWSearch.AI_SEARCH): no box, no note, and an ?ai= in the URL is ignored.
if (!RWSearch.AI_SEARCH) $('ai-form').hidden = true;
function showAiNote() {
  $('ai-note').hidden = !aiText || !RWSearch.AI_SEARCH;
  if (aiText) { aiInput.value = aiText; $('ai-note-text').textContent = `«${aiText}»`; }
}
aiInput.addEventListener('focus', () => { closePops(); aiPop.hidden = false; readAi(); });
aiInput.addEventListener('input', readAi);
$('ai-form').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => { aiPop.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') aiPop.hidden = true; });
aiPop.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => {
  aiInput.value = b.dataset.example;
  readAi();
  aiInput.focus();
}));
$('ai-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = readAi();
  if (!q) { aiInput.focus(); return; }
  Object.assign(state, q, { follow: false });
  $('follow').checked = false;
  aiText = aiInput.value.trim();
  aiPop.hidden = true;
  aiInput.blur();
  showAiNote();
  update();
});
$('ai-note-x').addEventListener('click', () => { aiText = ''; aiInput.value = ''; showAiNote(); writeUrl(); });

// ---------- Views ----------

const main = $('main');
const mapswitch = $('mapswitch');
const narrow = () => matchMedia('(max-width: 1100px)').matches;
// On a phone (the app layer) the map is always one tap away, from cards view too.
const phone = () => matchMedia('(max-width: 760px)').matches;
// On the map, with a drawn shape, the button says how many listings the shape holds.
function switchLabel() {
  const n = visible.length;
  mapswitch.querySelector('span').textContent = !main.classList.contains('is-mapmode') ? 'Χάρτης'
    : state.shape && !drawing ? `Δες ${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'}` : 'Λίστα';
  $('map-count').textContent = `${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'}`;
  appBar();
}

// In the iOS app the search's actions are native, above the app's tabs (RWApp.bar, i18n.js): on the list
// Filters, Map and Save search; on the map List (or "Δες 12 ακίνητα" with a shape), Filters and the pen.
// They press the site's own controls, hidden there (app.css).
// Called from early paints too: drawn once the script has run (and once per burst of changes).
let appBarQueued = false;
function appBar() {
  if (!window.RWApp?.on || appBarQueued) return;
  appBarQueued = true;
  queueMicrotask(() => { appBarQueued = false; paintAppBar(); });
}
function paintAppBar() {
  const n = DRAWER_KEYS.filter((k) => (Array.isArray(state[k]) ? state[k].length : state[k])).length;
  const filters = { id: 'filters', label: 'Φίλτρα', icon: 'line.3.horizontal.decrease', kind: 'plain', badge: n || undefined, run: openDrawer };
  if (main.classList.contains('is-mapmode')) {
    RWApp.bar({ bottom: [
      { id: 'list', label: mapswitch.querySelector('span').textContent, short: 'Λίστα', icon: 'list.bullet', kind: 'plain', run: () => mapMode(false) },
      filters,
      { id: 'draw', label: 'Σχεδίασε περιοχή', icon: 'pencil.and.scribble', kind: 'icon', on: !!drawing, run: () => $('draw-btn')?.click() },
    ] });
  } else {
    const saved = searchSaved();
    RWApp.bar({ bottom: [
      filters,
      { id: 'map', label: 'Χάρτης', icon: 'map', kind: 'plain', run: () => mapMode(true) },
      { id: 'save', label: saved ? 'Αποθηκευμένη αναζήτηση' : 'Αποθήκευση αναζήτησης', icon: saved ? 'bell.fill' : 'bell', kind: 'icon', on: saved, run: () => $('save-search').click() },
    ] });
  }
}
const showSwitch = () => { mapswitch.hidden = !((state.view === 'split' && narrow()) || phone()); };

function setView(v) {
  state.view = v;
  main.classList.toggle('view-grid', v === 'grid');
  main.classList.toggle('view-split', v === 'split');
  main.classList.remove('is-mapmode');
  document.documentElement.classList.remove('lt-mapfull');
  switchLabel();
  showSwitch();
  if (v === 'split') ensureMap().then(() => { map.invalidateSize(); update(); });
  else update({ fit: false });
}
// On a phone the map opens over the whole screen, app bar and tab bar included (html.lt-mapfull): a bar
// on top (back, count, filters), the pen and the list button at the bottom, in reach of the thumb. The
// map gets a history entry, so the phone's Back closes it.
let mapEntry = false;     // the map's history entry is on top
function mapMode(on, fromHistory = false) {
  if (on && state.view !== 'split') setView('split');
  main.classList.toggle('is-mapmode', on);
  const full = on && phone();
  document.documentElement.classList.toggle('lt-mapfull', full);
  if (full && !mapEntry) { try { history.pushState({ rwMap: 1 }, '', location.href); mapEntry = true; } catch (e) { /* not in every viewer */ } }
  if (!on) {
    if (drawing) stopDraw();
    if (mapEntry && !fromHistory) history.back();
    mapEntry = false;
  }
  switchLabel();
  autoHome();
  if (on && map) setTimeout(() => { map.invalidateSize(); if (fitLater) fitToMatches(); drawMarkers(); }, 30);
  window.scrollTo({ top: 0 });
}
mapswitch.addEventListener('click', () => mapMode(!main.classList.contains('is-mapmode')));
$('map-back').addEventListener('click', () => mapMode(false));
$('map-filters').addEventListener('click', (e) => { e.stopPropagation(); openDrawer(); });
addEventListener('popstate', () => {
  if (mapEntry) { mapEntry = false; mapMode(false, true); }
  writeUrl();   // Back restored the URL from before the map; keep what was chosen on it
});
// On a phone the filters scroll away with the page; a slim bar stays with what is shown, and a tap on it
// brings the filters back (app.css places it under the app bar).
const mini = document.createElement('button');
mini.type = 'button';
mini.className = 'lt-mini';
mini.hidden = true;
mini.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg><span></span>';
document.body.append(mini);
mini.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
function showMini() {
  const out = phone() && !main.classList.contains('is-mapmode') && $('toolbar').getBoundingClientRect().bottom < 0;
  if (out) mini.querySelector('span').textContent = $('count').textContent;
  if (mini.hidden === out) mini.hidden = !out;
}
addEventListener('scroll', showMini, { passive: true });

function measureToolbar() {
  document.documentElement.style.setProperty('--tb', `${$('toolbar').offsetHeight}px`);
  document.documentElement.classList.toggle('lt-mapfull', main.classList.contains('is-mapmode') && phone());
  showSwitch();
  if (map) map.invalidateSize();
}
addEventListener('resize', measureToolbar);
new ResizeObserver(measureToolbar).observe($('toolbar'));

// ---------- Map ----------

let map = null;
let markerLayer = null;
let groups = [];          // markers currently drawn
let selectedKey = null;   // pin chosen on the map
let selectedIds = null;
let fitting = false;
let circleLayer = null;   // the circle of the chosen listing's estimated location
let baseLayer = null;     // the drawn basemap (municipalities), artifact-safe
let satLayer = null;      // satellite imagery and place names (Esri), where the page may load them
let sat = load('rw-map-sat', false) === true;
// Satellite imagery: Esri World Imagery, with Esri's place names over it. On rewize.com it needs an ArcGIS
// key and the attribution; the claude.ai preview loads no outside images, so there it reports that and goes back.
const SAT_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SAT_NAMES = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const SAT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z"/><path d="M3.5 12L12 16.5 20.5 12"/><path d="M3.5 16L12 20.5 20.5 16"/></svg>';

function ensureMap() {
  if (map) return Promise.resolve();
  map = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 6, maxZoom: 16, zoomSnap: 0.5,
    maxBounds: [[33.5, 18.5], [42.5, 30.5]], maxBoundsViscosity: 0.8 }).setView([40.6, 22.95], 10);
  map.createPane('base').style.zIndex = 250;     // under shapes and circles, whatever is added first
  const names = map.createPane('names');
  names.style.zIndex = 450; names.style.pointerEvents = 'none';
  L.control.zoom({ position: 'topright' }).addTo(map);
  circleLayer = L.layerGroup().addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  map.on('zoomend', drawMarkers);
  map.on('moveend', () => { if (state.follow && !fitting) { applyBounds(); renderList(); paintToolbar(); autoHome(); } fitting = false; });
  map.on('click', () => select(null));
  addDrawControl();
  addLayerControl();
  return fetch('data/basemap.json').then((r) => r.json()).then((geo) => {
    baseLayer = L.geoJSON(geo, { pane: 'base', interactive: false, style: { color: '#D9D5CB', weight: 0.8, fillColor: '#FBFAF7', fillOpacity: 1 } });
    setSat(sat);
  }).catch(() => setSat(sat));
}

// ---------- Satellite ----------
let satLoads = 0;
let satErrors = 0;
function addLayerControl() {
  const Ctl = L.Control.extend({ onAdd() {
    const b = L.DomUtil.create('button', 'lt-layer');
    b.type = 'button'; b.id = 'layer-btn';
    b.innerHTML = `${SAT_ICON}<span>Δορυφόρος</span>`;
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener('click', () => setSat(!sat));
    return b;
  } });
  new Ctl({ position: 'topright' }).addTo(map);
}
function setSat(on) {
  sat = on;
  keep('rw-map-sat', on);
  if (on && !satLayer) {
    const img = L.tileLayer(SAT_TILES, { maxZoom: 16 });
    img.on('tileload', () => { satLoads++; });
    img.on('tileerror', () => { if (++satErrors >= 3 && !satLoads) { setSat(false); toast('Η δορυφορική εικόνα δεν φορτώνει σε αυτή την προεπισκόπηση.'); } });
    satLayer = L.layerGroup([img, L.tileLayer(SAT_NAMES, { pane: 'names', maxZoom: 16 })]);
  }
  if (on) { satLayer.addTo(map); if (baseLayer) baseLayer.remove(); }
  else { if (satLayer) satLayer.remove(); if (baseLayer && !map.hasLayer(baseLayer)) baseLayer.addTo(map); }
  map.getContainer().classList.toggle('is-sat', on);
  circleLayer.eachLayer((c) => c.setStyle(circleStyle()));
  $('map-attr').hidden = !on;
  $('layer-btn')?.setAttribute('aria-pressed', String(on));
}

// Group level by zoom: prefecture, municipality, the area's point, then each listing at its estimated location
// (data/est.json; the area point stays in l.pt). The estimate is all the site ever has: the shape and the
// map-bounds filters use it too, so no drawing can narrow a listing down below its circle.
function levelFor(z) { return z < 8.5 ? 'pref' : z < 11 ? 'muni' : z < 14 ? 'area' : 'home'; }
function keyFor(l, level) {
  if (level === 'pref') return `pref|${l.pref}`;
  if (level === 'muni') return `muni|${l.muni}|${l.pref}`;
  if (level === 'area') return `pt|${l.pt}`;
  return `id|${l.id}`;
}
const posOf = (l, level) => (level === 'home' ? [l.lat, l.lng] : l.pt);

function drawMarkers() {
  if (!map) return;
  const level = levelFor(map.getZoom());
  const byKey = new Map();
  for (const l of matches) {
    if (l.lat == null) continue;
    const k = keyFor(l, level);   // l.pt is set with l.lat
    if (!byKey.has(k)) byKey.set(k, { key: k, items: [] });
    byKey.get(k).items.push(l);
  }
  // Declutter: biggest groups first; a group whose label box would overlap an already placed
  // one joins it (the merged marker zooms in on click; at the closest zoom it lists its listings).
  const rentTag = state.mode === 'rent' ? '/μ' : '';
  const label = (g) => {
    if (level === 'area' || level === 'home') return g.items.length === 1 ? short(g.items[0].price || 0) + rentTag : `${g.items.length} από ${short(Math.min(...g.items.map((l) => l.price || 0)))}`;
    return `${level === 'pref' ? g.items[0].pref : g.items[0].muni} ${g.items.length}`;
  };
  const box = (g) => { const w = 26 + label(g).length * 6.8; return { x0: g.pt.x - w / 2 - 3, x1: g.pt.x + w / 2 + 3, y0: g.pt.y - 18, y1: g.pt.y + 18 }; };
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const placed = [];
  for (const g of [...byKey.values()].sort((a, b) => b.items.length - a.items.length)) {
    g.lat = g.items.reduce((s, l) => s + posOf(l, level)[0], 0) / g.items.length;
    g.lng = g.items.reduce((s, l) => s + posOf(l, level)[1], 0) / g.items.length;
    g.pt = map.latLngToLayerPoint([g.lat, g.lng]);
    g.box = box(g);
    g.own = g.items.slice();   // before any merge: what a click zooms to
    const host = placed.find((h) => hit(h.box, g.box));
    if (host) { host.items.push(...g.items); host.merged = (host.merged || 0) + 1; host.box = box(host); }
    else placed.push(g);
  }
  markerLayer.clearLayers();
  groups = [];
  const rent = state.mode === 'rent' ? '/μ' : '';
  for (const g of placed) {
    const { key, items } = g;
    const priced = items.filter((l) => !l.ask).map((l) => l.price);
    const from = priced.length ? Math.min(...priced) : null;
    // Price pins: a listing, or an area's point (several: "N από €X"); at the listing level a merged pin too.
    const isArea = level === 'home' || (level === 'area' && !g.merged);
    let html;
    if (isArea) {
      html = items.length === 1
        ? `<div class="pin__b">${items[0].ask ? 'Κατόπιν αιτήματος' : short(items[0].price) + rent}</div>`
        : `<div class="pin__b"><b>${items.length}</b>${from != null ? `<em>από ${short(from)}${rent}</em>` : ''}</div>`;
    } else {
      const name = level === 'pref' ? items[0].pref : level === 'muni' ? items[0].muni : (items[0].area || items[0].muni);
      html = `<div class="pin__b">${esc(name)}${g.merged ? ' <em>κ.ά.</em>' : ''} <b>${num(items.length)}</b></div>`;
    }
    const cls = `pin${isArea ? '' : ' pin--group'}${key === selectedKey ? ' is-sel' : ''}`;
    const m = L.marker([g.lat, g.lng], { icon: L.divIcon({ className: cls, html, iconSize: [0, 0] }), keyboard: true, title: areaName(items[0], level) + (g.merged ? ` και ${g.merged} ακόμη` : ''), riseOnHover: true });
    m.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      if (items.length === 1) dive(items[0]);
      else if (level === 'home' && map.getZoom() >= map.getMaxZoom() - 0.25) select(key, items);   // can't come closer
      else zoomTo(level === 'home' ? items : g.own, level);
    });
    const ids = new Set(items.map((l) => l.id));
    m.on('mouseover', () => hotCards(ids));
    m.on('mouseout', () => hotCards(selectedIds));
    m.addTo(markerLayer);
    groups.push({ key, items, marker: m, ids });
  }
  if (homeAuto) hotListing(Number(homeBox.dataset.id));   // the pin of the one listing on the map
}
function areaName(l, level) {
  if (level === 'pref') return l.pref;
  if (level === 'muni') return `${l.muni}, ${l.pref}`;
  return l.area && l.area !== l.muni ? `${l.area}, ${l.muni}` : l.muni;
}

function hotListing(id) {
  for (const g of groups) g.marker.getElement()?.classList.toggle('is-hot', id != null && g.ids.has(id));
}
// Hovering a marker lights up its cards in the list.
function hotCards(ids) {
  cards.querySelectorAll('.card').forEach((c) => c.classList.toggle('is-hot', !!ids && ids.has(Number(c.dataset.id))));
}

let fitLater = false;     // a fit asked for while the map was hidden (a phone in list view): done on opening
function fitToMatches() {
  if (!map) return;
  if (!map.getContainer().offsetWidth) { fitLater = true; return; }
  fitLater = false;
  const pts = matches.filter((l) => l.lat != null).map((l) => [l.lat, l.lng]);
  if (!pts.length) return;
  fitting = true;
  map.fitBounds(L.latLngBounds(pts).pad(0.12), { maxZoom: 13, animate: false });
}

// Several listings: zoom in on them (merged neighbours separate on the way). An area's point dives to the
// listing level, where each one stands at its estimated location.
function zoomTo(items, level) {
  const b = L.latLngBounds(items.map((l) => (level === 'area' || level === 'home' ? [l.lat, l.lng] : l.pt)));
  const fit = b.getNorthEast().equals(b.getSouthWest()) ? null : map.getBoundsZoom(b.pad(0.3));
  let z = Math.max(map.getZoom() + 1.5, fit ?? map.getZoom() + 2);
  if (level === 'area') z = Math.max(z, 14.5);
  map.flyTo(b.getCenter(), Math.min(map.getMaxZoom(), z), { duration: 0.6 });
}
// One listing: choose it (its card and circle) and bring the whole circle into view, clear of the card.
function dive(l) {
  select(`id|${l.id}`, [l]);
  const b = L.latLng(l.lat, l.lng).toBounds((l.er || 250) * 2.4);
  const pad = { paddingTopLeft: [24, phone() ? 80 : 40], paddingBottomRight: [24, phone() ? 200 : 140], maxZoom: 16, duration: 0.6 };
  if (map.getZoom() < 14 || !map.getBounds().contains(b)) map.flyToBounds(b, pad);
}
function select(key, items) {
  selectedKey = key;
  selectedIds = key ? new Set(items.map((l) => l.id)) : null;
  showHome(key ? items : null);
  hotCards(selectedIds);
  drawMarkers();
  if (!key) autoHome();
}

// Card at the bottom of the map: the listing of a chosen pin, one tap from its page, with its circle on the
// map; several in a row to swipe when a pin at the closest zoom still holds more than one. It also shows by
// itself when the map, in map mode, holds just one.
const homeBox = $('home-card');
let homeAuto = false;     // shown because the map holds one listing, not by a tap on its pin
function homeItem(l) {
  const price = l.ask ? 'Τιμή κατόπιν αιτήματος' : euro(l.price) + (l.mode === 'rent' ? ' / μήνα' : '');
  const per = l.mode === 'sale' && ppsqm(l) ? `<span class="card__ppsqm">${euro(Math.round(ppsqm(l)))}/τ.μ.</span>` : '';
  const place = l.area && l.area !== l.pref ? `${l.area} · ${l.pref}` : l.pref;
  return `<div class="hc__one"><a class="hc__link" ${RWSearch.listingLink(l.id)}>
    <img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="">
    <span class="hc__body">
      <span class="card__price">${esc(price)}${per}</span>
      <span class="card__title">${esc(l.type)} ${esc(l.sqm)} τ.μ.</span>
      <span class="card__area">${esc(place)}</span>
      ${l.er ? `<span class="hc__est">Κατά προσέγγιση · ${num(l.er)} μ.</span>` : ''}
    </span>
  </a><button type="button" class="hc__fav" data-fav="${l.id}" aria-pressed="${isFav(l.id)}" aria-label="Αποθήκευση στα αγαπημένα">${HEART}</button></div>`;
}
// The circle: brand green on the drawn map; white with the light green over satellite imagery.
const circleStyle = () => (sat ? { color: '#FFFFFF', weight: 2, dashArray: '6 6', fillColor: '#39ABB4', fillOpacity: 0.22 }
  : { color: '#25767C', weight: 2, dashArray: '6 6', fillColor: '#25767C', fillOpacity: 0.12 });
function showHome(items, auto = false) {
  const list = !items ? [] : Array.isArray(items) ? items : [items];
  homeAuto = list.length === 1 && auto;
  circleLayer?.clearLayers();
  if (!list.length) { homeBox.hidden = true; homeBox.innerHTML = ''; return; }
  homeBox.innerHTML = list.map(homeItem).join('');
  homeBox.classList.toggle('is-many', list.length > 1);
  homeBox.dataset.id = list[0].id;
  homeBox.scrollLeft = 0;
  homeBox.hidden = false;
  const l = list[0];
  if (list.length === 1 && l.er && circleLayer) {
    L.circle([l.lat, l.lng], { radius: l.er, ...circleStyle(), interactive: false }).addTo(circleLayer);
  }
  if (homeAuto) hotListing(l.id);
}
function autoHome() {
  const one = main.classList.contains('is-mapmode') && !drawing && visible.length === 1 && visible[0].lat != null;
  if (one) { if (selectedKey == null) showHome(visible[0], true); }
  else if (homeAuto) showHome(null);
}

// ---------- Drawing an area on the map (as on spitogatos.gr) ----------
// The pen button starts a shape. With a mouse each click adds a corner, a click on the first corner (or a
// double click) closes it. On a touch screen the finger draws the outline freehand, as with a pencil, and
// lifting it closes the shape (simplified to at most 24 corners); two fingers still move and zoom the map. The shape then filters the list (state.shape, search-core.js); its corners and the middle
// of its sides drag to change it, and × removes it.

let drawing = null;     // corners while drawing, [[lat, lng], …]; null when not drawing
let cursor = null;      // where the pointer is while drawing, for the line to the next corner
let freehand = false;   // drawing by finger (a touch screen)
let stroke = null;      // the finger's line so far: { id, pts: [container points] }
let shapeLayer = null;
const PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z"/><path d="M13.5 7.5l3 3"/><path d="M14 20h6"/></svg>';
const roundPt = (ll) => [Math.round(ll.lat * 1e5) / 1e5, Math.round(ll.lng * 1e5) / 1e5];
const SHAPE = { color: '#25767C', weight: 2.5, fillColor: '#25767C', fillOpacity: 0.16, interactive: false };
const handle = (cls) => L.divIcon({ className: `lt-vx ${cls}`, iconSize: [0, 0] });

function addDrawControl() {
  shapeLayer = L.layerGroup().addTo(map);
  const Draw = L.Control.extend({ onAdd() {
    const b = L.DomUtil.create('button', 'lt-draw');
    b.type = 'button'; b.id = 'draw-btn';
    b.innerHTML = `${PEN}<span>Σχεδίασε περιοχή</span>`;
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener('click', () => (drawing ? stopDraw() : startDraw()));
    return b;
  } });
  new Draw({ position: 'topright' }).addTo(map);
  map.on('click', (e) => {
    if (!drawing || freehand) return;
    const p = map.latLngToContainerPoint(e.latlng);
    const at = (i) => map.latLngToContainerPoint(drawing[i]);
    if (drawing.length >= 3 && p.distanceTo(at(0)) < 18) { finishDraw(); return; }
    if (drawing.length && p.distanceTo(at(drawing.length - 1)) < 6) return;   // the second click of a double click
    drawing.push(roundPt(e.latlng));
    paintShape();
  });
  map.on('dblclick', () => { if (drawing && drawing.length >= 3) finishDraw(); });
  map.on('moveend', () => { if (state.shape && !drawing) paintShape(); });
  map.on('mousemove', (e) => { if (drawing && drawing.length) { cursor = e.latlng; paintDraft(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawing) stopDraw(); });
  $('draw-hint').querySelector('button').addEventListener('click', stopDraw);
  addFreehand();
  paintShape();
}

function addFreehand() {
  const box = map.getContainer();
  const at = (e) => map.mouseEventToContainerPoint(e);
  box.addEventListener('pointerdown', (e) => {
    if (!drawing || !freehand || e.target.closest('.leaflet-control, .lt-maptop, .lt-drawhint, .lt-map__follow')) return;
    if (stroke) { stroke = null; drawing = []; paintShape(); return; }   // a second finger: it is a pinch, not a line
    stroke = { id: e.pointerId, pts: [at(e)] };
    drawing = [roundPt(map.containerPointToLatLng(stroke.pts[0]))];
    paintShape();
  });
  box.addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const p = at(e);
    if (p.distanceTo(stroke.pts[stroke.pts.length - 1]) < 4) return;
    stroke.pts.push(p);
    const ll = map.containerPointToLatLng(p);
    drawing.push([ll.lat, ll.lng]);
    if (draft) draft.addLatLng(ll);
  });
  const lift = (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const pts = stroke.pts;
    stroke = null;
    const b = L.bounds(pts);
    if (pts.length < 6 || b.getSize().x + b.getSize().y < 60) { drawing = []; paintShape(); return; }   // a tap or a scribble
    let simple = pts, tol = 2;
    while (simple.length > 24) { simple = L.LineUtil.simplify(pts, tol); tol *= 1.5; }
    if (simple.length > 3 && simple[0].distanceTo(simple[simple.length - 1]) < 16) simple.pop();   // the line came back to its start
    if (simple.length < 3) { drawing = []; paintShape(); return; }
    drawing = simple.map((p) => roundPt(map.containerPointToLatLng(p)));
    finishDraw();
  };
  box.addEventListener('pointerup', lift);
  box.addEventListener('pointercancel', lift);
}

function startDraw() {
  drawing = []; cursor = null;
  freehand = matchMedia('(pointer: coarse)').matches;
  select(null);
  map.doubleClickZoom.disable();
  if (freehand) map.dragging.disable();   // one finger draws; two still pinch
  paintShape();
  appBar();
}
function stopDraw() {
  drawing = null; cursor = null; stroke = null;
  map.doubleClickZoom.enable();
  map.dragging.enable();
  paintShape();
  autoHome();
  appBar();
}
function finishDraw() {
  const pts = drawing;
  stopDraw();
  state.shape = pts;
  update({ fit: false });
}

// The line being drawn: corners so far, then on to the pointer.
let draft = null;
function paintDraft() {
  if (!draft) return;
  draft.setLatLngs(cursor ? [...drawing, cursor] : drawing);
}

function paintShape() {
  if (!shapeLayer) return;
  shapeLayer.clearLayers();
  draft = null;
  const panel = $('map-panel');
  panel.classList.toggle('is-drawing', !!drawing);
  panel.classList.toggle('is-freehand', !!drawing && freehand);
  panel.classList.toggle('has-shape', !!state.shape && !drawing);
  const btn = $('draw-btn');
  if (btn) btn.setAttribute('aria-pressed', String(!!drawing));
  const hint = $('draw-hint');
  hint.hidden = !drawing;
  if (drawing) {
    hint.querySelector('span').textContent = freehand
      ? (drawing.length ? 'Άφησε το δάχτυλο για να κλείσει το σχήμα' : 'Σχεδίασε με το δάχτυλο γύρω από την περιοχή που θες')
      : drawing.length >= 3 ? 'Πάτα στο πρώτο σημείο για να κλείσεις το σχήμα'
      : 'Πάτα στον χάρτη γύρω από την περιοχή που θες';
    draft = L.polyline(drawing, SHAPE).addTo(shapeLayer);
    paintDraft();
    if (!freehand) drawing.forEach((pt, i) => {
      const m = L.marker(pt, { icon: handle(i === 0 ? 'lt-vx--first' : ''), interactive: i === 0 && drawing.length >= 3, keyboard: false }).addTo(shapeLayer);
      if (i === 0) m.on('click', finishDraw);
    });
  } else if (state.shape) {
    const pts = state.shape.map((p) => [...p]);
    const poly = L.polygon(pts, SHAPE).addTo(shapeLayer);
    const commit = () => { state.shape = pts.map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]); update({ fit: false }); };
    // Corners drag; the middle of each side drags out a new corner.
    pts.forEach((pt, i) => {
      const m = L.marker(pt, { icon: handle(''), draggable: true, keyboard: false, title: 'Σύρε για να αλλάξεις το σχήμα' }).addTo(shapeLayer);
      m.on('drag', (e) => { pts[i] = [e.latlng.lat, e.latlng.lng]; poly.setLatLngs(pts); });
      m.on('dragend', commit);
    });
    pts.forEach((pt, i) => {
      const nx = pts[(i + 1) % pts.length];
      const m = L.marker([(pt[0] + nx[0]) / 2, (pt[1] + nx[1]) / 2], { icon: handle('lt-vx--mid'), draggable: true, keyboard: false }).addTo(shapeLayer);
      m.on('dragstart', () => pts.splice(i + 1, 0, [...pt]));
      m.on('drag', (e) => { pts[i + 1] = [e.latlng.lat, e.latlng.lng]; poly.setLatLngs(pts); });
      m.on('dragend', commit);
    });
    // × above the highest corner, as on spitogatos.gr, or the next highest where the map's own buttons
    // would cover it; failing all, in the middle of the shape.
    const mapBox = $('map').getBoundingClientRect();
    const covers = [...$('map-panel').querySelectorAll('.lt-map__follow, .lt-maptop, .leaflet-control')].map((el) => el.getBoundingClientRect());
    const free = (pt) => {
      const c = map.latLngToContainerPoint(pt);
      const x0 = mapBox.left + c.x + 2, y0 = mapBox.top + c.y - 50;   // where the × sits (list.css)
      return y0 > mapBox.top + 4 && !covers.some((r) => x0 < r.right && r.left < x0 + 40 && y0 < r.bottom && r.top < y0 + 40);
    };
    const y = (pt) => map.latLngToContainerPoint(pt).y;
    const top = pts.filter(free).sort((a, b) => y(a) - y(b))[0] || poly.getBounds().getCenter();
    const x = L.marker(top, { icon: L.divIcon({ className: 'lt-shape-x', html: '<button type="button" aria-label="Διαγραφή σχήματος">×</button>', iconSize: [0, 0] }), keyboard: false, zIndexOffset: 1000 }).addTo(shapeLayer);
    x.on('click', () => { state.shape = null; update({ fit: false }); });
  }
  switchLabel();
}

$('follow').addEventListener('change', (e) => { state.follow = e.target.checked; update({ fit: false }); });

// ---------- URL state ----------

function readUrl() {
  const p = RWRoute.params();
  Object.assign(state, RWSearch.fromParams(p, placeFromKey));
  if (['asc', 'desc', 'sqm', 'ppsqm'].includes(p.get('sort'))) state.sort = p.get('sort');
  if (p.get('view') === 'split') state.view = 'split';
  aiText = RWSearch.AI_SEARCH ? p.get('ai') || '' : '';
  urlPage = Math.max(1, parseInt(p.get('page'), 10) || 1);
}
function writeParams() {
  const p = RWSearch.toParams(state);
  if (aiText) p.set('ai', aiText);
  if (state.sort !== 'new') p.set('sort', state.sort);
  if (state.view === 'split') p.set('view', 'split');
  return p;
}
function writeUrl() {
  const p = writeParams();
  const plain = p.toString() === DEFAULT_QS;
  if (plain && page > 1) p.set('page', page);
  try { RWRoute.setParams(p, { hash: false }); } catch (e) { /* not available in every viewer */ }
  // The head follows: page N canonical to itself, a filtered view noindex (as rw-seo.js decides on load).
  document.title = plain && page > 1 ? `${LIST_TITLE} · σελίδα ${page}` : LIST_TITLE;
  if (window.RWSeo) {
    const pg = plain && page > 1 ? `?page=${page}` : '';
    RWSeo.set({ el: `/akinita${pg}`, en: `/en/properties${pg}`, noindex: !plain });
  }
}

// ---------- Update cycle ----------

function update({ fit = true } = {}) {
  filter();
  if (fit && !state.follow) fitToMatches();
  applyBounds();
  renderList();
  paintToolbar();
  selectedKey = null; selectedIds = null; showHome(null);
  drawMarkers();
  autoHome();
  paintShape();
  writeUrl();
  paintSaved();
  nudgeAfterChange();
}

readUrl();
fetch('data/demo-user.json').then((r) => r.json()).then((d) => { demoFavs = (d.favourites || []).map((f) => f.id); paintSaved(); }).catch(() => {});
// Estimated locations (tools/est_locations.py): [lat, lng, radius m, kind]; the area point moves to l.pt.
const estimates = fetch('data/est.json').then((r) => r.json()).catch(() => ({}));
fetch('data/listings.json')
  .then((r) => r.json())
  .then((data) => estimates.then((est) => [data, est]))
  .then(([data, est]) => {
    listings = data.listings;
    for (const l of listings) {
      if (l.lat == null) continue;
      l.pt = [l.lat, l.lng];
      const e = est[l.id];
      if (e) { l.lat = e[0]; l.lng = e[1]; l.er = e[2]; }
    }
    features = data.features || {};
    buildPlaces();
    readUrl();   // again, now that place keys can be resolved
    showAiNote();
    measureToolbar();
    setView(state.view);
  })
  .catch(() => {
    $('count').textContent = 'Ο κατάλογος δεν φορτώθηκε.';
  });
