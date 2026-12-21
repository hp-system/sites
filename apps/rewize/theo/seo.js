// SEO search page (seo.html?k=<kind>&p=<place>): one template for rewize.com's search pages,
// rewize.com/akinita/<kind>/<place> (e.g. /akinita/polisi/thessaloniki). Listings first: what is for
// sale or rent here and at what price; then prices by type, where to look inside the place, a few
// facts, the FAQ and the sibling pages. Every number comes from the catalogue snapshot
// (data/listings.json), so it matches the list page. Writes the title, description, canonical URL and
// structured data (BreadcrumbList, ItemList, FAQPage), which rewize.com renders on the server.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(Math.round(n))} €`;
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const roundPrice = (n) => Math.round(n / (n >= 100000 ? 2500 : 500)) * (n >= 100000 ? 2500 : 500);
const ppsqm = (l) => (!l.ask && l.sqm > 0 ? l.price / l.sqm : null);
const { CATEGORY, norm } = RWSearch;
const isHome = (l) => CATEGORY.res.includes(l.type);
const CARDS = 12;

// The kinds of page: rewize.com's URL word, the page's words and the filter it stands for.
// The labels are the ones the area guide's "popular searches" already use.
const KINDS = {
  polisi: { label: 'Σπίτια και διαμερίσματα προς πώληση', f: { mode: 'sale', cat: 'res' }, noun: ['κατοικία', 'κατοικίες'] },
  enoikiasi: { label: 'Ενοικίαση σπιτιού', f: { mode: 'rent', cat: 'res' }, noun: ['κατοικία', 'κατοικίες'] },
  diamerismata: { label: 'Διαμερίσματα προς πώληση', f: { mode: 'sale', cat: '', types: ['Διαμέρισμα'] }, noun: ['διαμέρισμα', 'διαμερίσματα'] },
  stoudio: { label: 'Γκαρσονιέρες και στούντιο', f: { mode: 'sale', cat: '', types: ['Στούντιο'] }, noun: ['γκαρσονιέρα ή στούντιο', 'γκαρσονιέρες και στούντιο'] },
  'enoikiasi-diamerismaton': { label: 'Διαμερίσματα για ενοικίαση', f: { mode: 'rent', cat: '', types: ['Διαμέρισμα'] }, noun: ['διαμέρισμα', 'διαμερίσματα'] },
  monokatoikies: { label: 'Μονοκατοικίες και μεζονέτες', f: { mode: 'sale', cat: '', types: ['Μονοκατοικία', 'Μεζονέτα', 'Μονοκατοικία σε συγκρότημα'] }, noun: ['σπίτι', 'σπίτια'] },
  neodmita: { label: 'Νεόδμητα', f: { mode: 'sale', cat: 'res', yr: 'new' }, noun: ['νεόδμητο', 'νεόδμητα'] },
  foititika: { label: 'Φοιτητικά σπίτια', f: { mode: 'rent', cat: 'res', ft: [86] }, noun: ['σπίτι', 'σπίτια'] },
  epaggelmatika: { label: 'Επαγγελματικοί χώροι', f: { mode: 'sale', cat: 'pro' }, noun: ['επαγγελματικός χώρος', 'επαγγελματικοί χώροι'] },
  oikopeda: { label: 'Οικόπεδα', f: { mode: 'sale', cat: 'land' }, noun: ['οικόπεδο', 'οικόπεδα'] },
};
// rewize.com/akinita/diamerismata-polisi/athina is the same page as diamerismata/athina: the server
// sends it there with a 301 (docs/REDIRECTS.md); here the old word just opens the new page.
const ALIAS = { 'diamerismata-polisi': 'diamerismata' };

