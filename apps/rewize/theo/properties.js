// "Τα ακίνητά μου" (properties.html), a page of the account panel: the owner's view of what they
// gave us to sell or let. Listing 1888 and its details are real (data/listings.json); its weekly
// views, saves, questions, documents, events and price history are a demo (data/demo-user.json), as
// is the property waiting for review. Files picked here never leave the browser; only their names are
// kept, in this browser. ?as= (panel.js) shows the page as another kind of user: a buyer or a new account has nothing listed.

const $ = (id) => document.getElementById(id);
const STORE = 'rw-properties';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)} €`;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const RES = ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'];
const day = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(iso).toLocaleDateString('el-GR', opts);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const listingUrl = (id) => `https://rewize.com/akinito/${id}`;
const thumbs = () => {};
// A value the backend gave us. null/undefined/'' (and an empty list) mean "unknown", never zero: show nothing or «—».
const known = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
const numOr = (n) => (known(n) ? num(n) : '—');

function photo(l) {
  return `<img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">`;
}

// The papers a sale needs, in the order a buyer's lawyer and the notary ask for them.
const DOCS = [
  ['title', 'Συμβόλαιο αγοράς', 'Ο τίτλος ιδιοκτησίας σου. Ο συμβολαιογράφος τον ζητά πρώτο.'],
  ['enfia', 'Πιστοποιητικό ΕΝΦΙΑ', 'Από το myAADE. Χρειάζεται για τη μεταβίβαση.'],
  ['topo', 'Τοπογραφικό διάγραμμα', 'Δείχνει τα όρια και το εμβαδόν του οικοπέδου.'],
  ['engineer', 'Βεβαίωση μηχανικού', 'Ότι δεν υπάρχουν αυθαίρετα. Χρειάζεται για τη μεταβίβαση.'],
  ['permit', 'Οικοδομική άδεια', 'Τι επιτρέπεται να έχει χτιστεί.'],
  ['plans', 'Κατόψεις', 'Οι αγοραστές καταλαβαίνουν τον χώρο πριν τον δουν.'],
  ['pea', 'Πιστοποιητικό ενεργειακής απόδοσης (ΠΕΑ)', 'Η ενεργειακή κλάση γράφεται στην αγγελία και στο συμβόλαιο.'],
];

// What makes a listing complete, with its weight (a proposal: rewize.com's "Δείκτης Υγείας" is not explained).
const QUALITY = [
  ['photos', 20, (q) => q.photos >= 15, (q) => `${num(q.photos)} φωτογραφίες`, 'Ανέβασε τουλάχιστον 15 φωτογραφίες'],
  ['description', 15, (q) => q.description, () => 'Περιγραφή', 'Γράψε μια περιγραφή'],
  ['map', 10, (q) => q.map, () => 'Θέση στον χάρτη', 'Σημείωσε τη θέση στον χάρτη'],
  ['features', 10, (q, l) => (l.ft || []).length >= 5, (q, l) => `${num((l.ft || []).length)} χαρακτηριστικά`, 'Συμπλήρωσε τα χαρακτηριστικά'],
  ['energy', 20, (q, l) => !!l.en, (q, l) => `Ενεργειακή κλάση ${l.en}`, 'Ενεργειακή κλάση: λείπει το ΠΕΑ'],
  ['floorplan', 15, (q) => q.floorplan, () => 'Κάτοψη', 'Πρόσθεσε κάτοψη'],
  ['video', 10, (q) => q.video, () => 'Βίντεο', 'Πρόσθεσε βίντεο ή εικονική περιήγηση'],
];

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
})();
saved.docs ||= {};
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private window */ } RWData.changed(STORE, saved); };
const FAILED = 'Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.';
const pid = (id) => (/^\d+$/.test(id) ? Number(id) : id);  // a listing's number, or a draft's own key ('draft-1')
// A document added (a File) or removed (null), sent with RWData.send('document', …), then kept here.
function setDoc(id, doc, file) {
  RWData.send('document', { property_id: pid(id), doc, file }).then((r) => {
    if (!r.ok) { toast(FAILED); return; }
    (saved.docs[id] ||= {})[doc] = file ? { name: file.name, date: new Date().toISOString().slice(0, 10) } : null;
    persist();
    render();
    if (file) toast(RWData.live ? `Προστέθηκε: ${file.name}.` : `Προστέθηκε: ${file.name}. Στο παράδειγμα το αρχείο δεν ανεβαίνει πουθενά.`);
  }, () => toast(FAILED));
}

