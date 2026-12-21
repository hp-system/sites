// Area page (area.html?a=<slug>): one template for rewize.com's area pages. The article, photo and
// video come from rewize.com (data/areas.json, made by tools/fetch_areas.py); everything with a
// number in it (prices, counts, the cards, the FAQ answers) is worked out here from the catalogue
// snapshot, so it matches the list page. Also writes the page's title, description, canonical URL
// and structured data (BreadcrumbList, ItemList, FAQPage), which rewize.com renders on the server.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(Math.round(n))}\u00A0€`;
const range = (a, b) => (a === b ? euro(a) : `${num(a)} – ${euro(b)}`);
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
// Round a typical price to something a person would say (297.500 €, not 297.312 €).
const roundPrice = (n) => Math.round(n / (n >= 100000 ? 2500 : 500)) * (n >= 100000 ? 2500 : 500);
const { CATEGORY, norm } = RWSearch;
const isHome = (l) => CATEGORY.res.includes(l.type);
const ppsqm = (l) => (!l.ask && l.sqm > 0 ? l.price / l.sqm : null);
const PAGE_CARDS = 6;

let listings = [];
let areas = [];
let page;          // this page's entry of data/areas.json
let here = [];     // the listings of this page's place
let place;         // the place filter for list.html: {key, test}
let fallback = false;  // the area has no listings of its own: the municipality's are shown
let tab = 'sale';
let snapshot = '';

// "στην Καλαμαριά", "στη Θέρμη", "στο Φάληρο", "στα Εξάρχεια", "στον Εύοσμο": the place's name with
// the article Greek needs. Gender from the first word (Άνω/Κάτω skipped); a few names need saying.
const IN = { 'Σύνταγμα': 'στο Σύνταγμα', 'Χαριλάου': 'στη Χαριλάου', 'Μπότσαρη Θεσσαλονίκης': 'στου Μπότσαρη', '25ης Μαρτίου': 'στην 25ης Μαρτίου' };
const keepN = (w) => /^([αεηιουω]|κ|π|τ|ξ|ψ|μπ|ντ|γκ|τσ|τζ)/.test(norm(w));  // the final -ν of στην stays before these
function inName(name) {
  if (IN[name]) return IN[name];
  const words = name.split(/\s+/);
  const w = norm(words.find((x) => !/^(ανω|κατω)$/.test(norm(x))) || words[0]);
  if (/οσ$/.test(w)) return `στον ${words.map((x) => x.replace(/ος$/, 'ο')).join(' ')}`;  // Εύοσμος → στον Εύοσμο
  if (/εια$/.test(w)) return `στα ${name}`;
  if (/(ο|ι|μα)$/.test(w)) return `στο ${name}`;
  return `${keepN(name) ? 'στην' : 'στη'} ${name}`;
}

function placeOf(p) {
  if (p.area && !fallback) {
    return { key: `area|${p.area}|${p.muni}|${p.pref}`, test: (l) => l.pref === p.pref && l.muni === p.muni && l.area === p.area };
  }
  return { key: `muni|${p.muni}|${p.pref}`, test: (l) => l.pref === p.pref && l.muni === p.muni };
}

const listUrl = (extra = {}) => {
  const f = { ...RWSearch.empty(extra.mode || 'sale'), places: [place], ...extra };
  return `list.html?${RWSearch.toParams(f)}`;
};

// ---------- Numbers ----------

