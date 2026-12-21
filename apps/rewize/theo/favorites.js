// "Αγαπημένα" (favorites.html), a page of the account panel. Listings are real (data/listings.json);
// the user, the dates saved, the prices then and the notes are a demo (data/demo-user.json).
// What the user changes here (removals, notes, the compare set, the alerts switch) is kept in this
// browser only. ?as= (panel.js) shows the page as another kind of user: an owner or a new account has no favourites.

const $ = (id) => document.getElementById(id);
const STORE = 'rw-favourites';
const MAX_COMPARE = 4;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)}\u00A0€`;
const pct = (x) => `${Math.abs(Math.round(x * 100))}%`;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ppsqm = (l) => (!l.ask && l.sqm > 0 ? l.price / l.sqm : null);
const RES = ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'];
const AREA = { 'Μαρτίου': '25ης Μαρτίου' };  // as the area guides write it
const place = (l) => (l.area && l.area !== l.muni ? `${AREA[l.area] || l.area}, ${l.muni}` : l.muni || l.pref);
const savedOn = (iso) => new Date(iso).toLocaleDateString('el-GR', { day: 'numeric', month: 'short' });
const FLOOR = (f) => (f == null ? '—' : f < 0 ? 'Υπόγειο' : f === 0 ? 'Ισόγειο' : `${f}ος`);
const yes = (v) => (v == null ? '—' : v ? 'Ναι' : 'Όχι');
const listingUrl = (id) => `https://rewize.com/akinito/${id}`;
const thumbs = () => {};

function photo(l) {
  return `<img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">`;
}

// ---------- Saved state (this browser only) ----------

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
})();
saved.removed ||= [];
saved.notes ||= {};
saved.compare ||= [];
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private window */ } RWData.changed(STORE, saved); };

let demo, listings, favs = [];

const view = { filter: 'all', sort: 'saved', mode: 'cards' };
const areaCache = new Map();

// Sale homes' median €/m² in the municipality: the yardstick for "cheaper than the area".
function vsArea(l) {
  if (l.mode !== 'sale' || !RES.includes(l.type) || !ppsqm(l)) return null;
  const key = `${l.muni}|${l.pref}`;
  if (!areaCache.has(key)) {
    areaCache.set(key, median(listings.filter((x) => x.mode === 'sale' && RES.includes(x.type) && x.muni === l.muni && x.pref === l.pref).map(ppsqm).filter(Boolean)));
  }
  const m = areaCache.get(key);
  return m ? ppsqm(l) / m - 1 : null;
}

Promise.all([
  fetch('data/demo-user.json').then((r) => r.json()),
  fetch('data/listings.json').then((r) => r.json()),
]).then(([d, data]) => {
  demo = RWPanel.account(d);
  listings = data.listings;
  const byId = new Map(listings.map((l) => [l.id, l]));
  favs = demo.favourites.map((f) => {
    const l = byId.get(f.id);
    const gone = !l;
    const cur = l || { id: f.id, ...f.gone, price: f.savedPrice };
    const change = !gone && !cur.ask && f.savedPrice ? cur.price / f.savedPrice - 1 : 0;
    return { ...f, l: cur, gone, change, note: saved.notes[f.id] ?? f.note ?? '' };
  }).filter((f) => f.l.type);
  RWPanel.shell(demo);
  $('fv-alerts').checked = saved.alerts ?? true;
  saved.compare = saved.compare.filter((id) => live().some((f) => f.id === id && !f.gone));
  render();
});

const live = () => favs.filter((f) => !saved.removed.includes(f.id));

// ---------- Head, chips ----------

