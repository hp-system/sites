// "Τιμές ακινήτων" (prices.html). The index is worked out here from the catalogue (data/listings.json),
// with rewize.com's method: asking prices of homes with price and size, municipalities with 5+ listings,
// the median €/m² and the middle half (25%–75%) as the range.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n, d = 0) => Number(n).toLocaleString('el-GR', { minimumFractionDigits: d, maximumFractionDigits: d });
const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
const MONTHS_OF = ['Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου', 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου'];
const MIN_MUNI = 5;
const MIN_AREA = 3;

// The catalogue keeps municipalities in the genitive ("Θέρμης"); a table reads better in the nominative.
const NOM = {
  'Θεσσαλονίκης': 'Δήμος Θεσσαλονίκης', 'Αθηνών': 'Δήμος Αθηναίων', 'Θέρμης': 'Θέρμη', 'Καλαμαριάς': 'Καλαμαριά',
  'Θερμαϊκού': 'Θερμαϊκός', 'Πυλαίας-Χορτιάτη': 'Πυλαία-Χορτιάτης', 'Κασσάνδρας': 'Κασσάνδρα', 'Γλυφάδας': 'Γλυφάδα',
  'Νέας Προποντίδας': 'Νέα Προποντίδα', 'Νεάπολης-Συκεών': 'Νεάπολη-Συκιές', 'Κερατσινίου Δραπετσώνας': 'Κερατσίνι-Δραπετσώνα',
  'Αμπελοκήπων-Μενεμένης': 'Αμπελόκηποι-Μενεμένη', 'Σιθωνίας': 'Σιθωνία', 'Κορυδαλλού': 'Κορυδαλλός',
  'Κορδελιου-Ευόσμου': 'Κορδελιό-Εύοσμος', 'Βέροιας': 'Βέροια', 'Παύλου Μέλα': 'Παύλος Μελάς', 'Πολυγύρου': 'Πολύγυρος',
  'Ελληνικού Αργυρούπολης': 'Ελληνικό-Αργυρούπολη', 'Χαλκηδόνας': 'Χαλκηδόνα', 'Ωραιοκάστρου': 'Ωραιόκαστρο',
  'Νέας Σμύρνης': 'Νέα Σμύρνη', 'Αλίμου': 'Άλιμος', 'Αγίου Δημητρίου': 'Άγιος Δημήτριος', 'Περιστερίου': 'Περιστέρι',
  'Νίκαιας Αγίου Ιωάννη Ρέντη': 'Νίκαια-Άγιος Ιωάννης Ρέντης', 'Παιανίας': 'Παιανία', 'Λαγκαδά': 'Λαγκαδάς', 'Δέλτα': 'Δέλτα',
};
const PREF = { 'Πειραιώς': 'Πειραιάς', 'Ημαθίας': 'Ημαθία', 'Ανατολικής Αττικής': 'Ανατολική Αττική', 'Δυτικής Αττικής': 'Δυτική Αττική' };
// Area names as the area guides write them.
const AREA = { 'Μαρτίου': '25ης Μαρτίου' };
const muniName = (m) => NOM[m] || (/(ς|ου|ων)$/.test(m) ? `Δήμος ${m}` : m);
const prefName = (p) => PREF[p] || p;
const REGIONS = [
  ['thess', 'Θεσσαλονίκη', (p) => p === 'Θεσσαλονίκη'],
  ['att', 'Αθήνα και Πειραιάς', (p) => ['Αθήνα', 'Πειραιώς', 'Ανατολικής Αττικής', 'Δυτικής Αττικής'].includes(p)],
  ['chalk', 'Χαλκιδική', (p) => p === 'Χαλκιδική'],
  ['other', 'Άλλοι', null],
];
const regionOf = (pref) => (REGIONS.find(([, , t]) => t && t(pref)) || REGIONS[3])[0];

function quantile(sorted, p) {
  const k = (sorted.length - 1) * p, f = Math.floor(k), c = Math.min(f + 1, sorted.length - 1);
  return sorted[f] + (sorted[c] - sorted[f]) * (k - f);
}
function stats(items) {
  const per = items.map((l) => l.price / l.sqm).sort((a, b) => a - b);
  const prices = items.map((l) => l.price).sort((a, b) => a - b);
  return { n: items.length, med: quantile(per, 0.5), lo: quantile(per, 0.25), hi: quantile(per, 0.75), price: quantile(prices, 0.5) };
}
const listHref = (mode, place) => `list.html?${RWSearch.toParams({ ...RWSearch.empty(mode), cat: 'res', places: place ? [{ key: place }] : [] })}`;

let index = { sale: [], rent: [] };
let guides = [];
const state = { sale: { sort: 'n', region: '' }, rent: { sort: 'n', region: '' } };

Promise.all([
  fetch('data/listings.json').then((r) => r.json()),
  fetch(RWI18n.data('areas.json')).then((r) => r.json()).catch(() => []),
]).then(([data, areas]) => {
  guides = areas;
  const homes = data.listings.filter((l) => RWSearch.CATEGORY.res.includes(l.type) && !l.ask && l.price > 0 && l.sqm > 0);
  for (const mode of ['sale', 'rent']) {
    const byMuni = new Map();
    homes.filter((l) => l.mode === mode).forEach((l) => {
      const k = `${l.muni}|${l.pref}`;
      if (!byMuni.has(k)) byMuni.set(k, []);
      byMuni.get(k).push(l);
    });
    index[mode] = [...byMuni.values()].filter((v) => v.length >= MIN_MUNI).map((v) => {
      const { muni, pref } = v[0];
      const byArea = new Map();
      v.filter((l) => l.area && l.area !== l.muni).forEach((l) => { if (!byArea.has(l.area)) byArea.set(l.area, []); byArea.get(l.area).push(l); });
      const hoods = [...byArea].filter(([, a]) => a.length >= MIN_AREA).map(([area, a]) => ({ area, ...stats(a) })).sort((a, b) => b.med - a.med);
      return { muni, pref, name: muniName(muni), region: regionOf(pref), hoods, ...stats(v) };
    });
    index[mode].forEach((r, i) => { r.id = `${mode}-${i}`; });
  }
  writeDates(data.snapshot, homes.length);
  renderTops();
  renderChips('sale');
  ['sale', 'rent'].forEach(renderRows);
  setupCalc();
});

function writeDates(snap, nHomes) {
  const [y, m, d] = (snap || '').split('-').map(Number);
  const month = `${MONTHS[m - 1]} ${y}`;
  $('pr-month-eyebrow').textContent = month;
  $('pr-date').textContent = `${d} ${MONTHS_OF[m - 1]} ${y}`;
  $('pr-date').setAttribute('datetime', snap);
  $('pr-n-res').textContent = num(nHomes);
  $('pr-n-muni').textContent = num(index.sale.length);
  $('cite-text').textContent = `Πηγή: ReWize, Τιμές ακινήτων, ${month}, rewize.com/times-akiniton`;
  document.title = `Τιμές ακινήτων ανά τ.μ. ανά δήμο, ${month} | ReWize`;
  // Structured data for the index, dated by the snapshot it was worked out from.
  const ld = document.createElement('script');
  ld.type = 'application/ld+json';
  ld.textContent = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Dataset', '@id': 'https://rewize.com/times-akiniton#dataset',
    url: 'https://rewize.com/times-akiniton', inLanguage: 'el', name: `Τιμές ακινήτων ανά δήμο (ReWize), ${month}`,
    description: `Διάμεση ζητούμενη τιμή ανά τετραγωνικό μέτρο για κατοικίες προς πώληση και ενοικίαση ανά δήμο, από τις ενεργές αγγελίες του δικτύου ReWize (${snap}). Ζητούμενες τιμές, όχι τιμές συμβολαίων· δήμοι με τουλάχιστον ${MIN_MUNI} αγγελίες.`,
    temporalCoverage: snap.slice(0, 7), dateModified: snap, isAccessibleForFree: true, creditText: 'Πηγή: ReWize',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    variableMeasured: ['Διάμεση ζητούμενη τιμή πώλησης ανά τ.μ. (€)', 'Διάμεσο ζητούμενο μίσθωμα ανά τ.μ. τον μήνα (€)'],
    creator: { '@type': 'Organization', '@id': 'https://rewize.com/#organization', name: 'ReWize Real Estate', url: 'https://rewize.com/' },
  });
  document.head.append(ld);
}