function stats(ls) {
  const sale = ls.filter((l) => l.mode === 'sale' && isHome(l) && !l.ask);
  const rent = ls.filter((l) => l.mode === 'rent' && isHome(l) && !l.ask);
  const per = sale.map(ppsqm).filter(Boolean);
  const prices = sale.map((l) => l.price);
  const rents = rent.map((l) => l.price);
  return {
    sale, rent,
    saleMin: prices.length ? Math.min(...prices) : null, saleMax: prices.length ? Math.max(...prices) : null,
    ppsqm: median(per), price: median(prices), sqm: median(sale.map((l) => l.sqm).filter((x) => x > 0)),
    rentMin: rents.length ? Math.min(...rents) : null, rentMax: rents.length ? Math.max(...rents) : null,
    sizes: ls.filter((l) => isHome(l) && l.sqm > 0).map((l) => l.sqm),
    beds: [...new Set(ls.filter((l) => isHome(l) && l.bed > 0).map((l) => l.bed))].sort((a, b) => a - b),
    types: [...new Set(ls.filter(isHome).map((l) => l.type))],
  };
}

// ---------- Rendering ----------

// The place a title names it by, where the name alone is ambiguous or rewize.com's own title adds it
// ("Φάληρο Θεσσαλονίκης", not the Φάληρο of Athens): docs/SEO-AUDIT-2026-12.md O4.
const IN_CITY = {
  martiou: 'th', faliro: 'th', ippokrateio: 'th', 'ano-toumpa': 'th', charilaou: 'th', 'kato-toumpa': 'th', pylaia: 'th',
  'nea-elvetia': 'th', 'agios-dimitrios': 'th', 'nea-paralia': 'th', evosmos: 'th', stavroupoli: 'th', thermi: 'th',
  'nea-krini': 'kal', karabournaki: 'kal', syntagma: 'ath',
};
const CITY = { th: ['Θεσσαλονίκης', 'Thessaloniki'], kal: ['Καλαμαριάς', 'Kalamaria'], ath: ['Αθήνας', 'Athens'] };
function titleName(p) {
  const c = CITY[IN_CITY[p.slug]];
  if (!c) return p.name;
  return RWI18n.lang === 'en' ? `${p.name}, ${c[1]}` : `${p.name} ${c[0]}`;
}