function renderHead() {
  const all = live();
  const sale = all.filter((f) => !f.gone && f.l.mode === 'sale').length;
  const rent = all.filter((f) => !f.gone && f.l.mode === 'rent').length;
  const drops = all.filter((f) => f.change < 0).length;
  const gone = all.filter((f) => f.gone).length;
  $('pn-n-favs').textContent = all.length || '';
  $('fv-count').textContent = all.length ? num(all.length) : '';
  const bits = [];
  if (sale) bits.push(`${num(sale)} προς πώληση`);
  if (rent) bits.push(`${num(rent)} προς ενοικίαση`);
  if (drops) bits.push(`<b class="is-good">${drops === 1 ? '1 με χαμηλότερη τιμή' : `${num(drops)} με χαμηλότερη τιμή`}</b> από όταν ${drops === 1 ? 'το αποθήκευσες' : 'τα αποθήκευσες'}`);
  if (gone) bits.push(`${gone === 1 ? '1 δεν είναι πια διαθέσιμο' : `${num(gone)} δεν είναι πια διαθέσιμα`}`);
  $('fv-sum').innerHTML = bits.join(' · ');

  const chips = [['all', 'Όλα', all.length], ['sale', 'Πώληση', sale], ['rent', 'Ενοικίαση', rent], ['drop', 'Μειωμένη τιμή', drops], ['gone', 'Μη διαθέσιμα', gone]]
    .filter(([k, , n]) => k === 'all' || n);
  if (!chips.some(([k]) => k === view.filter)) view.filter = 'all';
  $('fv-chips').innerHTML = chips.map(([k, t, n]) => `<button type="button" data-filter="${k}" aria-pressed="${view.filter === k}">${t}<span>${num(n)}</span></button>`).join('');
  $('fv-chips').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { view.filter = b.dataset.filter; render(); }));
}

// ---------- Cards ----------

function shown() {
  const test = { all: () => true, sale: (f) => !f.gone && f.l.mode === 'sale', rent: (f) => !f.gone && f.l.mode === 'rent', drop: (f) => f.change < 0, gone: (f) => f.gone }[view.filter];
  const by = {
    saved: (a, b) => b.saved.localeCompare(a.saved),
    asc: (a, b) => a.l.price - b.l.price,
    desc: (a, b) => b.l.price - a.l.price,
    'sqm-asc': (a, b) => a.l.sqm - b.l.sqm,
    'sqm-desc': (a, b) => b.l.sqm - a.l.sqm,
    ppsqm: (a, b) => (ppsqm(a.l) ?? Infinity) - (ppsqm(b.l) ?? Infinity),
  }[view.sort];
  // Sale and rent prices don't sort together: rents (per month) go after sales when sorting by price.
  const priceSort = ['asc', 'desc', 'ppsqm'].includes(view.sort);
  return live().filter(test).sort((a, b) => (a.gone - b.gone) || (priceSort ? (a.l.mode === 'rent') - (b.l.mode === 'rent') : 0) || by(a, b));
}