// The two city municipalities and the dearest one.
function renderTops() {
  const s = index.sale;
  const pick = [s.find((r) => r.muni === 'Θεσσαλονίκης'), s.find((r) => r.muni === 'Αθηνών')].filter(Boolean);
  const dear = [...s].sort((a, b) => b.med - a.med).find((r) => !pick.includes(r));
  if (dear) pick.push(dear);
  $('pr-tops').innerHTML = pick.map((r, i) => `<a class="pr-top${i === 2 ? ' pr-top--dear' : ''}" href="#m-${r.id}" data-open="${r.id}">
      <span class="pr-top__name">${i === 2 ? '<em>Ο ακριβότερος</em>' : ''}${esc(r.name)}</span>
      <span class="pr-top__value">${num(r.med)}<small> €/τ.μ.</small></span>
      <span class="pr-top__meta">Τυπική τιμή ${num(round(r.price, 1000))}\u00A0€ · ${num(r.n)} αγγελίες</span>
    </a>`).join('');
  $('pr-tops').querySelectorAll('[data-open]').forEach((a) => a.addEventListener('click', () => {
    const row = document.getElementById(`m-${a.dataset.open}`);
    if (row && !row.classList.contains('is-open')) row.querySelector('.pr-row__main').click();
  }));
}

const round = (v, to) => Math.round(v / to) * to;

