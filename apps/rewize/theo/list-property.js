// "Καταχώρηση ακινήτου" (list-property.html): an owner hands us a property in four short steps.
// Required: sale or rent, type, size, area, name and mobile. Everything else helps but never blocks.
// The price step shows what similar homes ask nearby (from the catalogue). Progress is kept in this
// browser so a closed tab can carry on. Sent through RWData.send('list_property', …): the demo sends nothing, and says so.

(function listProperty() {
  const $ = (id) => document.getElementById(id);
  const form = $('lp-form');
  const F = form.elements;
  const { CATEGORY, norm } = RWSearch;
  const num = (n) => Number(n).toLocaleString('el-GR');
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const STEPS = ['Το ακίνητο', 'Τοποθεσία και τιμή', 'Φωτογραφίες', 'Επικοινωνία'];
  const KEY = 'rw-list-property';
  const MAX_PHOTOS = 20;
  const TYPES = {
    res: ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Στούντιο', 'Λοφτ', 'Άλλο'],
    pro: ['Κατάστημα', 'Γραφείο', 'Κτίριο', 'Βιομηχανικό κτίριο', 'Ξενοδοχείο', 'Αποθήκη', 'Πάρκινγκ'],
    land: ['Οικόπεδο', 'Αγροτεμάχιο'],
  };
  // rewize.com's prefectures (its list-property form), so any place in Greece can be named.
  const PREFECTURES = ['Άρτα', 'Έβρος', 'Αθήνα', 'Αιτωλοακαρνανία', 'Ανατολικής Αττικής', 'Αργολίδα', 'Αρκαδία', 'Αχαία', 'Βοιωτία', 'Γρεβενά', 'Δράμα', 'Δυτική Αττική', 'Δωδεκάνησα', 'Ευρυτανία', 'Εύβοια', 'Ζάκυνθος', 'Ηλείας', 'Ημαθίας', 'Ηρακλείου', 'Θεσπρωτίας', 'Θεσσαλονίκη', 'Ιωάννινα', 'Κέρκυρα', 'Καβάλα', 'Καρδίτσα', 'Καστοριά', 'Κεφαλλονιάς', 'Κιλκίς', 'Κοζάνη', 'Κορινθία', 'Κυκλάδες', 'Λάρισα', 'Λέσβου', 'Λακωνία', 'Λασιθίου', 'Λευκάδα', 'Μαγνησία', 'Μεσσηνία', 'Ξάνθη', 'Πέλλα', 'Πειραιώς', 'Πιερία', 'Πρέβεζα', 'Ρέθυμνο', 'Ροδόπη', 'Σάμος', 'Σέρρες', 'Τρίκαλα', 'Φθιώτιδα', 'Φλώρινα', 'Φωκίδα', 'Χίος', 'Χαλκιδική', 'Χανιά'];
  const WHEN = { any: 'άμεσα, μέσα στις ώρες λειτουργίας (Δευτέρα–Παρασκευή 09:30–19:00, Σάββατο 10:00–14:00).', morning: 'το πρωί, όπως ζητήσατε.', noon: 'το μεσημέρι, όπως ζητήσατε.', evening: 'το απόγευμα, όπως ζητήσατε.' };

  let step = 1;
  let reached = 1;
  let listings = [];
  let places = [];
  let place = null;     // the chosen suggestion: {label, pref, muni, area}
  let photos = [];      // {file, url}
  let market = null;    // the last reference shown: {per, n, scope}

  // ---------- Reading the form ----------

  const val = (name) => (F[name] instanceof RadioNodeList ? F[name].value : F[name]?.value) || '';
  const cat = () => val('cat') || 'res';
  const sqm = () => Number(digits(val('sqm'))) || 0;
  const price = () => Number(digits(val('price'))) || 0;
  const typeName = () => val('type');

  // ---------- Step 1: the type chips follow the category ----------

  function renderTypes() {
    const keep = typeName();
    $('lp-types').innerHTML = TYPES[cat()].map((t) => `<label><input type="radio" name="type" value="${esc(t)}"${t === keep ? ' checked' : ''}> ${esc(t)}</label>`).join('');
    const c = cat();
    $('lp-bed-q').hidden = c !== 'res';
    $('lp-floor-q').hidden = c === 'land';
    $('lp-lift-q').hidden = c === 'land';
    $('lp-sqm-label').textContent = c === 'land' ? 'Εμβαδόν οικοπέδου' : 'Εμβαδόν';
  }

  // ---------- Step 2: one search for the place ----------

  function buildPlaces() {
    const map = new Map();
    const add = (key, p) => { if (!map.has(key)) map.set(key, { ...p, n: 0, k: RWSearch.searchKey(p.label) }); map.get(key).n += 1; };
    for (const l of listings) {
      add(`p|${l.pref}`, { label: l.pref, sub: 'Νομός', pref: l.pref });
      if (l.muni) add(`m|${l.muni}|${l.pref}`, { label: l.muni === 'Θεσσαλονίκης' ? 'Θεσσαλονίκη (Δήμος)' : `Δήμος ${l.muni}`, sub: l.pref, pref: l.pref, muni: l.muni });
      if (l.area && l.area !== l.muni) add(`a|${l.area}|${l.muni}`, { label: l.area, sub: `Δήμος ${l.muni}, ${l.pref}`, pref: l.pref, muni: l.muni, area: l.area });
    }
    PREFECTURES.forEach((p) => { if (!map.has(`p|${p}`)) map.set(`p|${p}`, { label: p, sub: 'Νομός', pref: p, n: 0, k: RWSearch.searchKey(p) }); });
    places = [...map.values()];
  }

  let active = -1;
  function suggest() {
    const q = norm(val('place').trim());
    const list = $('lp-place-list');
    place = null;
    renderMarket();  // the reference belongs to a chosen place: typing again hides it
    if (q.length < 2) { list.hidden = true; F.place.setAttribute('aria-expanded', 'false'); return update(); }
    const hits = places.map((p) => [p, RWSearch.placeHit(p.k, val('place')) || (norm(p.sub).includes(q) ? 1 : 0)]).filter(([, h]) => h)
      .sort(([a, ha], [b, hb]) => (hb - ha) || (b.n - a.n)).slice(0, 8).map(([p]) => p);
    active = -1;
    list.innerHTML = hits.map((p, i) => `<li role="option" id="lp-opt-${i}" data-i="${i}"><strong>${esc(p.label)}</strong><span>${esc(p.sub)}</span></li>`).join('')
      + `<li class="lp-suggest__free" role="option" id="lp-opt-free" data-free="1">Χρήση του «<span translate="no">${esc(val('place').trim())}</span>» όπως το γράψατε</li>`;
    list._hits = hits;
    list.hidden = false;
    F.place.setAttribute('aria-expanded', 'true');
    update();
  }
  function choose(li) {
    const list = $('lp-place-list');
    if (li.dataset.free) place = { label: val('place').trim(), free: true };
    else {
      place = list._hits[Number(li.dataset.i)];
      F.place.value = RWSearch.shown(place.area ? `${place.label}, ${place.sub.replace(/, [^,]+$/, '')}` : place.sub === 'Νομός' ? `Νομός ${place.label}` : `${place.label}, ${place.sub}`);
    }
    list.hidden = true;
    F.place.setAttribute('aria-expanded', 'false');
    F.place.removeAttribute('aria-activedescendant');
    clearError('place');
    renderMarket();
    update();
    save();
  }

  // What similar properties ask around there: the place, else its municipality, else its prefecture.
  function marketReference() {
    if (!place || place.free || !listings.length || !val('mode')) return null;
    const types = CATEGORY[cat()];
    const scopes = [
      place.area && [(l) => l.area === place.area && l.muni === place.muni, `στην περιοχή ${place.area}`],
      place.muni && [(l) => l.muni === place.muni && l.pref === place.pref, place.muni === 'Θεσσαλονίκης' ? 'στον Δήμο Θεσσαλονίκης' : `στον Δήμο ${place.muni}`],
      [(l) => l.pref === place.pref, `στον νομό ${place.pref}`],
    ].filter(Boolean);
    for (const [test, scope] of scopes) {
      const per = listings.filter((l) => l.mode === val('mode') && types.includes(l.type) && test(l) && !l.ask && l.sqm > 0).map((l) => l.price / l.sqm).sort((a, b) => a - b);
      if (per.length >= 3) {
        const m = per.length >> 1;
        return { per: per.length % 2 ? per[m] : (per[m - 1] + per[m]) / 2, n: per.length, scope };
      }
    }
    return null;
  }

  function renderMarket() {
    market = marketReference();
    const box = $('lp-market');
    if (!market) { box.hidden = true; return; }
    const rent = val('mode') === 'rent';
    const what = { res: 'κατοικίες', pro: 'επαγγελματικά ακίνητα', land: 'οικόπεδα' }[cat()];
    const round = (x) => (rent ? Math.round(x / 10) * 10 : Math.round(x / 1000) * 1000);
    const est = sqm() ? round(market.per * sqm()) : 0;
    box.hidden = false;
    box.innerHTML = `<div class="lp-market__head"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/></svg><strong>Τι ζητούν ${rent ? 'για ενοίκιο ' : ''}${esc(what)} ${esc(market.scope)}</strong></div>
      <p class="lp-market__fig">${num(Math.round(market.per * (rent ? 10 : 1)) / (rent ? 10 : 1))} €/τ.μ.${rent ? ' τον μήνα' : ''} <small>διάμεση τιμή από ${num(market.n)} αγγελίες της ReWize</small></p>
      ${est ? `<p class="lp-market__est">Για ${num(sqm())} τ.μ.: περίπου <strong>${num(est)} €</strong>${rent ? ' τον μήνα' : ''} <button type="button" id="lp-use-est">Χρήση αυτής της τιμής</button></p>` : ''}
      <p class="lp-market__note">Ενδεικτικά, από ζητούμενες τιμές. Η εκτίμησή μας θα λάβει υπόψη όροφο, κατάσταση και θέα.</p>`;
    const use = $('lp-use-est');
    if (use) use.addEventListener('click', () => { F.price.value = num(est); F.noprice.checked = false; clearError('price'); update(); });
  }

  // ---------- Step 3: photos ----------

  function addFiles(files) {
    const imgs = [...files].filter((f) => f.type.startsWith('image/'));
    const room = MAX_PHOTOS - photos.length;
    imgs.slice(0, room).forEach((file) => photos.push({ file, url: URL.createObjectURL(file) }));
    renderPhotos(imgs.length > room ? `Κρατήσαμε ${num(room)} από ${num(imgs.length)}: έως ${MAX_PHOTOS} φωτογραφίες ανά ακίνητο.` : '');
  }
  function renderPhotos(note = '') {
    $('lp-photos').innerHTML = photos.map((p, i) => `<li>
      <img width="800" height="600" src="${p.url}" alt="Φωτογραφία ${i + 1}">
      ${i === 0 ? '<span class="lp-cover">Εξώφυλλο</span>' : `<button type="button" class="lp-photo__cover" data-cover="${i}">Κάνε εξώφυλλο</button>`}
      <button type="button" class="lp-photo__x" data-remove="${i}" aria-label="Αφαίρεση φωτογραφίας ${i + 1}">×</button></li>`).join('');
    $('lp-count').textContent = note || (photos.length ? `${num(photos.length)} από ${MAX_PHOTOS} φωτογραφίες` : '');
    update();
  }
  $('lp-photos').addEventListener('click', (e) => {
    const r = e.target.closest('[data-remove]');
    const c = e.target.closest('[data-cover]');
    if (r) { URL.revokeObjectURL(photos[r.dataset.remove].url); photos.splice(Number(r.dataset.remove), 1); renderPhotos(); }
    if (c) { photos.unshift(...photos.splice(Number(c.dataset.cover), 1)); renderPhotos(); }
  });
  $('lp-files').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const drop = $('lp-drop');
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('is-over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });

  // ---------- Checks ----------

  const CHECKS = {
    1: [
      ['mode', () => !val('mode') && 'Διαλέξτε αν θέλετε να το πουλήσετε ή να το νοικιάσετε.'],
      ['type', () => !typeName() && 'Διαλέξτε τον τύπο του ακινήτου.'],
      ['sqm', () => (!sqm() ? 'Γράψτε το εμβαδόν σε τετραγωνικά μέτρα.' : sqm() < 10 && 'Το εμβαδόν φαίνεται πολύ μικρό· γράψτε το σε τ.μ.')],
    ],
    2: [
      ['place', () => val('place').trim().length < 2 && 'Γράψτε σε ποια περιοχή βρίσκεται.'],
      // A sale price left in the box after switching to rent (or the reverse) is caught, not silently sent.
      ['price', () => (!price() || F.noprice.checked ? ''
        : val('mode') === 'rent' && price() > 30000 ? 'Για ενοίκιο γράψτε το ποσό του μήνα, π.χ. 750.'
          : val('mode') !== 'rent' && price() < 5000 ? 'Για πώληση γράψτε τη συνολική τιμή, π.χ. 250.000.' : '')],
    ],
    3: [],
    4: [
      ['name', () => val('name').trim().length < 2 && 'Γράψτε το όνομά σας.'],
      ['phone', () => digits(val('phone')).length < 10 && 'Γράψτε ένα κινητό, π.χ. +30 69…'],
      ['email', () => val('email').trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email').trim()) && 'Το email δεν φαίνεται σωστό.'],
    ],
  };
  const holder = (name) => form.querySelector(`[data-field="${name}"]`);
  function setError(name, msg) {
    const h = holder(name);
    if (!h) return;
    h.classList.toggle('is-bad', Boolean(msg));
    let em = h.querySelector(':scope > .lp-err');
    if (msg && !em) { em = document.createElement('em'); em.className = 'lp-err'; em.id = `err-${name}`; h.append(em); }
    if (em) em.textContent = msg || '';
    h.querySelectorAll('input').forEach((i) => { if (msg) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', `err-${name}`); } else { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); } });
  }
  const clearError = (name) => { if (holder(name)?.classList.contains('is-bad')) setError(name, ''); };
  function check(n) {
    let first = null;
    for (const [name, test] of CHECKS[n]) {
      const msg = test();
      setError(name, msg);
      if (msg && !first) first = name;
    }
    if (first) holder(first).querySelector('input')?.focus();
    return !first;
  }

  // ---------- Steps ----------

  function go(n, focus = true) {
    step = n;
    reached = Math.max(reached, n);
    form.querySelectorAll('.lp-step').forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
    document.querySelectorAll('#lp-steps li').forEach((li, i) => {
      li.classList.toggle('is-cur', i + 1 === n);
      li.classList.toggle('is-done', i + 1 < reached || (i + 1 < n));
      const b = li.querySelector('button');
      b.disabled = i + 1 > reached;
      if (i + 1 === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('lp-bar').style.transform = `scaleX(${n / 4})`;
    $('lp-where').textContent = `Βήμα ${n} από 4: ${STEPS[n - 1]}`;
    $('lp-back').hidden = n === 1;
    if (n === 2) renderMarket();
    update();
    if (focus) {
      const h = form.querySelector(`.lp-step[data-step="${n}"] h2`);
      const top = $('lp-card').getBoundingClientRect().top;
      if (top < 0) $('lp-card').scrollIntoView({ block: 'start' });
      h.focus({ preventScroll: true });
    }
    save();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!check(step)) return;
    if (step < 4) go(step + 1);
    else send();
  });
  $('lp-back').addEventListener('click', () => go(step - 1));
  $('lp-steps').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (!b || b.disabled) return;
    const n = Number(b.dataset.go);
    if (n > step && !check(step)) return;
    go(n);
  });

  // ---------- Summary beside the form ----------

  function update() {
    const rent = val('mode') === 'rent';
    $('lp-price-label').textContent = rent ? 'Ενοίκιο που σκέφτεστε, τον μήνα' : 'Τιμή που σκέφτεστε';
    F.price.disabled = F.noprice.checked;
    $('lp-panel-q').hidden = !val('email').trim();
    const nb = $('lp-next');
    nb.textContent = step === 4 ? 'Αποστολή' : step === 3 && !photos.length ? 'Συνέχεια χωρίς φωτογραφίες' : 'Συνέχεια';
    const bed = val('bed');
    const what = [typeName() || { res: 'Κατοικία', pro: 'Επαγγελματικό', land: 'Γη' }[cat()], sqm() ? `${num(sqm())} τ.μ.` : '', cat() === 'res' && bed !== '' ? (bed === '0' ? 'στούντιο' : `${bed === '5' ? '5+' : bed} υπν.`) : ''].filter(Boolean).join(' · ');
    const rows = [
      ['Για', val('mode') ? (rent ? 'Ενοικίαση' : 'Πώληση') : ''],
      ['Ακίνητο', typeName() || sqm() ? what : ''],
      ['Περιοχή', val('place').trim(), true],
      ['Τιμή', F.noprice.checked ? 'Θέλω εκτίμηση' : price() ? `${num(price())} €${rent ? ' / μήνα' : ''}` : ''],
      ['Φωτογραφίες', photos.length ? num(photos.length) : ''],
      ['Επικοινωνία', [val('name').trim(), digits(val('phone')).length >= 10 ? val('phone').trim() : ''].filter(Boolean).join(' · '), true],
    ];
    // typed: what the user wrote, shown as written (i18n.js leaves it)
    $('lp-summary').innerHTML = rows.map(([k, v, typed]) => `<div${v ? ' class="is-set"' : ''}><dt>${k}</dt><dd${typed && v ? ' translate="no"' : ''}>${v ? esc(v) : '—'}</dd></div>`).join('');
  }

  // ---------- Keeping progress in this browser ----------

  const FIELDS = ['mode', 'cat', 'type', 'sqm', 'bed', 'floor', 'lift', 'energy', 'place', 'address', 'price', 'link', 'name', 'phone', 'email', 'when'];
  function save() {
    const data = { step, reached, place, v: Object.fromEntries(FIELDS.map((f) => [f, val(f)])), noprice: F.noprice.checked, ai: F.ai.checked };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* private mode: nothing kept */ }
  }
  function set(name, v) {
    const el = F[name];
    if (!el) return;
    if (el instanceof RadioNodeList) [...el].forEach((r) => { r.checked = r.value === v; });
    else el.value = v;
  }
  function restore() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { data = null; }
    if (!data || !data.v || !(data.v.type || data.v.sqm || data.v.place)) return false;
    set('mode', data.v.mode); set('cat', data.v.cat || 'res');
    renderTypes();
    FIELDS.forEach((f) => { if (!['mode', 'cat'].includes(f) && data.v[f] != null && data.v[f] !== '') set(f, data.v[f]); });
    F.noprice.checked = Boolean(data.noprice);
    F.ai.checked = Boolean(data.ai);
    place = data.place;
    reached = Math.min(4, data.reached || 1);
    $('lp-resume').hidden = false;
    go(Math.min(4, data.step || 1), false);
    return true;
  }
  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ }
    form.reset();
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    photos = [];
    place = null;
    reached = 1;
    renderTypes();
    renderPhotos();
    form.querySelectorAll('.is-bad').forEach((h) => h.classList.remove('is-bad'));
    form.querySelectorAll('.lp-err').forEach((e) => e.remove());
    $('lp-resume').hidden = true;
    $('lp-done').hidden = true;
    form.hidden = false;
    $('lp-steps').hidden = false;
    document.querySelector('.lp-bar').hidden = false;
    go(1);
  }
  $('lp-restart').addEventListener('click', reset);
  $('lp-another').addEventListener('click', reset);

  // ---------- Sending (RWData.send; the demo sends nothing) ----------

  function send() {
    const next = $('lp-next');
    const failed = () => {
      next.disabled = false;
      if (!$('lp-fail')) $('lp-nav').insertAdjacentHTML('beforebegin', '<em class="lp-err" id="lp-fail" role="alert">Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.</em>');
    };
    next.disabled = true;
    const payload = {
      ...Object.fromEntries(FIELDS.map((f) => [f, val(f)])),
      noprice: F.noprice.checked, ai: F.ai.checked,
      placeChoice: place,  // the suggestion chosen for the typed place: {label, pref, muni, area}, or null
      photos: photos.map((p) => p.file),  // File objects, the cover first
    };
    RWData.send('list_property', payload).then((r) => {
      next.disabled = false;
      if (!r.ok) { failed(); return; }
      $('lp-fail')?.remove();
      sent();
    }, failed);
  }

  function sent() {
    const rent = val('mode') === 'rent';
    $('lp-done-name').textContent = val('name').trim().split(/\s+/)[0];
    // No article before the type: η μεζονέτα, το διαμέρισμα, το κατάστημα… would each need their own.
    $('lp-done-lead').textContent = `Λάβαμε τα στοιχεία: ${typeName() === 'Άλλο' ? 'Ακίνητο' : typeName()} ${num(sqm())} τ.μ. (${val('place').trim()}), για ${rent ? 'ενοικίαση' : 'πώληση'}.`;
    $('lp-done-when').textContent = `Ένας σύμβουλος θα σας καλέσει στο ${val('phone').trim()} ${WHEN[val('when')] || WHEN.any}`;
    form.hidden = true;
    $('lp-steps').hidden = true;
    document.querySelector('.lp-bar').hidden = true;
    $('lp-resume').hidden = true;
    $('lp-done').hidden = false;
    $('lp-done').focus();
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ }
  }

  // ---------- Wiring ----------

  form.addEventListener('change', (e) => {
    if (e.target.name === 'cat') renderTypes();
    if (e.target.name === 'type' && e.target.value === 'Στούντιο') set('bed', '0');
    if (['mode', 'type', 'sqm'].includes(e.target.name)) clearError(e.target.name);
    if (step === 2) renderMarket();
    update();
    save();
  });
  form.addEventListener('input', (e) => {
    if (e.target.name === 'place') suggest();
    if (['sqm', 'price'].includes(e.target.name)) {
      const pos = e.target.value.length;
      const d = digits(e.target.value);
      e.target.value = d ? num(Number(d)) : '';
      if (pos === e.target.value.length) e.target.setSelectionRange(pos, pos);
      if (e.target.name === 'sqm' || step === 2) renderMarket();
    }
    if (holder(e.target.name)?.classList.contains('is-bad')) setError(e.target.name, CHECKS[step].find(([n]) => n === e.target.name)?.[1]() || '');
    update();
    save();
  });
  F.place.addEventListener('keydown', (e) => {
    const list = $('lp-place-list');
    if (list.hidden) return;
    const opts = [...list.querySelectorAll('li')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, i) => o.classList.toggle('is-active', i === active));
      F.place.setAttribute('aria-activedescendant', opts[active].id);
    } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(opts[active]); }
    else if (e.key === 'Escape') { list.hidden = true; F.place.setAttribute('aria-expanded', 'false'); }
  });
  $('lp-place-list').addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); choose(li); } });
  F.place.addEventListener('blur', () => setTimeout(() => { $('lp-place-list').hidden = true; F.place.setAttribute('aria-expanded', 'false'); }, 120));

  // ?mode=rent (or sale) from a link that already knows
  const want = RWRoute.param('mode');
  // The note that the listing was not sent: the demo only.
  if (RWData.live) document.querySelector('.lp-demo')?.remove();

  renderTypes();
  if (!restore()) {
    if (want === 'sale' || want === 'rent') set('mode', want);
    go(1, false);
  }
  fetch('data/listings.json').then((r) => r.json()).then((d) => { listings = d.listings; buildPlaces(); if (step === 2) renderMarket(); }).catch(() => {});
})();