function cardHtml(f) {
  const l = f.l;
  const rent = l.mode === 'rent';
  const per = rent ? ' / μήνα' : '';
  if (f.gone) {
    const similar = `list.html?${RWSearch.toParams({ ...RWSearch.empty(l.mode), cat: 'res', places: [{ key: `muni|${l.muni}|${l.pref}` }], types: [l.type] })}`;
    return `<article class="fv-card is-gone" data-id="${f.id}">
      <div class="fv-card__media"><span class="fv-gone">Δεν είναι πια διαθέσιμο</span>
        <button class="fv-heart" type="button" data-remove="${f.id}" aria-label="Αφαίρεση από τα αγαπημένα"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg></button></div>
      <div class="fv-card__body">
        <div class="fv-price"><span class="fv-price__was">Τελευταία τιμή ${euro(f.savedPrice)}${per}</span></div>
        <h3 class="fv-title">${esc(l.type)} ${num(l.sqm)} τ.μ.</h3>
        <div class="fv-place">${esc(place(l))}</div>
        <p class="fv-gone__text">Η αγγελία αποσύρθηκε. Μπορεί να πουλήθηκε ή να το απέσυρε ο ιδιοκτήτης.</p>
        <div class="fv-card__foot"><a class="fv-link" href="${similar}">Δες παρόμοια στον Δήμο ${esc(l.muni)} →</a></div>
      </div>
    </article>`;
  }
  const badges = [`<span class="fv-badge">${rent ? 'Ενοικίαση' : 'Πώληση'}</span>`];
  if (l.lux) badges.push('<span class="fv-badge fv-badge--lux">Πολυτελές</span>');
  if (f.change < 0) badges.push(`<span class="fv-badge fv-badge--drop">−${pct(f.change)} από ${esc(savedOn(f.saved))}</span>`);
  const v = vsArea(l);
  const per2 = ppsqm(l);
  const insight = per2 ? `<div class="fv-insight"><span>${rent ? `${num(Math.round(per2 * 10) / 10)} €/τ.μ. τον μήνα` : `${euro(Math.round(per2))}/τ.μ.`}</span>${v != null && Math.abs(v) >= 0.02
    ? `<span class="${v < 0 ? 'is-good' : 'is-high'}">${pct(v)} ${v < 0 ? 'κάτω' : 'πάνω'} από την τυπική τιμή του δήμου</span>` : v != null ? '<span>στην τυπική τιμή του δήμου</span>' : ''}</div>` : '';
  const specs = [`${num(l.sqm)} τ.μ.`];
  if (l.bed) specs.push(`${l.bed} ${l.bed === 1 ? 'υπνοδ.' : 'υπνοδ.'}`);
  if (l.bath) specs.push(`${l.bath} ${l.bath === 1 ? 'μπάνιο' : 'μπάνια'}`);
  if (l.fl != null) specs.push(FLOOR(l.fl) === 'Ισόγειο' ? 'Ισόγειο' : `${FLOOR(l.fl)} όροφος`);
  const inCompare = saved.compare.includes(f.id);
  const full = saved.compare.length >= MAX_COMPARE && !inCompare;
  return `<article class="fv-card${inCompare ? ' is-picked' : ''}" data-id="${f.id}">
    <div class="fv-card__media">
      <a href="${listingUrl(l.id)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">${photo(l)}</a>
      <div class="fv-badges">${badges.join('')}</div>
      <button class="fv-heart" type="button" data-remove="${f.id}" aria-label="Αφαίρεση από τα αγαπημένα"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg></button>
    </div>
    <div class="fv-card__body">
      <div class="fv-price"><b>${l.ask ? 'Κατόπιν αιτήματος' : euro(l.price)}</b>${l.ask ? '' : per ? `<small>${per}</small>` : ''}${f.change < 0 ? `<s>${euro(f.savedPrice)}</s>` : ''}${f.change > 0 ? `<span class="fv-up">+${pct(f.change)}</span>` : ''}</div>
      <h3 class="fv-title"><a href="${listingUrl(l.id)}" target="_blank" rel="noopener">${esc(l.type)} ${num(l.sqm)} τ.μ.</a></h3>
      <div class="fv-place">${esc(place(l))} · #${l.id}</div>
      <div class="fv-specs">${specs.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
      ${insight}
      <div class="fv-note-box" data-note="${f.id}">${noteHtml(f)}</div>
      <div class="fv-card__foot">
        <label class="fv-pick${full ? ' is-full' : ''}"><input type="checkbox" data-compare="${f.id}"${inCompare ? ' checked' : ''}${full ? ' disabled' : ''}><span>Σύγκριση</span></label>
        <span class="fv-saved">Από ${esc(savedOn(f.saved))}</span>
        <a class="fv-visit" href="me.html#chat">Ζήτα επίσκεψη</a>
      </div>
    </div>
  </article>`;
}

function noteHtml(f) {
  return f.note
    ? `<button class="fv-note" type="button" data-edit="${f.id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg><span>${esc(f.note)}</span></button>`
    : `<button class="fv-note-add" type="button" data-edit="${f.id}">+ Σημείωση</button>`;
}