function renderChips(mode) {
  const box = document.querySelector(`.pr-chips[data-for="${mode}"]`);
  const used = REGIONS.filter(([k]) => index[mode].some((r) => r.region === k));
  box.innerHTML = [['', 'Όλοι'], ...used].map(([k, t]) => `<button type="button" data-region="${k}" aria-pressed="${state[mode].region === k}">${t}</button>`).join('');
  box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    state[mode].region = b.dataset.region;
    box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    renderRows(mode);
  }));
}
document.querySelectorAll('[data-sort]').forEach((sel) => sel.addEventListener('change', () => {
  state[sel.dataset.sort].sort = sel.value;
  renderRows(sel.dataset.sort);
}));

function renderRows(mode) {
  const rent = mode === 'rent';
  const { sort, region } = state[mode];
  const rows = index[mode].filter((r) => !region || r.region === region);
  const by = { n: (a, b) => b.n - a.n, desc: (a, b) => b.med - a.med, asc: (a, b) => a.med - b.med, name: (a, b) => RWI18n.t(a.name).localeCompare(RWI18n.t(b.name), RWI18n.lang) };  // by the name as shown
  rows.sort(by[sort]);
  // One scale for the whole table, so bars compare across municipalities.
  const step = rent ? 5 : 1000;
  const max = Math.ceil(Math.max(...index[mode].map((r) => r.hi)) / step) * step;
  const pct = (v) => `${Math.min(100, (v / max) * 100).toFixed(2)}%`;
  const per = (v) => (rent ? `${num(v, 1)}\u00A0€` : `${num(v)}\u00A0€`);
  const ticks = [];
  for (let t = 0; t <= max; t += step) ticks.push(`<span style="left:${pct(t)}">${t === 0 ? '0' : rent ? `${t} €` : `${num(t / 1000)}K`}</span>`);
  const box = $(`${mode}-rows`);
  if (rent) {
    $('rent-note').textContent = index.rent.length < 6
      ? `Μηνιαίο μίσθωμα ανά τετραγωνικό. Σήμερα μόνο ${num(index.rent.length)} δήμοι έχουν ${MIN_MUNI} ή περισσότερες αγγελίες ενοικίασης κατοικιών.`
      : 'Μηνιαίο μίσθωμα ανά τετραγωνικό και το τυπικό μίσθωμα του μήνα.';
  }
  box.innerHTML = `<div class="pr-axis" aria-hidden="true"><span class="pr-axis__l">Δήμος</span><span class="pr-axis__track">${ticks.join('')}</span><span class="pr-axis__r">Διάμεση €/τ.μ.${rent ? ' / μήνα' : ''}</span></div>`
    + rows.map((r) => `<div class="pr-row" role="listitem" id="m-${r.id}" data-id="${r.id}">
      <button class="pr-row__main" type="button" aria-expanded="false" aria-controls="d-${r.id}">
        <span class="pr-row__name"><b>${esc(r.name)}</b><small>${esc(prefName(r.pref))} · ${num(r.n)} αγγελίες</small></span>
        <span class="pr-row__track" aria-hidden="true"><i style="left:${pct(r.lo)};width:calc(${pct(r.hi)} - ${pct(r.lo)})"></i><b style="left:${pct(r.med)}"></b></span>
        <span class="pr-row__val"><b>${per(r.med)}</b><small>${per(r.lo)}–${per(r.hi)}</small></span>
        <span class="pr-row__chev" aria-hidden="true"></span>
      </button>
      <div class="pr-row__more" id="d-${r.id}" hidden></div>
    </div>`).join('')
    + (rows.length ? '' : '<p class="pr-empty">Κανένας δήμος σε αυτή την περιοχή.</p>');
  box.querySelectorAll('.pr-row__main').forEach((b) => b.addEventListener('click', () => toggle(b, mode)));
}