let demo, listings, today, props = [];

Promise.all([
  fetch('data/demo-user.json').then((r) => r.json()),
  fetch('data/listings.json').then((r) => r.json()),
]).then(([d, data]) => {
  demo = RWPanel.account(d);
  listings = data.listings;
  today = data.snapshot;
  const byId = new Map(listings.map((l) => [l.id, l]));
  props = demo.properties.map((p) => ({ ...p, l: byId.get(p.id) || null })).filter((p) => p.l || p.draft);
  RWPanel.shell(demo);
  render();
});

// The demo's documents, then this browser's changes (a removed one is kept as null).
const docsOf = (p) => Object.fromEntries(Object.entries({ ...(p.docs || {}), ...(saved.docs[p.id] || {}) }).filter(([, f]) => f));

function render() {
  $('pn-n-props').textContent = props.length || '';
  $('pr-count').textContent = props.length ? num(props.length) : '';
  const active = props.filter((p) => p.status === 'active').length;
  const review = props.filter((p) => p.status === 'review').length;
  $('pr-sum').textContent = [active && `${num(active)} ${active === 1 ? 'ενεργή αγγελία' : 'ενεργές αγγελίες'}`, review && `${num(review)} σε έλεγχο`].filter(Boolean).join(' · ');
  $('op-empty').hidden = props.length > 0;
  $('op-list').innerHTML = props.map((p) => (p.status === 'review' ? reviewHtml(p) : activeHtml(p))).join('');
  thumbs($('op-list'));
  wire();
}

// ---------- An active listing ----------

function comparables(l) {
  const homes = (test) => listings.filter((x) => x.id !== l.id && x.mode === l.mode && RES.includes(x.type) && !x.ask && x.sqm > 0 && test(x));
  let set = homes((x) => x.muni === l.muni && x.pref === l.pref);
  let where = `στον Δήμο ${l.muni}`;
  if (set.length < 3) { set = homes((x) => x.pref === l.pref); where = `στον ίδιο νομό (${l.pref})`; }
  const per = set.map((x) => x.price / x.sqm);
  return { n: set.length, where, per, med: median(per) };
}