function render() {
  const p = page;
  const name = p.name;
  const named = titleName(p);
  const inTxt = inName(name);
  const s = stats(here);
  const pref = stats(listings.filter((l) => l.pref === p.pref));
  const saleN = here.filter((l) => l.mode === 'sale').length;
  const rentN = here.filter((l) => l.mode === 'rent').length;
  const muniName = p.muni;  // already genitive: Καλαμαριάς, Αθηνών

  // Head: what rewize.com sends from the server, written here for the concept.
  let desc = [
    `Ακίνητα ${inTxt}`,
    s.saleMin != null ? ` προς πώληση από ${euro(s.saleMin)}${s.ppsqm ? ` (διάμεση ${euro(s.ppsqm)}/τ.μ.)` : ''}` : '',
    s.rentMin != null ? `${s.saleMin != null ? ' και' : ''} προς ενοικίαση από ${euro(s.rentMin)}` : '',
    '. Πραγματικές φωτογραφίες και οδηγός της περιοχής.',
  ].join('');
  // No listings here today: the guide's own opening says more than a bare line (120–155 characters).
  const guide = String(p.desc || '').replace(/\s+/g, ' ').trim();
  if (s.saleMin == null && s.rentMin == null && guide.length > 100) desc = guide.length > 155 ? `${guide.slice(0, 154).replace(/\s+\S*$/, '')}…` : guide;
  // Over 60 characters the "€/τ.μ." goes (as on rewize.com), so the title is not cut in the results.
  const long = `${named}: ακίνητα & τιμές €/τ.μ. | ReWize`;
  document.title = long.length > 60 ? `${named}: ακίνητα & τιμές | ReWize` : long;
  document.querySelector('meta[name="description"]').content = desc;
  $('ar-canonical').href = `https://rewize.com/areas/${p.slug}`;
  RWSeo.set({ el: `/areas/${p.slug}`, en: `/en/areas/${p.slug}`, image: p.img });

  // Breadcrumbs
  const crumbs = [['Αρχική', 'mix.html'], ['Περιοχές', 'areas.html']];
  if (p.area && p.muni !== 'Θεσσαλονίκης') crumbs.push([`Δήμος ${p.muni}`, `list.html?${RWSearch.toParams({ ...RWSearch.empty(), places: [{ key: `muni|${p.muni}|${p.pref}` }] })}`]);
  crumbs.push([name, null]);
  $('ar-crumbs').innerHTML = crumbs.map(([t, h]) => `<li>${h ? `<a href="${esc(h)}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}</li>`).join('');

  // Hero
  $('ar-img').src = p.img;
  $('ar-img').alt = name;
  $('ar-title').innerHTML = `${esc(named)}: <span class="soft">ακίνητα και τιμές</span>`;
  $('ar-lead').textContent = fallback
    ? `Αυτή τη στιγμή δεν έχουμε ακίνητα ${inTxt}. Δείτε τα ακίνητα του Δήμου ${muniName} και διαβάστε τον οδηγό μας για την περιοχή.`
    : [
      `${plural(here.length, 'ακίνητο', 'ακίνητα')} ${inTxt}`,
      s.saleMin != null ? `: κατοικίες προς πώληση από ${euro(s.saleMin)}${s.ppsqm ? ` (διάμεση τιμή ${euro(s.ppsqm)}/τ.μ.)` : ''}` : '',
      s.rentMin != null ? `${s.saleMin != null ? ' και' : ':'} προς ενοικίαση από ${euro(s.rentMin)} τον μήνα` : '',
      '. Με πραγματικές φωτογραφίες, και ό,τι χρειάζεται να ξέρεις για την περιοχή.',
    ].join('');
  $('ar-cta').innerHTML = [
    saleN ? `<a class="btn" href="${esc(listUrl({ mode: 'sale', cat: '' }))}">Προς πώληση <small>${num(saleN)}</small></a>` : '',
    rentN ? `<a class="btn btn--ghost" href="${esc(listUrl({ mode: 'rent', cat: '' }))}">Προς ενοικίαση <small>${num(rentN)}</small></a>` : '',
  ].join('');

  // In numbers
  $('stats-title').innerHTML = `${esc(fallback ? `Δήμος ${muniName}` : name)} <span class="soft">σε αριθμούς</span>`;
  $('stats-note').textContent = `Ζητούμενες τιμές κατοικιών από ${num(s.sale.length + s.rent.length)} αγγελίες της ReWize · ${snapshot}`;
  const diff = s.ppsqm && pref.ppsqm ? Math.round((s.ppsqm / pref.ppsqm - 1) * 100) : null;
  const tiles = [
    s.saleMin != null && [range(s.saleMin, s.saleMax), 'τιμές πώλησης', plural(s.sale.length, 'κατοικία προς πώληση', 'κατοικίες προς πώληση')],
    s.ppsqm && [`${euro(s.ppsqm)}/τ.μ.`, 'διάμεση ζητούμενη τιμή',
      diff == null ? '' : `${diff === 0 ? 'ίδια με' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}% από`} τον νομό ${p.pref} (${euro(pref.ppsqm)}/τ.μ.)`],
    s.price && [euro(roundPrice(s.price)), 'τυπική κατοικία', s.sqm ? `διάμεσο εμβαδόν ${num(Math.round(s.sqm))} τ.μ.` : ''],
    s.rentMin != null && [range(s.rentMin, s.rentMax), 'ενοίκιο / μήνα', plural(s.rent.length, 'κατοικία προς ενοικίαση', 'κατοικίες προς ενοικίαση')],
  ].filter(Boolean);
  $('ar-tiles').innerHTML = tiles.length
    ? tiles.map(([big, label, sub]) => `<div class="ar-tile"><div class="ar-tile__label">${esc(label)}</div><div class="ar-tile__big">${esc(big)}</div>${sub ? `<div class="ar-tile__sub">${esc(sub)}</div>` : ''}</div>`).join('')
    : '<p class="ar-empty">Δεν υπάρχουν αρκετές αγγελίες κατοικιών για να βγουν τιμές.</p>';

  // Listings
  $('list-title').innerHTML = `Ακίνητα ${esc(fallback ? `στον Δήμο ${muniName}` : inTxt)}`;
  tab = saleN || !rentN ? 'sale' : 'rent';
  $('ar-tabs').innerHTML = [['sale', 'Πώληση', saleN], ['rent', 'Ενοικίαση', rentN]]
    .map(([k, t, n]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}"${n ? '' : ' disabled'}>${t} <small>${num(n)}</small></button>`).join('');
  renderCards();

  renderHoods();
  renderArticle();
  renderFaq(s, fallback ? `στον Δήμο ${p.muni}` : inTxt);
  renderMore();
  writeJsonLd();
}

function card(l) {
  const price = l.ask ? 'Τιμή κατόπιν αιτήματος' : euro(l.price) + (l.mode === 'rent' ? ' / μήνα' : '');
  const per = l.mode === 'sale' && ppsqm(l) ? `<span class="card__ppsqm">${euro(Math.round(ppsqm(l)))}/τ.μ.</span>` : '';
  const chips = [];
  if (l.bed > 0) chips.push(`${l.bed} ${l.bed === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`);
  if (l.bath > 0) chips.push(`${l.bath} ${l.bath === 1 ? 'μπάνιο' : 'μπάνια'}`);
  return `<a class="card" href="https://rewize.com/akinito/${l.id}" target="_blank" rel="noopener" data-id="${l.id}">
    <div class="card__media"><img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">${l.lux ? '<span class="badge">Luxury</span>' : ''}</div>
    <div class="card__price">${esc(price)}${per}</div>
    <div class="card__title">${esc(l.type)} ${esc(l.sqm)} τ.μ.</div>
    <div class="card__area">${esc(l.area || l.muni)}</div>
    ${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
  </a>`;
}

function renderCards() {
  const all = here.filter((l) => l.mode === tab).sort((a, b) => b.id - a.id);
  $('ar-cards').innerHTML = all.slice(0, PAGE_CARDS).map(card).join('');
  $('ar-empty').hidden = all.length > 0;
  $('ar-empty').textContent = 'Δεν υπάρχουν ακίνητα αυτή τη στιγμή.';
  const all$ = $('ar-all');
  all$.hidden = all.length <= PAGE_CARDS;
  all$.href = listUrl({ mode: tab, cat: '' });
  all$.innerHTML = `Όλα τα ${num(all.length)} ακίνητα ${tab === 'rent' ? 'προς ενοικίαση' : 'προς πώληση'}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  document.querySelectorAll('#ar-tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
}

// Neighbourhoods: for a municipality, its areas; for an area, the other areas of its municipality.
function renderHoods() {
  const p = page;
  const inMuni = listings.filter((l) => l.pref === p.pref && l.muni === p.muni);
  const groups = new Map();
  for (const l of inMuni) {
    if (!l.area || l.area === l.muni) continue;
    if (!groups.has(l.area)) groups.set(l.area, []);
    groups.get(l.area).push(l);
  }
  const rows = [...groups.entries()].map(([area, ls]) => ({ area, n: ls.length, per: median(ls.filter((l) => l.mode === 'sale' && isHome(l)).map(ppsqm).filter(Boolean)) }))
    .sort((a, b) => (b.area === p.area) - (a.area === p.area) || b.n - a.n).slice(0, 12)
    .sort((a, b) => b.n - a.n);  // the page's own area always makes the cut
  const muniName = p.muni;
  if (rows.length < 2) { $('ar-hoods-sec').hidden = true; return; }
  $('hoods-title').innerHTML = `Οι γειτονιές <span class="soft">${esc(p.muni === 'Θεσσαλονίκης' ? 'της Θεσσαλονίκης' : `του Δήμου ${muniName}`)}</span>`;
  $('hoods-note').textContent = 'Ακίνητα και διάμεση ζητούμενη τιμή κατοικιών ανά τ.μ. Πατήστε μια γειτονιά για τα ακίνητά της.';
  const pageOf = new Map(areas.filter((a) => a.area).map((a) => [`${a.muni}|${a.area}`, a]));
  $('ar-hoods').innerHTML = rows.map((r) => {
    const guide = pageOf.get(`${p.muni}|${r.area}`);
    const href = guide ? `area.html?a=${guide.slug}` : `list.html?${RWSearch.toParams({ ...RWSearch.empty('sale'), cat: '', places: [{ key: `area|${r.area}|${p.muni}|${p.pref}` }] })}`;
    const cur = r.area === p.area && !fallback;
    return `<li${cur ? ' class="is-cur"' : ''}><a href="${esc(href)}" data-area="${esc(r.area)}"${cur ? ' aria-current="page"' : ''}>
      <span class="ar-hoods__name">${esc(r.area)}${guide && !cur ? '<em>Οδηγός</em>' : ''}</span>
      <span class="ar-hoods__n">${num(r.n)}</span>
      <span class="ar-hoods__per">${r.per ? `${euro(r.per)}/τ.μ.` : '–'}</span></a></li>`;
  }).join('');
  drawMap(inMuni, rows);
}

// One marker per neighbourhood (listings are located only to area level), named, with its count;
// this page's own area stands out, and a row of the list highlights its marker.
function drawMap(inMuni, rows) {
  if (!window.L) return;
  const p = page;
  const map = L.map('ar-map', { zoomControl: false, attributionControl: false, scrollWheelZoom: false, zoomSnap: 0.25, maxZoom: 15 });
  L.control.zoom({ position: 'topright' }).addTo(map);
  $('ar-map').setAttribute('aria-label', `Χάρτης: οι γειτονιές του Δήμου ${p.muni} με το πλήθος ακινήτων τους`);
  const markers = new Map();
  const pts = [];
  for (const r of rows) {
    const ls = inMuni.filter((l) => l.area === r.area && l.lat);
    if (!ls.length) continue;
    const ll = [ls.reduce((a, l) => a + l.lat, 0) / ls.length, ls.reduce((a, l) => a + l.lng, 0) / ls.length];
    pts.push(ll);
    const cur = p.area && !fallback && r.area === p.area;
    const m = L.marker(ll, {
      keyboard: false, zIndexOffset: cur ? 1000 : r.n,
      icon: L.divIcon({ className: `ar-pin${cur ? ' is-cur' : ''}`, iconSize: [0, 0], html: `<span class="ar-pin__b"><b>${num(r.n)}</b>${esc(r.area)}</span>` }),
    }).addTo(map);
    m.on('click', () => { const a = document.querySelector(`#ar-hoods a[data-area="${CSS.escape(r.area)}"]`); if (a) a.click(); });
    markers.set(r.area, m);
  }
  const hot = (area, on) => {
    const m = markers.get(area);
    if (!m) return;
    m.getElement()?.classList.toggle('is-hot', on);
    m.setZIndexOffset(on ? 2000 : 0);
    document.querySelector(`#ar-hoods a[data-area="${CSS.escape(area)}"]`)?.classList.toggle('is-hot', on);
  };
  document.querySelectorAll('#ar-hoods a[data-area]').forEach((a) => {
    a.addEventListener('mouseenter', () => hot(a.dataset.area, true));
    a.addEventListener('mouseleave', () => hot(a.dataset.area, false));
    a.addEventListener('focus', () => hot(a.dataset.area, true));
    a.addEventListener('blur', () => hot(a.dataset.area, false));
  });
  markers.forEach((m, area) => {
    m.on('mouseover', () => hot(area, true));
    m.on('mouseout', () => hot(area, false));
  });
  fetch('data/basemap.json').then((r) => r.json()).then((geo) => {
    const muniNorm = norm(p.muni);
    L.geoJSON(geo, {
      interactive: false,
      style: (f) => (norm(f.properties.name) === muniNorm
        ? { color: '#25767C', weight: 1.4, fillColor: '#E9F1F2', fillOpacity: 1 }
        : { color: '#D9D5CB', weight: 0.8, fillColor: '#FBFAF7', fillOpacity: 1 }),
    }).addTo(map).bringToBack();
  }).catch(() => {});
  const b = L.latLngBounds(pts);
  if (b.isValid()) map.fitBounds(b.pad(0.3), { maxZoom: 14, animate: false });
  else map.setView([40.6, 22.95], 11);
}