// The places: Greece, the two cities as prefectures (as rewize.com's pages count them), and every
// area of data/areas.json by its slug.
const OWN = {
  ellada: { name: 'Ελλάδα', in: 'στην Ελλάδα', level: 'all' },
  thessaloniki: { name: 'Θεσσαλονίκη', in: 'στη Θεσσαλονίκη', level: 'pref', pref: 'Θεσσαλονίκη' },
  athina: { name: 'Αθήνα', in: 'στην Αθήνα', level: 'pref', pref: 'Αθήνα' },
  // New (2026-12, docs/SEO-AUDIT-2026-12.md T9): the catalogue's second prefecture (135 listings), which the homepage's
  // popular searches sent to a filtered list. Add /akinita/<kind>/chalkidiki to sitemap-categories.xml.
  chalkidiki: { name: 'Χαλκιδική', in: 'στη Χαλκιδική', level: 'pref', pref: 'Χαλκιδική' },
  // Municipalities with a search page on rewize.com today but no area guide (their old place-only pages,
  // /akinita/<slug>, are sent here with a 301: docs/REDIRECTS.md).
  'pylaia-panorama': { name: 'Πυλαία-Χορτιάτης', in: 'στον Δήμο Πυλαίας-Χορτιάτη', level: 'muni', pref: 'Θεσσαλονίκη', muni: 'Πυλαίας-Χορτιάτη' },
  'peraia-thermaikos': { name: 'Θερμαϊκός', in: 'στον Δήμο Θερμαϊκού', level: 'muni', pref: 'Θεσσαλονίκη', muni: 'Θερμαϊκού' },
  glyfada: { name: 'Γλυφάδα', in: 'στη Γλυφάδα', level: 'muni', pref: 'Αθήνα', muni: 'Γλυφάδας' },
  'nea-smyrni': { name: 'Νέα Σμύρνη', in: 'στη Νέα Σμύρνη', level: 'muni', pref: 'Αθήνα', muni: 'Νέας Σμύρνης' },
};

let listings = [], areas = [], snapshot = '';
let kindKey, kind, placeKey, place, here = [], faq = [];
const THIN = 3;
const { EN_KIND, EN_PLACE } = RWSeo;  // the English paths' words (rw-seo.js)

// "στην Καλαμαριά", "στη Θέρμη", "στο Φάληρο", "στα Εξάρχεια", "στον Εύοσμο" (as in area.js).
const IN = { 'Σύνταγμα': 'στο Σύνταγμα', 'Χαριλάου': 'στη Χαριλάου', 'Μπότσαρη Θεσσαλονίκης': 'στου Μπότσαρη', '25ης Μαρτίου': 'στην 25ης Μαρτίου' };
const keepN = (w) => /^([αεηιουω]|κ|π|τ|ξ|ψ|μπ|ντ|γκ|τσ|τζ)/.test(norm(w));
function inName(name) {
  if (IN[name]) return IN[name];
  const words = name.split(/\s+/);
  const w = norm(words.find((x) => !/^(ανω|κατω)$/.test(norm(x))) || words[0]);
  if (/οσ$/.test(w)) return `στον ${words.map((x) => x.replace(/ος$/, 'ο').replace(/ης$/, 'η')).join(' ')}`;  // Άγιος Ιωάννης → στον Άγιο Ιωάννη
  if (/εια$/.test(w)) return `στα ${name}`;
  if (/(ο|ι|μα)$/.test(w)) return `στο ${name}`;
  return `${keepN(name) ? 'στην' : 'στη'} ${name}`;
}