function activeHtml(p) {
  const l = p.l;
  const per = l.price / l.sqm;
  const first = p.priceHistory?.[0]?.price;
  const days = known(p.assignmentEnds) ? daysBetween(today, p.assignmentEnds) : null;
  const views = p.views || {};
  const w = views.weeks || [];
  const last4 = w.slice(-4).reduce((a, b) => a + b, 0), prev4 = w.slice(-8, -4).reduce((a, b) => a + b, 0);
  const trend = prev4 ? Math.round((last4 / prev4 - 1) * 100) : 0;
  const maxW = Math.max(...w);
  const bars = w.map((v, i) => `<rect x="${i * 10 + 1}" y="${40 - (v / maxW) * 38}" width="7" height="${(v / maxW) * 38}" rx="2"${i >= w.length - 4 ? ' class="is-recent"' : ''}/>`).join('');
  const q = p.quality || {};
  const items = QUALITY.map(([k, wgt, ok, yes, no]) => ({ k, wgt, ok: !!ok(q, l), text: ok(q, l) ? yes(q, l) : no }));
  const score = items.filter((i) => i.ok).reduce((s, i) => s + i.wgt, 0);
  const docs = docsOf(p);
  const have = DOCS.filter(([k]) => docs[k]).length;
  const c = comparables(l);
  return `<article class="op-card" data-id="${p.id}">
    <div class="op-top">
      <a class="op-photo" href="${listingUrl(l.id)}" target="_blank" rel="noopener">${photo(l)}<span class="op-status"><i></i>Ενεργή αγγελία</span></a>
      <div class="op-id">
        <div class="op-kind">${l.mode === 'rent' ? 'Ενοικίαση' : 'Πώληση'} · #${l.id}</div>
        <h2>${esc(l.type)} ${num(l.sqm)} τ.μ. <span class="soft">${esc(l.area || l.muni)}</span></h2>
        <div class="op-price"><b>${euro(l.price)}</b>${first && first !== l.price ? `<s>${euro(first)}</s>` : ''}<span>${euro(Math.round(per))}/τ.μ.</span></div>
        <div class="op-meta">${[known(p.listed) && `Στον αέρα από ${esc(day(p.listed))}`, known(l.bed) && `${num(l.bed)} υπνοδωμάτια`, known(l.bath) && `${num(l.bath)} μπάνια`].filter(Boolean).join(' · ')}</div>
        <div class="op-actions">
          <a class="btn btn--ghost" href="${listingUrl(l.id)}" target="_blank" rel="noopener">Η αγγελία ↗</a>
          <button class="btn btn--ghost" type="button" data-price="${p.id}">Πρότεινε νέα τιμή</button>
          <a class="btn btn--ghost" href="me.html#chat">Μήνυμα στην ${esc(demo.agent.first)}</a>
        </div>
        <form class="op-propose" data-propose="${p.id}" hidden>
          <label for="np-${p.id}">Νέα τιμή</label>
          <div class="op-propose__row"><span class="op-euro"><input id="np-${p.id}" type="text" inputmode="numeric" value="${num(l.price)}"><i>€</i></span>
            <button class="btn" type="submit">Στείλε στη σύμβουλο</button><button class="op-x" type="button" data-close="${p.id}">Άκυρο</button></div>
          <p class="op-propose__hint" id="np-hint-${p.id}"></p>
        </form>
      </div>
      ${days == null ? '' : `<div class="op-assign">
        <div class="op-label">Ανάθεση</div>
        <b>${days > 0 ? `Σε ${num(days)} ημέρες` : 'Έληξε'}</b>
        <span>Λήγει ${esc(day(p.assignmentEnds))}</span>
      </div>`}
    </div>

    <div class="op-kpis">
      <div class="op-kpi op-kpi--views">
        <div class="op-label">Προβολές αγγελίας</div>
        <b>${numOr(views.total)}</b>
        ${w.length ? `<span class="${trend >= 0 ? 'is-up' : 'is-down'}">${trend >= 0 ? '+' : '−'}${Math.abs(trend)}% τον τελευταίο μήνα</span>
        <svg viewBox="0 0 120 40" aria-label="Προβολές ανά εβδομάδα, τελευταίες 12 εβδομάδες" role="img">${bars}</svg>`
          : known(views.last30) ? `<span>${num(views.last30)} τον τελευταίο μήνα</span>` : ''}
      </div>
      <div class="op-kpi"><div class="op-label">Στα αγαπημένα</div><b>${numOr(p.saves)}</b><span>χρήστες το αποθήκευσαν</span></div>
      <div class="op-kpi"><div class="op-label">Ερωτήσεις</div><b>${numOr(p.inquiries)}</b><span>από ενδιαφερόμενους</span></div>
      <div class="op-kpi"><div class="op-label">Υποδείξεις</div><b>${numOr(p.viewings)}</b><span>επισκέψεις στο ακίνητο</span></div>
    </div>

    <div class="op-grid">
      <section class="op-box" aria-labelledby="q-${p.id}">
        <div class="op-box__head">
          <h3 id="q-${p.id}">Πληρότητα αγγελίας</h3>
          <span class="op-ring" style="--v:${score}" role="img" aria-label="${score}%"><b>${score}%</b></span>
        </div>
        <p class="op-box__lead">Όσο πιο πλήρης η αγγελία, τόσο περισσότεροι την ανοίγουν και τη σώζουν.</p>
        <ul class="op-checks">${items.map((i) => `<li class="${i.ok ? 'is-ok' : ''}"><span class="op-tick" aria-hidden="true"></span>${esc(i.text)}<small>${i.wgt}%</small></li>`).join('')}</ul>
      </section>

      <section class="op-box" aria-labelledby="d-${p.id}">
        <div class="op-box__head">
          <h3 id="d-${p.id}">Έγγραφα για την πώληση</h3>
          <span class="op-docs-n"><b>${have}</b> / ${DOCS.length}</span>
        </div>
        <div class="op-bar" aria-hidden="true"><i style="width:${(have / DOCS.length) * 100}%"></i></div>
        <p class="op-box__lead">Με τα έγγραφα έτοιμα, η πώληση κλείνει χωρίς καθυστερήσεις μόλις βρεθεί αγοραστής.</p>
        <ul class="op-docs">${DOCS.map(([k, name, why]) => {
          const f = docs[k];
          return `<li class="${f ? 'is-ok' : ''}" data-doc="${k}">
            <span class="op-tick" aria-hidden="true"></span>
            <span class="op-docs__text"><b>${esc(name)}</b><small>${f ? `${esc(f.name)} · ${esc(day(f.date, { day: 'numeric', month: 'short' }))}` : esc(why)}</small></span>
            ${f ? `<button class="op-docs__rm" type="button" data-rm="${k}" aria-label="Αφαίρεση: ${esc(name)}">Αφαίρεση</button>`
              : `<label class="op-docs__up">Ανέβασμα<input type="file" class="sr-only" data-up="${k}" accept=".pdf,image/*"></label>`}
          </li>`;
        }).join('')}</ul>
      </section>

      <section class="op-box" aria-labelledby="m-${p.id}">
        <h3 id="m-${p.id}">Η τιμή σου στην αγορά</h3>
        ${marketHtml(l, per, c)}
      </section>

      ${known(p.events) ? `<section class="op-box" aria-labelledby="t-${p.id}">
        <h3 id="t-${p.id}">Τι έγινε πρόσφατα</h3>
        <ol class="op-events">${p.events.map((e) => `<li class="op-ev op-ev--${e.kind}"><time datetime="${e.date}">${esc(day(e.date))}</time><span>${esc(e.text)}</span></li>`).join('')}</ol>
      </section>` : ''}
    </div>
  </article>`;
}