function render() {
  renderHead();
  const all = live();
  $('fv-empty').hidden = all.length > 0;
  $('fv-alerts').closest('label').hidden = !all.length;  // nothing to be told about yet
  $('fv-bar').hidden = !all.length;
  $('fv-body').hidden = !all.length;
  const rows = shown();
  $('fv-grid').innerHTML = rows.map(cardHtml).join('');
  thumbs($('fv-grid'));
  wireCards();
  renderTray();
  if (view.mode === 'map') drawMap(rows);
}

function wireCards() {
  const grid = $('fv-grid');
  grid.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => remove(Number(b.dataset.remove))));
  grid.querySelectorAll('[data-compare]').forEach((c) => c.addEventListener('change', () => {
    const id = Number(c.dataset.compare);
    saved.compare = c.checked ? [...saved.compare, id].slice(0, MAX_COMPARE) : saved.compare.filter((x) => x !== id);
    persist();
    render();
    grid.querySelector(`[data-compare="${id}"]`)?.focus();
  }));
  grid.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editNote(Number(b.dataset.edit))));
}

// ---------- Notes ----------

function editNote(id) {
  const f = favs.find((x) => x.id === id);
  const box = document.querySelector(`[data-note="${id}"]`);
  box.innerHTML = `<label class="sr-only" for="note-${id}">Σημείωση</label>
    <textarea id="note-${id}" rows="3" maxlength="300" placeholder="π.χ. να ρωτήσω για το πάρκινγκ">${esc(f.note)}</textarea>
    <div class="fv-note-edit"><small>Μόνο εσύ βλέπεις τις σημειώσεις σου.</small><button type="button" class="fv-note-done">Έτοιμο</button></div>`;
  const ta = box.querySelector('textarea');
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  const done = () => {
    f.note = ta.value.trim();
    saved.notes[id] = f.note;
    persist();
    box.innerHTML = noteHtml(f);
    box.querySelector('[data-edit]').addEventListener('click', () => editNote(id));
    box.querySelector('[data-edit]').focus();
  };
  box.querySelector('.fv-note-done').addEventListener('click', done);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(); }
    if (e.key === 'Escape') { ta.value = f.note; done(); }
  });
}

// ---------- Remove, with undo ----------