// "στον Δήμο Θέρμης", "στην Καλαμαριά": a place of the "where to look" list with its article.
const inSub = (name) => (/^Δήμος /.test(name) ? `στον ${name.replace(/^Δήμος/, 'Δήμο')}` : inName(name));
const and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} <span>και</span> ${xs.at(-1)}` : xs[0] || '');

function placeFor(slug) {
  if (OWN[slug]) {
    const p = { slug, ...OWN[slug] };
    if (p.level === 'all') return { ...p, key: null, test: () => true };
    if (p.level === 'muni') return { ...p, key: `muni|${p.muni}|${p.pref}`, test: (l) => l.pref === p.pref && l.muni === p.muni };
    return { ...p, key: `pref|${p.pref}`, test: (l) => l.pref === p.pref };
  }
  const a = areas.find((x) => x.slug === slug);
  if (!a) return null;
  if (a.area) return { slug, name: a.name, in: inName(a.name), level: 'area', pref: a.pref, muni: a.muni, area: a.area, guide: a, key: `area|${a.area}|${a.muni}|${a.pref}`, test: (l) => l.pref === a.pref && l.muni === a.muni && l.area === a.area };
  return { slug, name: a.name, in: inName(a.name), level: 'muni', pref: a.pref, muni: a.muni, guide: a, key: `muni|${a.muni}|${a.pref}`, test: (l) => l.pref === a.pref && l.muni === a.muni };
}

const filterOf = (k, p) => ({ ...RWSearch.empty(KINDS[k].f.mode), ...KINDS[k].f, places: p.key ? [{ key: p.key, test: p.test }] : [] });
const pageUrl = (k, p) => `seo.html?k=${encodeURIComponent(k)}&p=${encodeURIComponent(p)}`;
const listUrl = (f) => `list.html?${RWSearch.toParams(f)}`;
const rent = () => kind.f.mode === 'rent';
const priceText = (n) => (rent() ? `${euro(n)} / μήνα` : euro(n));

// ---------- Rendering ----------

function render() {
  const f = filterOf(kindKey, place);
  const priced = here.filter((l) => !l.ask);
  const prices = priced.map((l) => l.price);
  const lo = prices.length ? Math.min(...prices) : null;
  const hi = prices.length ? Math.max(...prices) : null;
  const per = median(priced.map(ppsqm).filter(Boolean));
  const title = `${kind.label} ${place.in}`;
  const [one, many] = kind.noun;

  document.title = `${title} | ReWize`;
  // With the median (€/τ.μ. for sale, the rent itself for rent) the description reaches 120–155 characters.
  const mid = rent() ? (prices.length ? `, διάμεσο ενοίκιο ${euro(roundPrice(median(prices)))}` : '') : (per ? `, διάμεση τιμή ${euro(per)}/τ.μ.` : '');
  document.querySelector('meta[name="description"]').content = here.length
    ? `${num(here.length)} ${here.length === 1 ? one : many} ${place.in}${lo != null ? `, από ${priceText(lo)}${mid}` : ''}. Τιμές, τετραγωνικά και φωτογραφίες από το δίκτυο μεσιτών ReWize.`
    : `${title}. Τιμές, τετραγωνικά και φωτογραφίες από το δίκτυο μεσιτών ReWize.`;
  $('sp-canonical').href = `https://rewize.com/akinita/${kindKey}/${place.slug}`;
  // English twin as rewize.com names it (sitemap-categories.xml). A search with fewer than THIN listings is a thin
  // page: shown, crawled, not indexed, until enough listings come in (docs/SEO-ARCHITECTURE.md).
  RWSeo.set({
    el: `/akinita/${kindKey}/${place.slug}`,
    en: `/en/properties/${EN_KIND[kindKey] || kindKey}/${EN_PLACE[place.slug] || place.slug}`,
    noindex: here.length < THIN,
  });

  // Breadcrumbs: Home › Properties › the place (all its listings) › this kind
  const crumbs = [['Αρχική', 'mix.html'], ['Ακίνητα', 'list.html']];
  if (place.level !== 'all') crumbs.push([place.name, listUrl({ ...RWSearch.empty(kind.f.mode), cat: '', places: [{ key: place.key }] })]);
  crumbs.push([kind.label, null]);
  $('sp-crumbs').innerHTML = crumbs.map(([t, h]) => `<li>${h ? `<a href="${esc(h)}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}</li>`).join('');

  // Head
  $('sp-eyebrow').innerHTML = RWSeo.updated(snapshot);
  $('sp-title').textContent = title;
  $('sp-lead').innerHTML = here.length ? lead(here, lo, hi, per) : `Αυτή τη στιγμή δεν έχουμε ${many} ${place.in}. Αποθήκευσε την αναζήτηση στη λίστα και θα σε ειδοποιήσουμε μόλις μπει κάποιο.`;
  const facts = [
    [num(here.length), here.length === 1 ? one : many],
    lo != null && [lo === hi ? priceText(lo) : `${num(lo)} – ${priceText(hi)}`, 'ενδεικτικές τιμές'],
    per && !rent() && [`${euro(per)}/τ.μ.`, 'διάμεση ζητούμενη τιμή'],
  ].filter(Boolean);
  $('sp-facts').innerHTML = facts.map(([big, small]) => `<div class="sp-fact"><b>${esc(big)}</b><span>${esc(small)}</span></div>`).join('');
  const subs = subPlaces().slice(0, 5);
  const kinds = siblingKinds().slice(0, 3);
  $('sp-chips').innerHTML = [
    ...subs.map((s) => `<li><a href="${esc(s.href)}">${esc(s.name)}</a></li>`),
    ...kinds.map((k) => `<li><a class="is-kind" href="${esc(pageUrl(k.key, place.slug))}">${esc(k.short)}</a></li>`),
  ].join('');

  // Listings, and under a thin page the same kind nearby, so it never stands (almost) empty
  const all = [...here].sort((a, b) => b.id - a.id);
  const near = nearby();
  $('sp-cards').innerHTML = all.slice(0, CARDS).map(card).join('')
    + (near ? `<p class="sp-near"><b>Κοντινά ακίνητα</b> <span>${esc(near.in)}</span></p>${near.ls.map(card).join('')}` : '');
  $('sp-empty').hidden = here.length > 0 || !!near;
  $('sp-empty').textContent = 'Δεν υπάρχουν ακίνητα αυτή τη στιγμή.';
  const allText = `Δες όλα τα ${num(here.length)} ακίνητα`;
  $('sp-all').href = $('sp-all-top').href = listUrl(f);
  $('sp-all').textContent = allText;
  $('sp-all-top').textContent = allText;
  $('sp-all').hidden = $('sp-all-top').hidden = here.length <= CARDS;

  renderPrices();
  renderWhere(subPlaces());
  renderKnow(per);
  renderFaq(lo, hi, per);
  renderMore();
  paintSaved();
  writeJsonLd();
}