function marketHtml(l, per, c) {
  if (c.n < 3) return `<p class="op-box__lead">Δεν υπάρχουν ακόμη αρκετές συγκρίσιμες κατοικίες ${esc(c.where)} για σύγκριση.</p>`;
  const lo = Math.min(...c.per, per), hi = Math.max(...c.per, per);
  const pos = (v) => `${(((v - lo) / (hi - lo || 1)) * 100).toFixed(1)}%`;
  const vs = per / c.med - 1;
  return `<p class="op-box__lead">${num(c.n)} συγκρίσιμες κατοικίες προς ${l.mode === 'rent' ? 'ενοικίαση' : 'πώληση'} ${esc(c.where)}, από ${euro(Math.round(Math.min(...c.per)))} έως ${euro(Math.round(Math.max(...c.per)))}/τ.μ.</p>
    <div class="op-scale" aria-hidden="true">${c.per.map((v) => `<i style="left:${pos(v)}"></i>`).join('')}<b style="left:${pos(per)}"><span>Εσύ</span></b></div>
    <p class="op-vs"><b>${euro(Math.round(per))}/τ.μ.</b>, ${Math.abs(vs) < 0.03 ? 'στην τυπική τιμή της περιοχής' : `${Math.round(Math.abs(vs) * 100)}% ${vs > 0 ? 'πάνω' : 'κάτω'} από την τυπική τιμή (${euro(Math.round(c.med))}/τ.μ.)`}.${c.n < 6 ? ' Λίγες συγκρίσιμες: η σύμβουλός σου ξέρει καλύτερα την περιοχή.' : ''}</p>`;
}

// ---------- A property waiting for review ----------

function reviewHtml(p) {
  const d = p.draft;
  const rent = d.mode === 'rent';
  const similar = listings.filter((x) => x.mode === d.mode && RES.includes(x.type) && x.muni === d.muni && x.pref === d.pref && !x.ask && x.sqm > 0);
  const per = median(similar.map((x) => x.price / x.sqm));
  const typical = similar.length >= 3 && known(d.sqm) ? Math.round((per * d.sqm) / (rent ? 10 : 1000)) * (rent ? 10 : 1000) : null;
  const steps = [
    ['Η καταχώρησή σου', known(p.submitted) ? `Στάλθηκε ${day(p.submitted, { day: 'numeric', month: 'short' })}` : '', 'done'],
    ['Σε καλεί η σύμβουλος', 'Μέσα σε μία εργάσιμη, για να γνωριστείτε και να κλείσετε ραντεβού', 'now'],
    ['Επίσκεψη και φωτογράφιση', 'Εκτίμηση τιμής και φωτογραφίες από επαγγελματία', ''],
    ['Δημοσίευση', 'Στο rewize.com και στα συνεργαζόμενα portals', ''],
  ];
  return `<article class="op-card op-card--review" data-id="${p.id}">
    <div class="op-review">
      <div class="op-review__id">
        <span class="op-status op-status--review"><i></i>Σε έλεγχο</span>
        <div class="op-kind">${rent ? 'Ενοικίαση' : 'Πώληση'}</div>
        <h2>${esc(d.type)}${known(d.sqm) ? ` ${num(d.sqm)} τ.μ.` : ''} <span class="soft">${esc(d.area)}</span></h2>
        ${known(d.price) ? `<div class="op-price"><b>${euro(d.price)}</b>${rent ? '<span>τον μήνα</span>' : ''}</div>` : ''}
        ${typical ? `<p class="op-review__hint">Για ${num(d.sqm)} τ.μ. ${rent ? 'σε ενοικίαση ' : ''}στον Δήμο ${esc(d.muni)}, το τυπικό ${rent ? 'μίσθωμα' : 'ζητούμενο'} είναι γύρω στα <b>${euro(typical)}</b>${rent ? ' τον μήνα' : ''} (${num(similar.length)} αγγελίες).</p>` : ''}
        <div class="op-actions"><a class="btn btn--ghost" href="me.html#chat">Μήνυμα στην ${esc(demo.agent.first)}</a></div>
      </div>
      <ol class="op-steps" aria-label="Τι ακολουθεί">${steps.map(([t, s, st]) => `<li class="${st ? `is-${st}` : ''}"${st === 'now' ? ' aria-current="step"' : ''}><span class="op-steps__dot" aria-hidden="true"></span><b>${esc(t)}</b><small>${esc(s)}</small></li>`).join('')}</ol>
    </div>
  </article>`;
}

