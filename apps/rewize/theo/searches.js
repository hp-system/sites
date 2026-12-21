// "Οι αναζητήσεις μου" (searches.html), a page of the account panel. Each saved search is a set of
// list.html filters (data/demo-user.json, a demo); what matches today and what is new since the last
// visit come from the catalogue (data/listings.json). What the user changes here (names, email
// frequency, deletions) is kept in this browser only. ?as= (panel.js) shows the page as another kind of user: an owner or a new account has no saved searches.

const $ = (id) => document.getElementById(id);
const STORE = 'rw-searches';
const FEW = 12;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)} €`;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const day = (iso, long) => new Date(iso).toLocaleDateString('el-GR', long ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
const AREA = { 'Μαρτίου': '25ης Μαρτίου' };
const place = (l) => (l.area && l.area !== l.muni ? `${AREA[l.area] || l.area}, ${l.muni}` : l.muni || l.pref);
const listingUrl = (id) => `https://rewize.com/akinito/${id}`;
const FREQ = [['instant', 'Αμέσως'], ['daily', 'Μία φορά τη μέρα'], ['weekly', 'Μία φορά την εβδομάδα'], ['off', 'Ποτέ']];
const thumbs = () => {};
// A search's key from a data attribute: the demo's are numbers, those saved on list.html strings.
const keyOf = (v) => (/^\d+$/.test(v) ? Number(v) : v);

function photo(l) {
  return `<img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">`;
}

// A place filter from its key, as list.html writes it ("pref|…", "muni|…|…", "area|…|…|…").
function placeFromKey(key) {
  const [kind, a, b, c] = key.split('|');
  if (kind === 'pref') return { key, label: `${a}, όλος ο νομός`, test: (l) => l.pref === a };
  if (kind === 'muni') return { key, label: `Δήμος ${a}`, test: (l) => l.muni === a && l.pref === b };
  if (kind === 'area') return { key, label: `${AREA[a] || a}, Δήμος ${b}`, test: (l) => l.area === a && l.muni === b && l.pref === c };
  return null;
}

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
})();
saved.removed ||= [];
saved.names ||= {};
saved.freq ||= {};
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private window */ } RWData.changed(STORE, saved); };

let demo, listings, searches = [];

Promise.all([
  fetch('data/demo-user.json').then((r) => r.json()),
  fetch('data/listings.json').then((r) => r.json()),
]).then(([d, data]) => {
  demo = RWPanel.account(d);
  listings = data.listings;
  const favs = new Set(d.favourites.map((f) => f.id));
  searches = demo.searches.map((s) => {
    const f = RWSearch.fromParams(new URLSearchParams(s.query), placeFromKey);
    const all = listings.filter((l) => RWSearch.matches(l, f)).sort((a, b) => b.id - a.id);
    return { ...s, i: s.key, f, all, fresh: all.filter((l) => l.id > s.lastSeenId && !favs.has(l.id)) };
  }).sort((a, b) => b.created.localeCompare(a.created));
  RWPanel.shell(demo);
  render();
});

const live = () => searches.filter((s) => !saved.removed.includes(s.i));
const nameOf = (s) => saved.names[s.i] ?? s.name;
const freqOf = (s) => saved.freq[s.i] ?? s.freq ?? (s.alerts ? 'daily' : 'off');

function render() {
  const all = live();
  const fresh = all.reduce((n, s) => n + s.fresh.length, 0);
  $('pn-n-searches').textContent = all.length || '';
  $('sr-count').textContent = all.length ? num(all.length) : '';
  $('sr-sum').innerHTML = !all.length ? ''
    : fresh ? `<b class="is-good">${fresh === 1 ? '1 νέο ακίνητο' : `${num(fresh)} νέα ακίνητα`}</b> από την τελευταία σου επίσκεψη (${esc(day(demo.lastVisit))})`
      : `Τίποτα νέο από την τελευταία σου επίσκεψη (${esc(day(demo.lastVisit))})`;
  $('sr-empty').hidden = all.length > 0;
  $('sr-list').innerHTML = all.map(cardHtml).join('');
  thumbs($('sr-list'));
  wire();
}