// A thin search (fewer than THIN listings, noindex) shows the same kind in the wider place: an area's municipality,
// else a municipality's prefecture (docs/SEO-AUDIT-2026-12.md §5.6). On rewize.com the server keeps the hysteresis:
// a page enters the index at 3 listings and leaves only after 30 days under 2; this only fills the page meanwhile.
function nearby() {
  if (here.length >= THIN) return null;
  const w = place.level === 'area' ? { in: inSub(`Δήμος ${place.muni}`), test: (l) => l.pref === place.pref && l.muni === place.muni }
    : place.level === 'muni' ? { in: inName(place.pref), test: (l) => l.pref === place.pref } : null;
  if (!w) return null;
  const f = filterOf(kindKey, { key: null });
  const ls = listings.filter((l) => w.test(l) && !here.includes(l) && RWSearch.matches(l, f)).sort((a, b) => b.id - a.id).slice(0, 6);
  return ls.length ? { in: w.in, ls } : null;
}

// One sentence on the market: how many, at what prices, and where most of them are.
function lead(ls, lo, hi, per) {
  const [one, many] = kind.noun;
  const top = subPlaces().slice(0, 3).map((s) => `<span>${esc(inSub(s.name))}</span>`);
  const month = rent() ? ' τον μήνα' : '';
  // In pieces (spans), so that each one is found in the English dictionary.
  return [
    `<span>Αυτή τη στιγμή έχουμε ${num(ls.length)} ${ls.length === 1 ? one : many} ${esc(place.in)}</span>`,
    lo != null ? `<span>${lo === hi ? `, στα ${euro(lo)}${month}` : `, από ${euro(lo)} έως ${euro(hi)}${month}`}</span>` : '',
    per && !rent() ? `<span> (διάμεση τιμή ${euro(per)}/τ.μ.)</span>` : '',
    '.',
    top.length > 1 ? ` <span>Τα περισσότερα ακίνητα είναι</span> ${and(top)}.` : '',
  ].join('');
}

// The places inside this one: municipalities of a prefecture, areas of a municipality, prefectures of
// Greece. Each links to its own page of the same kind when there is one, else to the list.
function subPlaces() {
  const level = { all: 'pref', pref: 'muni', muni: 'area', area: null }[place.level];
  if (!level) return [];
  const groups = new Map();
  for (const l of here) {
    const name = l[level];
    if (!name || (level === 'area' && name === l.muni)) continue;
    const key = level === 'pref' ? name : level === 'muni' ? `${name}|${l.pref}` : `${name}|${l.muni}|${l.pref}`;
    if (!groups.has(key)) groups.set(key, { name, ls: [], l });
    groups.get(key).ls.push(l);
  }
  return [...groups.values()].map(({ name, ls, l }) => {
    const pkey = level === 'pref' ? `pref|${name}` : level === 'muni' ? `muni|${name}|${l.pref}` : `area|${name}|${l.muni}|${l.pref}`;
    // (areas.json's "thessaloniki" is the municipality; here that slug is the prefecture's page)
    const ownSlug = level === 'pref' ? Object.keys(OWN).find((s) => OWN[s].pref === name)
      : areas.find((a) => (level === 'muni' ? !a.area && a.muni === name : a.area === name && a.muni === l.muni))?.slug
        || (level === 'muni' ? Object.keys(OWN).find((s) => OWN[s].level === 'muni' && OWN[s].muni === name && OWN[s].pref === l.pref) : null);
    const own = ownSlug && (level === 'pref' || !OWN[ownSlug] || OWN[ownSlug].level === level) ? ownSlug : null;
    const guideName = level === 'muni' ? areas.find((a) => !a.area && a.muni === name)?.name : null;
    const label = level === 'muni' ? (guideName && guideName !== place.name ? guideName : `Δήμος ${name}`) : name;
    const priced = ls.filter((x) => !x.ask);
    return {
      name: label, n: ls.length,
      per: rent() ? null : median(priced.map(ppsqm).filter(Boolean)),
      price: median(priced.map((x) => x.price)),
      href: own ? pageUrl(kindKey, own) : listUrl({ ...filterOf(kindKey, place), places: [{ key: pkey }] }),
    };
  }).sort((a, b) => b.n - a.n);
}