// The article: rewize.com's HTML, reduced to text tags (no empty headings, no inline styles).
function renderArticle() {
  const p = page;
  const doc = new DOMParser().parseFromString(`<div>${p.html}</div>`, 'text/html');
  const keep = new Set(['P', 'H2', 'H3', 'STRONG', 'EM', 'B', 'I', 'UL', 'OL', 'LI', 'BR', 'A']);
  const clean = (node) => {
    for (const el of [...node.children]) {
      clean(el);
      if (!keep.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      [...el.attributes].forEach((a) => { if (!(el.tagName === 'A' && a.name === 'href')) el.removeAttribute(a.name); });
      if (el.tagName === 'A') { el.target = '_blank'; el.rel = 'noopener'; }
      if (el.tagName !== 'BR' && !el.textContent.trim()) el.remove();
    }
  };
  const root = doc.body.firstElementChild;
  clean(root);
  root.querySelectorAll('h3').forEach((h) => { const h2 = doc.createElement('h2'); h2.innerHTML = h.innerHTML; h.replaceWith(h2); });
  const heads = [...root.querySelectorAll('h2')];
  heads.forEach((h, i) => { h.id = `s${i + 1}`; });
  $('article-title').innerHTML = `Οδηγός: <span class="soft">${esc(p.name)}</span>`;
  $('ar-text').innerHTML = root.innerHTML;
  $('ar-toc').innerHTML = [['ar-text', 'Η περιοχή'], ...heads.map((h) => [h.id, h.textContent])]
    .map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('')
    + (p.yt ? '<li><a href="#ar-video">Βίντεο</a></li>' : '') + '<li><a href="#faq-title">Συχνές ερωτήσεις</a></li>';

  // Contents: the section being read is marked.
  const links = [...$('ar-toc').querySelectorAll('a')];
  const targets = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
  const mark = () => {
    let cur = targets[0];
    for (const t of targets) if (t.getBoundingClientRect().top < window.innerHeight * 0.35) cur = t;
    links.forEach((a) => a.classList.toggle('is-on', a.hash === `#${cur.id}`));
  };
  window.addEventListener('scroll', mark, { passive: true });
  mark();

  if (p.yt) {
    const v = $('ar-video');
    v.hidden = false;
    $('ar-video-img').src = `https://i.ytimg.com/vi/${p.yt}/hqdefault.jpg`;
    $('ar-video-label').textContent = `Αναπαραγωγή βίντεο: ${p.name}`;
    $('ar-video-cap').textContent = `Βίντεο: ${p.name}`;
    $('ar-video-link').href = `https://www.youtube.com/watch?v=${p.yt}`;
    // The player (and YouTube's cookies) load only after a click.
    $('ar-video-play').addEventListener('click', () => {
      const f = document.createElement('iframe');
      f.src = `https://www.youtube-nocookie.com/embed/${p.yt}?autoplay=1&rel=0`;
      f.title = `Βίντεο: ${p.name}`;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      $('ar-video-play').replaceWith(f);
    }, { once: true });
  }
}

let faq = [];
function renderFaq(s, inTxt) {
  const p = page;
  const sizes = s.sizes.length ? `Από ${num(Math.min(...s.sizes))} έως ${num(Math.max(...s.sizes))} τ.μ.` : '';
  const beds = s.beds.length ? `, με ${s.beds.map((b) => `${b} ${b === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`).join(', ')}` : '';
  faq = [
    s.ppsqm && [`Πόσο κοστίζει ένα σπίτι ${inTxt};`,
      `Σήμερα η διάμεση ζητούμενη τιμή είναι ${euro(s.ppsqm)}/τ.μ. ${s.sale.length === 1 ? `Η μία κατοικία προς πώληση κοστίζει ${euro(s.saleMin)}.` : `Οι κατοικίες προς πώληση κοστίζουν από ${euro(s.saleMin)} έως ${euro(s.saleMax)}, και μια τυπική κατοικία γύρω στις ${euro(roundPrice(s.price))}.`}`],
    sizes && [`Τι μεγέθη σπιτιών υπάρχουν ${inTxt};`, `${sizes}${beds}. Τύποι: ${s.types.join(' · ')}.`],
    [`Υπάρχουν σπίτια για ενοικίαση ${inTxt};`, s.rentMin != null
      ? `Ναι, ${s.rent.length === 1 ? `μία κατοικία στα ${euro(s.rentMin)}` : `κατοικίες από ${euro(s.rentMin)} έως ${euro(s.rentMax)}`} τον μήνα (${num(s.rent.length)} αυτή τη στιγμή).`
      : 'Αυτή τη στιγμή δεν έχουμε κατοικίες προς ενοικίαση εδώ. Αποθηκεύστε μια αναζήτηση για να ειδοποιηθείτε μόλις βγει κάποια.'],
    [`Θέλω να πουλήσω ή να νοικιάσω ακίνητο ${inTxt}. Τι κάνω;`, 'Αναθέστε το στη ReWize: το προβάλλουμε σε Ελλάδα και εξωτερικό, το στέλνουμε σε όσους ψάχνουν κάτι παρόμοιο και σας ενημερώνουμε σε κάθε βήμα.', 'sell.html'],
  ].filter(Boolean);
  $('ar-faq').innerHTML = faq.map(([q, a, link], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${esc(a)}${link ? ` <a href="${link}">Πώληση μαζί μας</a>` : ''}</p></details>`).join('');
}

// Other area pages (same prefecture first) and popular searches for this place.
function renderMore() {
  const p = page;
  const others = areas.filter((a) => a.slug !== p.slug)
    .map((a) => {
      const ls = listings.filter((l) => l.pref === a.pref && l.muni === a.muni && (!a.area || l.area === a.area));
      return { a, n: ls.length, per: median(ls.filter((l) => l.mode === 'sale' && isHome(l)).map(ppsqm).filter(Boolean)) };
    })
    .sort((x, y) => (y.a.pref === p.pref) - (x.a.pref === p.pref) || (y.a.muni === p.muni) - (x.a.muni === p.muni) || y.n - x.n)
    .slice(0, 8);
  $('ar-areas').innerHTML = others.map(({ a, n, per }) => `<a class="ar-area" href="area.html?a=${esc(a.slug)}">
      <span class="ar-area__img"><img width="800" height="533" src="${esc(a.img)}" alt="" loading="lazy"></span>
      <span class="ar-area__name">${esc(a.name)}</span>
      <span class="ar-area__meta">${n ? plural(n, 'ακίνητο', 'ακίνητα') : 'Οδηγός περιοχής'}${per ? ` · ${euro(per)}/τ.μ.` : ''}</span></a>`).join('');

  const inTxt = fallback ? `στον Δήμο ${p.muni}` : inName(p.name);
  // Each opens its search page (seo.html, rewize.com/akinita/<kind>/<slug>); for the municipality of
  // Thessaloniki that slug is the prefecture's page there, so it opens the list instead.
  const own = !fallback && p.slug !== 'thessaloniki';
  const searches = [
    ['Σπίτια και διαμερίσματα προς πώληση', { mode: 'sale', cat: 'res' }, 'polisi'],
    ['Ενοικίαση σπιτιού', { mode: 'rent', cat: 'res' }, 'enoikiasi'],
    ['Διαμερίσματα προς πώληση', { mode: 'sale', cat: '', types: ['Διαμέρισμα'] }, 'diamerismata'],
    ['Μονοκατοικίες και μεζονέτες', { mode: 'sale', cat: '', types: ['Μονοκατοικία', 'Μεζονέτα'] }, 'monokatoikies'],
    ['Νεόδμητα', { mode: 'sale', cat: 'res', yr: 'new' }, 'neodmita'],
    ['Φοιτητικά σπίτια', { mode: 'rent', cat: 'res', ft: [86] }, 'foititika'],
    ['Επαγγελματικοί χώροι', { mode: 'sale', cat: 'pro' }, 'epaggelmatika'],
    ['Οικόπεδα', { mode: 'sale', cat: 'land' }, 'oikopeda'],
  ].map(([t, f, k]) => {
    const full = { ...RWSearch.empty(f.mode), places: [place], ...f };
    return { t, n: listings.filter((l) => RWSearch.matches(l, full)).length, href: own ? `seo.html?k=${k}&p=${p.slug}` : `list.html?${RWSearch.toParams(full)}` };
  }).filter((x) => x.n);
  $('ar-searches').innerHTML = searches.map((x) => `<li><a href="${esc(x.href)}">${esc(x.t)} ${esc(inTxt)} <small>${num(x.n)}</small></a></li>`).join('')
    + '<li><a href="https://rewize.com/times-akiniton" target="_blank" rel="noopener">Τιμές ακινήτων ανά δήμο</a></li>';
}

function writeJsonLd() {
  const p = page;
  const url = `https://rewize.com/areas/${p.slug}`;
  const top = here.filter((l) => l.mode === tab).sort((a, b) => b.id - a.id).slice(0, PAGE_CARDS);
  const data = [
    RWSeo.crumbs('#ar-crumbs', url),
    { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: top.map((l, i) => ({ '@type': 'ListItem', position: i + 1, url: `https://rewize.com/akinito/${l.id}` })) },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const s = document.createElement('script');
  s.type = 'application/ld+json';
  s.textContent = JSON.stringify(data);
  document.head.append(s);
}

// ---------- Boot ----------

$('ar-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b || b.disabled) return;
  tab = b.dataset.tab;
  renderCards();
});

Promise.all([fetch('data/listings.json').then((r) => r.json()), fetch(RWI18n.data('areas.json')).then((r) => r.json())]).then(([cat, as]) => {
  listings = cat.listings;
  snapshot = `στιγμιότυπο ${new Date(cat.snapshot).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('ar-eyebrow').innerHTML = `<span>Οδηγός περιοχής</span> · ${RWSeo.updated(cat.snapshot)}`;
  areas = as;
  const slug = RWRoute.param('a') || 'kalamaria';
  page = areas.find((a) => a.slug === slug);
  if (!page) {
    RWSeo.notFound('Δεν βρέθηκε αυτή η περιοχή');
    $('ar').innerHTML = `<section class="wrap ar-missing"><h1>Δεν βρέθηκε αυτή η περιοχή</h1><p>Διάλεξε μία από τις περιοχές μας:</p><ul>${areas.map((a) => `<li><a href="area.html?a=${esc(a.slug)}">${esc(a.name)}</a></li>`).join('')}</ul></section>`;
    return;
  }
  place = placeOf(page);
  here = listings.filter(place.test);
  if (!here.length && page.area) {
    fallback = true;
    place = placeOf(page);
    here = listings.filter(place.test);
  }
  render();
}).catch(() => {
  $('ar').innerHTML = '<section class="wrap ar-missing"><h1>Ο οδηγός δεν φορτώθηκε.</h1></section>';
});