let toastTimer;
function remove(id) {
  const f = favs.find((x) => x.id === id);
  saved.removed.push(id);
  saved.compare = saved.compare.filter((x) => x !== id);
  persist();
  render();
  $('fv-toast-text').textContent = `Αφαιρέθηκε: ${f.l.type} ${num(f.l.sqm)} τ.μ., ${place(f.l)}`;
  $('fv-toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('fv-toast').hidden = true; }, 7000);
  $('fv-undo').onclick = () => {
    saved.removed = saved.removed.filter((x) => x !== id);
    persist();
    $('fv-toast').hidden = true;
    render();
  };
}

// ---------- Compare ----------

function renderTray() {
  const n = saved.compare.length;
  $('fv-tray').hidden = n === 0;
  $('fv-tray-text').textContent = n === 1 ? 'Διάλεξε τουλάχιστον ένα ακόμη για σύγκριση' : `${num(n)} ακίνητα για σύγκριση${n === MAX_COMPARE ? ' (μέχρι 4)' : ''}`;
  $('fv-compare-open').disabled = n < 2;
  // In the iOS app the tray is native, above the app's tabs (RWApp.bar, i18n.js; the site's is hidden in app.css).
  window.RWApp?.bar({ bottom: n ? [
    n < 2 ? { id: 'compare', label: 'Διάλεξε ένα ακόμη για σύγκριση', kind: 'primary', disabled: true }
      : { id: 'compare', label: `Σύγκρινε ${num(n)} ακίνητα`, short: 'Σύγκρινε', kind: 'primary', run: openCompare },
    { id: 'clear', label: 'Καθαρισμός σύγκρισης', icon: 'xmark', kind: 'icon', run: () => $('fv-tray-clear').click() },
  ] : [] });
}
$('fv-tray-clear').addEventListener('click', () => { saved.compare = []; persist(); render(); });
$('fv-compare-open').addEventListener('click', openCompare);
$('fv-compare-close').addEventListener('click', () => $('fv-compare').close());
$('fv-compare').addEventListener('click', (e) => { if (e.target === $('fv-compare')) $('fv-compare').close(); });

function openCompare() {
  const items = saved.compare.map((id) => favs.find((f) => f.id === id)).filter(Boolean);
  // The best value of a row (all of them on a tie); none when every value is the same.
  const best = (vals, low = true) => {
    const ok = vals.filter((v) => v != null);
    if (ok.length < 2 || new Set(ok).size < 2) return [];
    const b = low ? Math.min(...ok) : Math.max(...ok);
    return vals.map((v, i) => (v === b ? i : -1)).filter((i) => i >= 0);
  };
  const sameMode = new Set(items.map((f) => f.l.mode)).size === 1;
  const row = (label, cells, hi = []) => `<tr><th scope="row">${label}</th>${cells.map((c, i) => `<td${hi.includes(i) ? ' class="is-best"' : ''}>${c}</td>`).join('')}</tr>`;
  const L = items.map((f) => f.l);
  const per = L.map(ppsqm);
  const wk = (k) => L.map((l) => (l.wk && l.wk[k] != null ? `${num(l.wk[k])}′ με τα πόδια` : '—'));
  $('fv-table').innerHTML = `<thead><tr><td></td>${items.map((f) => `<th scope="col"><a href="${listingUrl(f.l.id)}" target="_blank" rel="noopener">${photo(f.l)}<span>${esc(f.l.type)} ${num(f.l.sqm)} τ.μ.</span><small>${esc(place(f.l))}</small></a></th>`).join('')}</tr></thead><tbody>
    ${row('Τιμή', L.map((l) => (l.ask ? 'Κατόπιν αιτήματος' : `<b>${euro(l.price)}</b>${l.mode === 'rent' ? ' / μήνα' : ''}`)), sameMode ? best(L.map((l) => (l.ask ? null : l.price))) : [])}
    ${row('Από όταν το αποθήκευσες', items.map((f) => (f.change < 0 ? `<span class="is-good">−${pct(f.change)}</span>` : f.change > 0 ? `+${pct(f.change)}` : 'Ίδια τιμή')))}
    ${row('€ ανά τ.μ.', per.map((v, i) => (v ? (L[i].mode === 'rent' ? `${num(Math.round(v * 10) / 10)} €` : euro(Math.round(v))) : '—')), sameMode ? best(per) : [])}
    ${row('Σε σχέση με την τυπική τιμή του δήμου', L.map((l) => { const v = vsArea(l); return v == null ? '—' : `<span class="${v < 0 ? 'is-good' : ''}">${pct(v)} ${v < 0 ? 'κάτω' : 'πάνω'}</span>`; }))}
    ${row('Εμβαδόν', L.map((l) => `${num(l.sqm)} τ.μ.`), best(L.map((l) => l.sqm), false))}
    ${row('Υπνοδωμάτια', L.map((l) => l.bed ?? '—'), best(L.map((l) => l.bed ?? null), false))}
    ${row('Μπάνια', L.map((l) => l.bath ?? '—'))}
    ${row('Όροφος', L.map((l) => FLOOR(l.fl)))}
    ${row('Ανελκυστήρας', L.map((l) => yes(l.lift)))}
    ${row('Έτος κατασκευής', L.map((l) => l.yr || '—'), best(L.map((l) => l.yr || null), false))}
    ${row('Ενεργειακή κλάση', L.map((l) => l.en || '—'))}
    ${row('Θέρμανση', L.map((l) => esc(l.heat || '—')))}
    ${row('Κατάσταση', L.map((l) => esc(l.cond || '—')))}
    ${row('Επιπλωμένο', L.map((l) => yes(l.furn)))}
    ${row('Σούπερ μάρκετ', wk('super'), best(L.map((l) => l.wk?.super ?? null)))}
    ${row('Σχολείο', wk('school'), best(L.map((l) => l.wk?.school ?? null)))}
    ${row('Η σημείωσή σου', items.map((f) => (f.note ? esc(f.note) : '—')))}
  </tbody>`;
  thumbs($('fv-table'));
  $('fv-compare').showModal();
}

// ---------- Sort, view, alerts ----------

$('fv-sort').addEventListener('change', (e) => { view.sort = e.target.value; render(); });
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  view.mode = b.dataset.view;
  document.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  $('fv-grid').hidden = view.mode === 'map';
  $('fv-map-wrap').hidden = view.mode !== 'map';
  render();
}));
$('fv-alerts').addEventListener('change', (e) => { saved.alerts = e.target.checked; persist(); });