function siblingKinds() {
  return Object.entries(KINDS).filter(([k]) => k !== kindKey).map(([k, v]) => {
    const n = listings.filter((l) => RWSearch.matches(l, filterOf(k, place))).length;
    return { key: k, label: v.label, short: v.label.replace(/ (προς πώληση|για ενοικίαση)$/, ''), n };
  }).filter((k) => k.n).sort((a, b) => b.n - a.n);
}

function renderPrices() {
  const byType = new Map();
  for (const l of here.filter((x) => !x.ask)) {
    if (!byType.has(l.type)) byType.set(l.type, []);
    byType.get(l.type).push(l);
  }
  const rows = [...byType.entries()].map(([type, ls]) => ({
    type, n: ls.length, lo: Math.min(...ls.map((l) => l.price)), mid: median(ls.map((l) => l.price)),
    per: median(ls.map(ppsqm).filter(Boolean)), sqm: median(ls.map((l) => l.sqm).filter((x) => x > 0)),
  })).sort((a, b) => b.n - a.n);
  if (!rows.length) { $('sp-prices-sec').hidden = true; return; }
  $('prices-title').innerHTML = `Τιμές <span class="soft">ανά τύπο</span>`;
  $('prices-note').textContent = `Ζητούμενες τιμές από ${num(rows.reduce((s, r) => s + r.n, 0))} αγγελίες της ReWize, όχι τιμές συμβολαίων.`;
  $('sp-table').innerHTML = `<thead><tr><th scope="col">Τύπος</th><th scope="col">Αγγελίες</th><th scope="col">Από</th><th scope="col">Τυπική τιμή</th><th scope="col">${rent() ? 'Τυπικό εμβαδόν' : '€/τ.μ.'}</th></tr></thead><tbody>${
    rows.map((r) => `<tr><th scope="row">${esc(r.type)}</th><td>${num(r.n)}</td><td>${esc(priceText(r.lo))}</td><td>${esc(priceText(rent() ? Math.round(r.mid) : roundPrice(r.mid)))}</td><td>${rent() ? (r.sqm ? `${num(Math.round(r.sqm))} τ.μ.` : '–') : r.per ? `${euro(r.per)}` : '–'}</td></tr>`).join('')
  }</tbody>`;
}

function renderWhere(subs) {
  if (subs.length < 2) { $('sp-where-sec').hidden = true; return; }
  $('where-title').innerHTML = `Πού <span class="soft">να ψάξεις</span>`;
  $('where-note').textContent = rent() ? 'Ακίνητα και τυπικό ενοίκιο ανά περιοχή.' : 'Ακίνητα και διάμεση ζητούμενη τιμή ανά τ.μ. σε κάθε περιοχή.';
  $('sp-where').innerHTML = subs.slice(0, 12).map((s) => `<li><a href="${esc(s.href)}">
      <span class="ar-hoods__name">${esc(s.name)}</span>
      <span class="ar-hoods__n">${num(s.n)}</span>
      <span class="ar-hoods__per">${rent() ? (s.price ? esc(priceText(Math.round(s.price))) : '–') : s.per ? `${euro(s.per)}/τ.μ.` : '–'}</span></a></li>`).join('');
}