// ---------- Actions ----------

function wire() {
  const list = $('op-list');
  list.querySelectorAll('[data-up]').forEach((input) => input.addEventListener('change', () => {
    const file = input.files[0];
    if (!file) return;
    setDoc(input.closest('.op-card').dataset.id, input.dataset.up, file);
  }));
  // Drop a file on a document's row.
  list.querySelectorAll('.op-docs li:not(.is-ok)').forEach((li) => {
    li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('is-drop'); });
    li.addEventListener('dragleave', () => li.classList.remove('is-drop'));
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (!file) return;
      setDoc(li.closest('.op-card').dataset.id, li.dataset.doc, file);
    });
  });
  list.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    setDoc(b.closest('.op-card').dataset.id, b.dataset.rm, null);
  }));
  list.querySelectorAll('[data-price]').forEach((b) => b.addEventListener('click', () => {
    const form = list.querySelector(`[data-propose="${b.dataset.price}"]`);
    form.hidden = false;
    const input = form.querySelector('input');
    input.focus();
    input.select();
    hint(form);
  }));
  list.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('form').hidden = true; }));
  list.querySelectorAll('[data-propose]').forEach((form) => {
    const input = form.querySelector('input');
    input.addEventListener('input', () => {
      const v = Number(input.value.replace(/\D/g, ''));
      input.value = v ? num(v) : '';
      hint(form);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = Number(input.value.replace(/\D/g, ''));
      if (!v) { input.focus(); return; }
      RWData.send('price_proposal', { property_id: pid(form.dataset.propose), price: v }).then((r) => {
        if (!r.ok) { toast(FAILED); return; }
        form.hidden = true;
        toast(RWData.live ? `Η πρότασή σου για ${euro(v)} πάει στην ${demo.agent.first}, που θα σε πάρει τηλέφωνο.`
          : `Η πρότασή σου για ${euro(v)} πάει στην ${demo.agent.first}, που θα σε πάρει τηλέφωνο. Στο παράδειγμα δεν στάλθηκε.`);
      }, () => toast(FAILED));
    });
  });
}

function hint(form) {
  const p = props.find((x) => String(x.id) === form.dataset.propose);
  const v = Number(form.querySelector('input').value.replace(/\D/g, ''));
  const out = form.querySelector('.op-propose__hint');
  if (!v) { out.textContent = ''; return; }
  const c = comparables(p.l);
  const per = v / p.l.sqm;
  const diff = v - p.l.price;
  out.textContent = `${euro(Math.round(per))}/τ.μ.${diff ? `, ${diff < 0 ? 'μείωση' : 'αύξηση'} ${euro(Math.abs(diff))} (${Math.round(Math.abs(diff / p.l.price) * 100)}%)` : ''}${c.n >= 3 ? `. Τυπική τιμή ${c.where}: ${euro(Math.round(c.med))}/τ.μ.` : ''}`;
}

let toastTimer;
function toast(text) {
  $('op-toast-text').textContent = text;
  $('op-toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('op-toast').hidden = true; }, 6000);
}

// In the iOS app the page's main action is native, above the app's tabs (RWApp.bar, i18n.js; the header's is hidden in app.css).
window.RWApp?.bar({ bottom: [{ id: 'add', label: 'Καταχώρηση ακινήτου', icon: 'plus', kind: 'primary', run: () => document.querySelector('.sr-head .btn')?.click() }] });