function toggle(btn, mode) {
  const row = btn.closest('.pr-row');
  const more = row.querySelector('.pr-row__more');
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', open);
  row.classList.toggle('is-open', open);
  more.hidden = !open;
  if (!open || more.childElementCount) return;
  const r = index[mode].find((x) => x.id === row.dataset.id);
  const rent = mode === 'rent';
  const per = (v) => (rent ? `${num(v, 1)}\u00A0€` : `${num(v)}\u00A0€`);
  const guideFor = (area) => guides.find((g) => g.muni === r.muni && (area ? g.area === area : !g.area));
  const muniGuide = guideFor('');
  const typical = rent ? `${num(round(r.price, 10))}\u00A0€ τον μήνα` : `${num(round(r.price, 1000))}\u00A0€`;
  const hoods = r.hoods.length
    ? `<h4>Ανά γειτονιά</h4><ul class="pr-hoods">${r.hoods.map((h) => {
      const g = guideFor(h.area);
      const href = g ? `area.html?a=${g.slug}` : listHref(mode, `area|${h.area}|${r.muni}|${r.pref}`);
      return `<li><a href="${href}"><span>${esc(AREA[h.area] || h.area)}${g ? '<em>οδηγός</em>' : ''}</span><b>${per(h.med)}</b><small>${num(h.n)} αγγελίες</small></a></li>`;
    }).join('')}</ul>`
    : `<p class="pr-hoods__none">Καμία γειτονιά του δήμου δεν έχει ακόμη ${MIN_AREA} αγγελίες.</p>`;
  more.innerHTML = `<div class="pr-more__facts">
      <div><span>Τυπική ${rent ? 'μίσθωση' : 'τιμή'}</span><b>${typical}</b></div>
      <div><span>Μεσαίο μισό</span><b>${per(r.lo)} – ${per(r.hi)}</b></div>
      <div><span>Αγγελίες</span><b>${num(r.n)}</b></div>
    </div>
    ${hoods}
    <div class="pr-more__links">
      <a class="btn" href="${listHref(mode, `muni|${r.muni}|${r.pref}`)}">Δείτε τα ακίνητα</a>
      ${muniGuide ? `<a class="btn btn--ghost" href="area.html?a=${muniGuide.slug}">Οδηγός: ${esc(muniGuide.name)}</a>` : ''}
      <button class="pr-more__calc" type="button" data-calc="${esc(r.muni)}" data-mode="${mode}">Υπολογισμός για αυτόν τον δήμο ↑</button>
    </div>`;
  more.querySelector('[data-calc]').addEventListener('click', (e) => {
    setCalc(e.currentTarget.dataset.mode, e.currentTarget.dataset.calc);
    $('calc-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

// ---------- Calculator ----------

const calc = { mode: 'sale', muni: 'Θεσσαλονίκης', sqm: 90 };
function fillMunis() {
  const rows = [...index[calc.mode]].sort((a, b) => RWI18n.t(a.name).localeCompare(RWI18n.t(b.name), RWI18n.lang));
  if (!rows.some((r) => r.muni === calc.muni)) calc.muni = [...index[calc.mode]].sort((a, b) => b.n - a.n)[0]?.muni;
  $('calc-muni').innerHTML = rows.map((r) => `<option value="${esc(r.muni)}"${r.muni === calc.muni ? ' selected' : ''}>${esc(r.name)} (${esc(prefName(r.pref))})</option>`).join('');
}
function setCalc(mode, muni) {
  calc.mode = mode;
  document.querySelector(`input[name="calc-mode"][value="${mode}"]`).checked = true;
  if (muni) calc.muni = muni;
  fillMunis();
  showCalc();
}
function setupCalc() {
  fillMunis();
  document.querySelectorAll('input[name="calc-mode"]').forEach((i) => i.addEventListener('change', () => setCalc(i.value)));
  $('calc-muni').addEventListener('change', (e) => { calc.muni = e.target.value; showCalc(); });
  const sqm = (v, from) => {
    const n = Math.max(15, Math.min(1000, Number(v) || 0));
    calc.sqm = n;
    if (from !== 'num') $('calc-sqm').value = n;
    if (from !== 'range') $('calc-range').value = Math.min(250, n);
    showCalc();
  };
  $('calc-sqm').addEventListener('input', (e) => { if (e.target.value) sqm(e.target.value, 'num'); });
  $('calc-sqm').addEventListener('change', (e) => sqm(e.target.value));
  $('calc-range').addEventListener('input', (e) => sqm(e.target.value, 'range'));
  showCalc();
}
function showCalc() {
  const r = index[calc.mode].find((x) => x.muni === calc.muni);
  if (!r) return;
  const rent = calc.mode === 'rent';
  const to = rent ? 10 : 1000;
  const v = round(r.med * calc.sqm, to), lo = round(r.lo * calc.sqm, to), hi = round(r.hi * calc.sqm, to);
  $('calc-label').textContent = rent ? 'Τυπικό ζητούμενο μίσθωμα' : 'Τυπική ζητούμενη τιμή';
  $('calc-value').innerHTML = `${num(v)}\u00A0€${rent ? '<small> / μήνα</small>' : ''}`;
  $('calc-span').textContent = `Συνήθως από ${num(lo)}\u00A0€ έως ${num(hi)}\u00A0€${rent ? ' τον μήνα' : ''}`;
  const bar = $('calc-bar');
  bar.querySelector('i').style.left = `${((r.med - r.lo) / (r.hi - r.lo)) * 100}%`;
  $('calc-fine').textContent = `${num(calc.sqm)} τ.μ. × ${rent ? num(r.med, 1) : num(r.med)}\u00A0€/τ.μ., η διάμεση τιμή από ${num(r.n)} αγγελίες κατοικιών ${rent ? 'προς ενοικίαση' : 'προς πώληση'} (${r.name}). Ζητούμενες τιμές, όχι τιμές συμβολαίων.`;
  $('calc-list').href = listHref(calc.mode, `muni|${r.muni}|${r.pref}`);
}

// ---------- Citation ----------

$('cite-copy').addEventListener('click', async () => {
  const b = $('cite-copy');
  try { await navigator.clipboard.writeText($('cite-text').textContent); } catch { return; }
  b.querySelector('span').textContent = 'Αντιγράφηκε';
  setTimeout(() => { b.querySelector('span').textContent = 'Αντιγραφή αναφοράς'; }, 1800);
});