// Chips: the transaction, the place, the kind of property, then whatever else the filters hold.
function chips(s) {
  const f = s.f;
  const out = [f.places.length ? f.places.map((p) => p.label).join(', ') : 'Όλη η Ελλάδα'];
  out.push(f.types.length ? f.types.join(', ') : RWSearch.CAT_NAME[f.cat] || 'Όλες οι κατηγορίες');
  const month = f.mode === 'rent' ? ' / μήνα' : '';
  if (f.min != null && f.max != null) out.push(`${euro(f.min)} – ${euro(f.max)}${month}`);
  else if (f.min != null) out.push(`από ${euro(f.min)}${month}`);
  else if (f.max != null) out.push(`έως ${euro(f.max)}${month}`);
  RWSearch.labels(f).filter(([k]) => k !== 'price' && k !== 'types').forEach(([, t]) => out.push(t));
  return out;
}

// A wider search when this one finds few homes: a higher price, or one bedroom fewer.
function widen(s) {
  if (s.all.length >= FEW) return null;
  const f = s.f;
  const tries = [];
  if (f.max != null) {
    const step = f.mode === 'rent' ? 50 : 5000;
    const max = Math.ceil((f.max * 1.1) / step) * step;
    tries.push({ f: { ...f, max }, text: `Με έως ${euro(max)}` });
  }
  if (f.bed > 1) tries.push({ f: { ...f, bed: f.bed - 1 }, text: `Με ${f.bed - 1}+ υπνοδωμάτια` });
  const best = tries.map((t) => ({ ...t, n: listings.filter((l) => RWSearch.matches(l, t.f)).length - s.all.length }))
    .filter((t) => t.n > 0).sort((a, b) => b.n - a.n)[0];
  return best ? { text: `${best.text} θα έβλεπες <b>${best.n === 1 ? '1 ακόμη' : `${num(best.n)} ακόμη`}</b>.`, href: `list.html?${RWSearch.toParams(best.f)}` } : null;
}