// What to know: facts worked out from these listings, only those the data can back.
function renderKnow(per) {
  const items = [];
  const subs = subPlaces().filter((s) => s.n >= 3 && (rent() ? s.price : s.per));
  if (subs.length >= 2) {
    const key = (s) => (rent() ? s.price : s.per);
    const sorted = [...subs].sort((a, b) => key(a) - key(b));
    const fmt = (s) => (rent() ? priceText(Math.round(s.price)) : `${euro(s.per)}/τ.μ.`);
    items.push(`<span>Οι τιμές αλλάζουν πολύ ανάλογα με την περιοχή:</span> <span>από ${fmt(sorted[0])}</span> <span>${esc(inSub(sorted[0].name))}</span> <span>έως ${fmt(sorted.at(-1))}</span> <span>${esc(inSub(sorted.at(-1).name))}</span>.`);
  }
  const sizes = here.map((l) => l.sqm).filter((x) => x > 0);
  if (sizes.length) {
    const beds = here.filter((l) => l.bed > 0).map((l) => l.bed);
    const common = beds.length ? [...beds.reduce((m, b) => m.set(b, (m.get(b) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1])[0][0] : null;
    items.push(common ? `Το τυπικό εμβαδόν είναι ${num(Math.round(median(sizes)))} τ.μ., και τα περισσότερα έχουν ${common} ${common === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}.` : `Το τυπικό εμβαδόν είναι ${num(Math.round(median(sizes)))} τ.μ.`);
  }
  const share = (test) => Math.round((here.filter(test).length / here.length) * 100);
  if (here.length >= 5 && CATEGORY.res.some((t) => here.some((l) => l.type === t))) {
    const park = share((l) => l.park), lift = share((l) => l.lift);
    items.push(`${park}% έχουν θέση πάρκινγκ και ${lift}% ανελκυστήρα.`);
  }
  if (per && !rent() && place.level !== 'all') {
    const wider = listings.filter((l) => RWSearch.matches(l, filterOf(kindKey, place.level === 'pref' ? { key: null } : { key: `pref|${place.pref}`, test: (l2) => l2.pref === place.pref })));
    const wPer = median(wider.filter((l) => !l.ask).map(ppsqm).filter(Boolean));
    if (wPer) {
      const d = Math.round((per / wPer - 1) * 100);
      const where = place.level === 'pref' ? 'το σύνολο της Ελλάδας' : `τον νομό ${place.pref}`;
      items.push(d === 0 ? `Η διάμεση τιμή είναι ίδια με ${where} (${euro(wPer)}/τ.μ.).` : `Η διάμεση τιμή είναι ${Math.abs(d)}% ${d > 0 ? 'πάνω' : 'κάτω'} από ${where} (${euro(wPer)}/τ.μ.).`);
    }
  }
  $('know-title').innerHTML = `Τι να ξέρεις <span class="soft">${esc(place.in)}</span>`;
  $('sp-know').innerHTML = items.map((t) => `<li>${t.startsWith('<span>') ? t : esc(t)}</li>`).join('');
  if (place.guide) {
    $('sp-guide').hidden = false;
    $('sp-guide').href = `area.html?a=${place.guide.slug}`;
    $('sp-guide').innerHTML = `<span>Οδηγός περιοχής</span><b>Διάβασε τον οδηγό για ${esc(place.name)}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
}

// The FAQ: the area guide's questions where they fit (so their English is already there), answered
// from these listings.
function renderFaq(lo, hi, per) {
  const inTxt = place.in;
  const home = kind.f.cat === 'res' || (kind.f.types || []).every((t) => CATEGORY.res.includes(t));
  const s = home ? homeStats() : null;
  const saleN = listings.filter((l) => RWSearch.matches(l, { ...filterOf('polisi', place) })).length;
  const rentS = listings.filter((l) => RWSearch.matches(l, filterOf('enoikiasi', place)) && !l.ask).map((l) => l.price);
  faq = [
    home && !rent() && per && [`Πόσο κοστίζει ένα σπίτι ${inTxt};`,
      `Σήμερα η διάμεση ζητούμενη τιμή είναι ${euro(per)}/τ.μ. ${here.length === 1 ? `Η μία κατοικία προς πώληση κοστίζει ${euro(lo)}.` : `Οι κατοικίες προς πώληση κοστίζουν από ${euro(lo)} έως ${euro(hi)}, και μια τυπική κατοικία γύρω στις ${euro(roundPrice(s.price))}.`}`],
    home && s.sizes.length && [`Τι μεγέθη σπιτιών υπάρχουν ${inTxt};`,
      `Από ${num(Math.min(...s.sizes))} έως ${num(Math.max(...s.sizes))} τ.μ.${s.beds.length ? `, με ${s.beds.map((b) => `${b} ${b === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`).join(', ')}` : ''}. Τύποι: ${s.types.join(' · ')}.`],
    home && !rent() && [`Υπάρχουν σπίτια για ενοικίαση ${inTxt};`, rentS.length
      ? `Ναι, ${rentS.length === 1 ? `μία κατοικία στα ${euro(rentS[0])}` : `κατοικίες από ${euro(Math.min(...rentS))} έως ${euro(Math.max(...rentS))}`} τον μήνα (${num(rentS.length)} αυτή τη στιγμή).`
      : 'Αυτή τη στιγμή δεν έχουμε κατοικίες προς ενοικίαση εδώ. Αποθήκευσε μια αναζήτηση για να σε ειδοποιήσουμε μόλις βγει κάποια.'],
    home && rent() && [`Υπάρχουν σπίτια προς πώληση ${inTxt};`, saleN
      ? `Ναι, ${num(saleN)} ${saleN === 1 ? 'κατοικία' : 'κατοικίες'} αυτή τη στιγμή.`
      : 'Αυτή τη στιγμή δεν έχουμε κατοικίες προς πώληση εδώ.'],
    [`Θέλω να πουλήσω ή να νοικιάσω ακίνητο ${inTxt}. Τι κάνω;`, 'Ανάθεσέ το στη ReWize: το προβάλλουμε σε Ελλάδα και εξωτερικό, το στέλνουμε σε όσους ψάχνουν κάτι παρόμοιο και σε ενημερώνουμε σε κάθε βήμα.', 'sell.html'],
  ].filter(Boolean);
  $('sp-faq').innerHTML = faq.map(([q, a, link], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${esc(a)}${link ? ` <a href="${link}">Πώληση μαζί μας</a>` : ''}</p></details>`).join('');
}

function homeStats() {
  const ls = here.filter(isHome);
  return {
    price: median(ls.filter((l) => !l.ask).map((l) => l.price)),
    sizes: ls.map((l) => l.sqm).filter((x) => x > 0),
    beds: [...new Set(ls.filter((l) => l.bed > 0).map((l) => l.bed))].sort((a, b) => a - b),
    types: [...new Set(ls.map((l) => l.type))],
  };
}

// The sibling pages: other kinds for this place, and this kind for other places.
function renderMore() {
  const kinds = siblingKinds();
  $('kinds-title').textContent = `Άλλες αναζητήσεις ${place.in}`;
  $('sp-kinds').innerHTML = kinds.map((k) => `<li><a href="${esc(pageUrl(k.key, place.slug))}">${esc(k.label)} ${esc(place.in)} <small>${num(k.n)}</small></a></li>`).join('');
  const others = [...Object.keys(OWN), ...areas.map((a) => a.slug)].filter((s, i, all) => s !== place.slug && all.indexOf(s) === i)
    .map((s) => placeFor(s)).filter(Boolean)
    .map((p) => ({ p, n: listings.filter((l) => RWSearch.matches(l, filterOf(kindKey, p))).length }))
    .filter((x) => x.n)
    .sort((a, b) => (b.p.pref === place.pref) - (a.p.pref === place.pref) || b.n - a.n)
    .slice(0, 12);
  $('places-title').textContent = kind.label;
  $('sp-places').innerHTML = others.map(({ p, n }) => `<li><a href="${esc(pageUrl(kindKey, p.slug))}">${esc(kind.label)} ${esc(p.in)} <small>${num(n)}</small></a></li>`).join('');
}

function writeJsonLd() {
  const url = `https://rewize.com/akinita/${kindKey}/${place.slug}`;
  const top = [...here].sort((a, b) => b.id - a.id).slice(0, CARDS);
  const data = [
    RWSeo.crumbs('#sp-crumbs', url),
    { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: top.map((l, i) => ({ '@type': 'ListItem', position: i + 1, url: `https://rewize.com/akinito/${l.id}` })) },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const s = document.createElement('script');
  s.type = 'application/ld+json';
  s.textContent = JSON.stringify(data);
  document.head.append(s);
}

// ---------- Cards and the heart (as on the list page) ----------

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const session = () => window.RWAuth?.session() || load('rw-session', null);
let demoFavs = [];

function card(l) {
  const price = l.ask ? 'Τιμή κατόπιν αιτήματος' : euro(l.price) + (l.mode === 'rent' ? ' / μήνα' : '');
  const per = l.mode === 'sale' && ppsqm(l) ? `<span class="card__ppsqm">${euro(Math.round(ppsqm(l)))}/τ.μ.</span>` : '';
  const chips = [];
  if (l.bed > 0) chips.push(`${l.bed} ${l.bed === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`);
  if (l.bath > 0) chips.push(`${l.bath} ${l.bath === 1 ? 'μπάνιο' : 'μπάνια'}`);
  const where = l.area && l.area !== l.pref ? `${l.area} · ${l.pref}` : l.pref;
  return `<article class="card" data-id="${l.id}"><a class="card__link" ${RWSearch.listingLink(l.id)}>
    <div class="card__media"><img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">${l.lux ? '<span class="badge">Luxury</span>' : ''}</div>
    <div class="card__price">${esc(price)}${per}</div>
    <h3 class="card__title">${esc(l.type)} ${esc(l.sqm)} τ.μ.</h3>
    <div class="card__area">${esc(where)}</div>
    ${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
  </a><button type="button" class="card__fav" data-fav="${l.id}" aria-pressed="${isFav(l.id)}" aria-label="Αποθήκευση στα αγαπημένα">${HEART}</button></article>`;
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

function paintSaved() {
  document.querySelectorAll('#sp-cards [data-fav]').forEach((b) => b.setAttribute('aria-pressed', String(isFav(Number(b.dataset.fav)))));
}

$('sp-cards').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fav]'); if (!b) return;
  const l = listings.find((x) => x.id === Number(b.dataset.fav)); if (!l) return;
  const then = () => setFav(l, !isFav(l.id));
  if (session()) then();
  else window.RWAuth?.open({ reason: 'για να κρατήσεις το ακίνητο στα αγαπημένα σου', onDone: () => { then(); paintSaved(); } });
});
addEventListener('storage', (e) => { if (['rw-session', 'rw-favourites'].includes(e.key)) paintSaved(); });

function toast(text, link) {
  let t = $('lt-toast');
  if (!t) { t = document.createElement('div'); t.id = 'lt-toast'; t.className = 'lt-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = `<span>${esc(text)}</span>${link ? `<a href="${link[0]}">${esc(link[1])}</a>` : ''}`;
  t.hidden = false;
  t.style.transform = '';
  clearTimeout(t.timer);
  t.timer = setTimeout(() => { t.hidden = true; }, 5000);
  setTimeout(() => {
    const au = document.querySelector('.au-toast:not([hidden])');
    if (au) t.style.transform = `translate(-50%, -${au.offsetHeight + 12}px)`;
  });
}

// ---------- Boot ----------

function missing(text) {
  RWSeo.notFound(text);
  const links = Object.keys(KINDS).map((k) => `<li><a href="${pageUrl(k, 'thessaloniki')}">${esc(KINDS[k].label)} στη Θεσσαλονίκη</a></li>`).join('');
  $('sp').innerHTML = `<section class="wrap ar-missing"><h1>${esc(text)}</h1><p>Δες μία από αυτές:</p><ul>${links}</ul></section>`;
}

Promise.all([
  fetch('data/listings.json').then((r) => r.json()),
  fetch(RWI18n.data('areas.json')).then((r) => r.json()),
  fetch('data/demo-user.json').then((r) => r.json()).catch(() => ({})),
]).then(([cat, as, demo]) => {
  listings = cat.listings;
  areas = as;
  demoFavs = (demo.favourites || []).map((f) => f.id);
  snapshot = cat.snapshot;
  const q = RWRoute.params();
  kindKey = ALIAS[q.get('k')] || q.get('k') || 'polisi';
  placeKey = q.get('p') || 'thessaloniki';
  kind = KINDS[kindKey];
  place = placeFor(placeKey);
  if (!kind || !place) { missing('Δεν βρέθηκε αυτή η σελίδα'); return; }
  here = listings.filter((l) => RWSearch.matches(l, filterOf(kindKey, place)));
  render();
}).catch(() => missing('Η σελίδα δεν φορτώθηκε.'));