// ---------- Map ----------

let map, pins, markers = [];
function drawMap(rows) {
  if (!window.L) return;
  if (!map) {
    map = L.map('fv-map', { zoomControl: true, attributionControl: false, scrollWheelZoom: false, zoomSnap: 0.5, maxZoom: 15 });
    pins = L.layerGroup().addTo(map);
    map.on('zoomend', declutter);
    fetch('data/basemap.json').then((r) => r.json()).then((geo) => {
      L.geoJSON(geo, { interactive: false, style: { color: '#D9D5CB', weight: 0.8, fillColor: '#FBFAF7', fillOpacity: 1 } }).addTo(map).bringToBack();
    }).catch(() => {});
  }
  pins.clearLayers();
  markers = [];
  const pts = [];
  rows.filter((f) => !f.gone && f.l.lat != null).forEach((f) => {
    const l = f.l;
    const ll = [l.lat, l.lng];
    pts.push(ll);
    const label = l.ask ? '—' : l.mode === 'rent' ? `${num(l.price)} €` : `${num(Math.round(l.price / 1000))}K`;
    const m = L.marker(ll, { icon: L.divIcon({ className: `fv-pin${f.change < 0 ? ' is-drop' : ''}`, iconSize: [0, 0], html: `<span>${label}</span>` }) }).addTo(pins);
    m.bindPopup(`<a class="fv-pop" href="${listingUrl(l.id)}" target="_blank" rel="noopener">${photo(l)}<b>${l.ask ? 'Κατόπιν αιτήματος' : euro(l.price)}${l.mode === 'rent' ? ' / μήνα' : ''}</b><span>${esc(l.type)} ${num(l.sqm)} τ.μ. · ${esc(place(l))}</span></a>`, { closeButton: false, minWidth: 220 });
    m.on('popupopen', (e) => thumbs(e.popup.getElement()));
    markers.push(m);
  });
  setTimeout(() => {
    map.invalidateSize();
    const b = L.latLngBounds(pts);
    // Room above the pins for prices stacked upwards (declutter).
    if (b.isValid()) map.fitBounds(b, { paddingTopLeft: [50, 60 + 28 * pts.length], paddingBottomRight: [50, 40], maxZoom: 14, animate: false });
    else map.setView([40.6, 22.95], 11);
    declutter();
  }, 0);
}

// Prices close together on screen are stacked upwards so each stays readable.
function declutter() {
  const placed = [];
  markers.map((m) => ({ m, p: map.latLngToContainerPoint(m.getLatLng()) })).sort((a, b) => b.p.y - a.p.y).forEach(({ m, p }) => {
    let dy = 0;
    while (placed.some((q) => Math.abs(q.x - p.x) < 64 && Math.abs(q.y - (p.y + dy)) < 28)) dy -= 28;
    placed.push({ x: p.x, y: p.y + dy });
    const span = m.getElement()?.querySelector('span');
    if (span) span.style.marginTop = `${dy}px`;
  });
}