function cardHtml(s) {
  const rent = s.f.mode === 'rent';
  const prices = s.all.map((l) => l.price);
  const per = median(s.all.filter((l) => l.sqm > 0).map((l) => l.price / l.sqm));
  const stats = s.all.length
    ? `<b>${num(s.all.length)}</b> ${s.all.length === 1 ? 'ακίνητο ταιριάζει' : 'ακίνητα ταιριάζουν'} σήμερα<span>Από ${euro(Math.min(...prices))} έως ${euro(Math.max(...prices))}${rent ? ' τον μήνα' : ''}</span>${per ? `<span>Τυπικά ${rent ? `${num(Math.round(per * 10) / 10)} €` : euro(Math.round(per))}/τ.μ.</span>` : ''}`
    : '<b>Κανένα ακίνητο</b> δεν ταιριάζει σήμερα';
  const w = widen(s);
  const freq = freqOf(s);
  const href = `list.html?${RWSearch.toParams(s.f)}`;
  const shown = s.fresh.slice(0, 4);
  return `<article class="sr-card${freq === 'off' ? ' is-quiet' : ''}" data-i="${s.i}">
    <header class="sr-card__head">
      <div class="sr-card__title">
        <span class="sr-mode${rent ? ' sr-mode--rent' : ''}">${rent ? 'Ενοικίαση' : 'Αγορά'}</span>
        <h2 class="sr-name"><span>${esc(nameOf(s))}</span>
          <button class="sr-rename" type="button" data-rename="${s.i}" aria-label="Μετονομασία της αναζήτησης"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></h2>
        <div class="sr-meta">Αποθηκεύτηκε ${esc(day(s.created, true))}</div>
      </div>
      <label class="sr-freq"><span>Email για νέα</span>
        <select data-freq="${s.i}">${FREQ.map(([k, t]) => `<option value="${k}"${k === freq ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    </header>
    <ul class="sr-chips">${chips(s).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    <p class="sr-stats">${stats}</p>
    ${s.fresh.length ? `<div class="sr-new">
        <h3><span class="sr-dot"></span>${s.fresh.length === 1 ? '1 νέο' : `${num(s.fresh.length)} νέα`} από ${esc(day(demo.lastVisit))}</h3>
        <div class="sr-rail">${shown.map(mini).join('')}${s.fresh.length > shown.length ? `<a class="sr-more" href="${href}">+${num(s.fresh.length - shown.length)} ακόμη</a>` : ''}</div>
      </div>` : `<p class="sr-none">Τίποτα νέο από ${esc(day(demo.lastVisit))}. ${freq === 'off' ? 'Τα email γι’ αυτή την αναζήτηση είναι κλειστά.' : 'Θα σου στείλουμε email μόλις μπει κάτι.'}</p>`}
    ${w ? `<p class="sr-widen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg><span>Λίγα αποτελέσματα. ${w.text}</span><a href="${w.href}">Δες τα →</a></p>` : ''}
    <footer class="sr-card__foot">
      <a class="btn" href="${href}">Όλα τα αποτελέσματα (${num(s.all.length)})</a>
      <a class="btn btn--ghost" href="${href}">Αλλαγή κριτηρίων</a>
      <button class="sr-delete" type="button" data-delete="${s.i}">Διαγραφή</button>
    </footer>
  </article>`;
}

function mini(l) {
  return `<a class="sr-mini" href="${listingUrl(l.id)}" target="_blank" rel="noopener">
    <span class="sr-mini__img">${photo(l)}<em>Νέο</em></span>
    <b>${l.ask ? 'Κατόπιν αιτήματος' : euro(l.price)}${l.mode === 'rent' ? '<small> / μήνα</small>' : ''}</b>
    <span>${esc(l.type)} ${num(l.sqm)} τ.μ.${l.bed ? ` · ${l.bed} υπνοδ.` : ''}</span>
    <small>${esc(place(l))}</small>
  </a>`;
}

function wire() {
  const list = $('sr-list');
  list.querySelectorAll('[data-freq]').forEach((sel) => sel.addEventListener('change', () => {
    if (sel.value !== 'off' && sel.closest('.sr-card').classList.contains('is-quiet')) window.RWApp?.post({ type: 'alertsOn' });  // the iOS app may ask for notifications
    saved.freq[sel.dataset.freq] = sel.value;
    persist();
    sel.closest('.sr-card').classList.toggle('is-quiet', sel.value === 'off');
  }));
  list.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', () => rename(keyOf(b.dataset.rename))));
  list.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', () => remove(keyOf(b.dataset.delete))));
}

function rename(i) {
  const s = searches.find((x) => x.i === i);
  const h = document.querySelector(`.sr-card[data-i="${i}"] .sr-name`);
  h.innerHTML = `<label class="sr-only" for="name-${i}">Όνομα αναζήτησης</label><input id="name-${i}" class="sr-name__input" maxlength="60" value="${esc(RWI18n.t(nameOf(s)))}">`;
  const input = h.querySelector('input');
  input.focus();
  input.select();
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (keep && v) { saved.names[i] = v; persist(); }
    render();
    document.querySelector(`[data-rename="${i}"]`)?.focus();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
}

let toastTimer;
function remove(i) {
  const s = searches.find((x) => x.i === i);
  saved.removed.push(i);
  persist();
  render();
  $('sr-toast-text').textContent = `Διαγράφηκε: ${nameOf(s)}`;
  $('sr-toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('sr-toast').hidden = true; }, 7000);
  $('sr-undo').onclick = () => {
    saved.removed = saved.removed.filter((x) => x !== i);
    persist();
    $('sr-toast').hidden = true;
    render();
  };
}

// In the iOS app the page's main action is native, above the app's tabs (RWApp.bar, i18n.js; the header's is hidden in app.css).
window.RWApp?.bar({ bottom: [{ id: 'add', label: 'Νέα αναζήτηση', icon: 'plus', kind: 'primary', run: () => document.querySelector('.sr-head .btn')?.click() }] });
