// "Το προφίλ μου" (profile.html), a page of the account panel: who you are, how we reach you, what we
// write to you about, your password and your data. The person is a demo (data/demo-user.json, user).
// Each part saves on its own, through RWData.send (rw-data.js: the demo sends nothing); changes are kept
// in this browser (rw-profile, reported with RWData.changed), passwords never.
// The searches' alerts are read from searches.html's own choices (rw-searches), so the two agree.

const $ = (id) => document.getElementById(id);
const STORE = 'rw-profile';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const day = (iso, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(iso).toLocaleDateString('el-GR', opts);
const todayIso = () => new Date().toISOString().slice(0, 10);

const CODES = [['+30', 'Ελλάδα'], ['+357', 'Κύπρος'], ['+49', 'Γερμανία'], ['+44', 'Ηνωμένο Βασίλειο'], ['+359', 'Βουλγαρία'], ['+40', 'Ρουμανία'], ['+1', 'ΗΠΑ, Καναδάς']];
const BY = [['phone', 'Τηλεφώνημα'], ['sms', 'SMS ή Viber'], ['email', 'Email']];
const HOURS = [['morning', 'Πρωί, 9–12'], ['noon', 'Μεσημέρι, 12–15'], ['afternoon', 'Απόγευμα, 15–19'], ['evening', 'Βράδυ, 19–21']];
// The same words as searches.html.
const FREQ = [['instant', 'Αμέσως'], ['daily', 'Μία φορά τη μέρα'], ['weekly', 'Μία φορά την εβδομάδα'], ['off', 'Ποτέ']];
// Months as in «από τον Μάρτιο» (the browser only knows «Μάρτιος» and «Μαρτίου»).
const MONTHS = ['Ιανουάριο', 'Φεβρουάριο', 'Μάρτιο', 'Απρίλιο', 'Μάιο', 'Ιούνιο', 'Ιούλιο', 'Αύγουστο', 'Σεπτέμβριο', 'Οκτώβριο', 'Νοέμβριο', 'Δεκέμβριο'];
const FREQ_N = { instant: 'αμέσως', daily: 'μία φορά τη μέρα', weekly: 'μία φορά την εβδομάδα', off: 'ποτέ' };

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
const saved = read(STORE);
saved.user ||= {};
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private window */ } RWData.changed(STORE, saved); };
const FAILED = 'Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.';
const live = RWData.live;

let demo, user;
const dirty = new Set();

fetch('data/demo-user.json').then((r) => r.json()).then((d) => {
  demo = RWPanel.account(d);
  user = { ...demo.user, ...saved.user, notify: { ...demo.user.notify, ...saved.user.notify } };
  RWPanel.shell(demo);
  build();
  who();
  for (const form of document.querySelectorAll('form[data-sec]')) fill(form);
  wire();
});

// ---------- Phones ----------

// "+30 690 000 1234" → ['+30', '6900001234'].
function splitTel(s) {
  const t = String(s || '').trim();
  const cc = CODES.map(([c]) => c).sort((a, b) => b.length - a.length).find((c) => t.startsWith(c + ' ') || t.startsWith(c));
  return cc ? [cc, t.slice(cc.length).replace(/\D/g, '')] : ['+30', t.replace(/\D/g, '')];
}
const groupGr = (d) => (d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d);
const joinTel = (cc, d) => (d ? `${cc} ${cc === '+30' ? groupGr(d) : d}` : '');

function telError(cc, raw, mobile) {
  const d = raw.replace(/[\s.\-()]/g, '');
  if (!d) return mobile ? 'Γράψε ένα κινητό για να σε βρίσκει η σύμβουλός σου.' : '';
  if (/\D/.test(d)) return 'Μόνο αριθμοί.';
  if (cc === '+30') {
    if (d.length !== 10) return `Τα ελληνικά τηλέφωνα έχουν 10 ψηφία (έγραψες ${d.length}).`;
    if (mobile && !d.startsWith('69')) return 'Τα ελληνικά κινητά αρχίζουν από 69.';
    if (!mobile && !d.startsWith('2')) return 'Τα σταθερά αρχίζουν από 2. Για κινητό, χρησιμοποίησε το πάνω πεδίο.';
  } else if (d.length < 6 || d.length > 14) return 'Ο αριθμός μοιάζει λίγο μικρός ή μεγάλος.';
  return '';
}

// The Greek tax number's check digit.
function vatOk(v) {
  if (!/^\d{9}$/.test(v) || /^0+$/.test(v)) return false;
  const sum = [...v.slice(0, 8)].reduce((a, c, i) => a + Number(c) * 2 ** (8 - i), 0);
  return (sum % 11) % 10 === Number(v[8]);
}

// ---------- Build ----------

function build() {
  const opts = CODES.map(([c, n]) => `<option value="${c}">${c} ${esc(n)}</option>`).join('');
  $('f-mobile-cc').innerHTML = opts;
  $('f-phone-cc').innerHTML = opts;
  $('f-by').innerHTML = BY.map(([v, l]) => `<label class="pf-chip"><input type="radio" name="contactBy" value="${v}"><span>${l}</span></label>`).join('');
  $('f-hours').innerHTML = HOURS.map(([v, l]) => `<label class="pf-chip"><input type="checkbox" name="hours" value="${v}"><span>${l}</span></label>`).join('');
  $('f-new-searches').innerHTML = FREQ.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  $('pf-owner-row').hidden = !(demo.properties || []).length;
  searchesSum();
}

// What searches.html says about each search's emails.
function searchesSum() {
  const s = read('rw-searches');
  const live = demo.searches.map((x) => ({ ...x, i: x.key })).filter((x) => !(s.removed || []).includes(x.i));
  if (!live.length) { $('pf-searches-sum').innerHTML = 'Δεν έχεις αποθηκευμένες αναζητήσεις. <a href="list.html">Κάνε μια αναζήτηση</a> και πάτα «Αποθήκευση».'; return; }
  const by = {};
  for (const x of live) { const f = s.freq?.[x.i] ?? x.freq ?? (x.alerts ? 'daily' : 'off'); by[f] = (by[f] || 0) + 1; }
  const parts = FREQ.filter(([f]) => by[f]).map(([f]) => `${num(by[f])} ${FREQ_N[f]}`);
  $('pf-searches-sum').innerHTML = `Ορίζεται για κάθε μία στις <a href="searches.html">αναζητήσεις σου</a>: ${esc(parts.join(', '))}.`;
}

function who() {
  const name = `${user.first} ${user.last}`.trim();
  $('pf-name').textContent = name || 'Το προφίλ μου';
  $('pf-initials').textContent = ((user.first || '')[0] || '') + ((user.last || '')[0] || '');
  const since = new Date(user.since);
  $('pf-sum').textContent = `Μέλος από τον ${MONTHS[since.getMonth()]} του ${since.getFullYear()} · ${user.email}`;
  const img = $('pf-avatar-img');
  img.querySelector('img')?.remove();
  if (saved.photo) img.insertAdjacentHTML('afterbegin', `<img width="200" height="200" src="${saved.photo}" alt="Η φωτογραφία σου">`);
  $('pf-avatar').classList.toggle('has-photo', !!saved.photo);
  $('pf-photo-rm').hidden = !saved.photo;
  $('pf-pw-changed').textContent = `Τελευταία αλλαγή: ${day(user.passwordChanged)}.`;
}

// ---------- Forms: fill, read, compare ----------

function fill(form) {
  const sec = form.dataset.sec;
  if (sec === 'contact') {
    $('f-first').value = RWI18n.t(user.first || '');  // the demo's names in the page's language
    $('f-last').value = RWI18n.t(user.last || '');
    const [mc, md] = splitTel(user.mobile), [pc, pd] = splitTel(user.phone);
    $('f-mobile-cc').value = mc; $('f-mobile').value = mc === '+30' ? groupGr(md) : md;
    $('f-phone-cc').value = pc; $('f-phone').value = pc === '+30' ? groupGr(pd) : pd;
    $('f-email').value = user.email || '';
    form.querySelectorAll('[name=contactBy]').forEach((i) => { i.checked = i.value === user.contactBy; });
    form.querySelectorAll('[name=hours]').forEach((i) => { i.checked = (user.hours || []).includes(i.value); });
  } else if (sec === 'deal') {
    $('f-address').value = RWI18n.t(user.address || '');
    $('f-vat').value = user.vat || '';
    $('f-birth').value = user.birth || '';
  } else if (sec === 'notify') {
    const n = user.notify;
    form.querySelectorAll('[name=ch]').forEach((i) => { i.checked = n.channels.includes(i.value); });
    $('f-new-searches').value = n.newSearches;
    for (const k of ['favourites', 'ownerReport', 'news']) form.elements[k].checked = !!n[k];
  }
  form.dataset.base = JSON.stringify(values(form));
  form.querySelectorAll('.pf-err').forEach((e) => { e.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  changed(form);
}

function values(form) {
  const sec = form.dataset.sec;
  const on = (name) => [...form.querySelectorAll(`[name=${name}]:checked`)].map((i) => i.value);
  if (sec === 'contact') {
    return {
      first: $('f-first').value.trim(), last: $('f-last').value.trim(),
      mobile: joinTel($('f-mobile-cc').value, $('f-mobile').value.replace(/\D/g, '')),
      phone: joinTel($('f-phone-cc').value, $('f-phone').value.replace(/\D/g, '')),
      email: $('f-email').value.trim(), contactBy: on('contactBy')[0] || '', hours: on('hours'),
    };
  }
  if (sec === 'deal') return { address: $('f-address').value.trim(), vat: $('f-vat').value.trim(), birth: $('f-birth').value };
  if (sec === 'notify') {
    return { notify: { channels: on('ch'), newSearches: $('f-new-searches').value, favourites: form.elements.favourites.checked, ownerReport: form.elements.ownerReport.checked, news: form.elements.news.checked } };
  }
  return {};
}

function changed(form) {
  const is = JSON.stringify(values(form)) !== form.dataset.base;
  dirty[is ? 'add' : 'delete'](form.id);
  form.querySelector('[type=submit]').disabled = !is;
  const undo = form.querySelector('[data-undo]');
  if (undo) undo.hidden = !is;
  if (is) form.querySelector('.pf-status').textContent = '';
}

// ---------- Checks ----------

function errors(form) {
  const sec = form.dataset.sec;
  const e = {};
  if (sec === 'contact') {
    if (!$('f-first').value.trim()) e['f-first'] = 'Γράψε το όνομά σου.';
    if (!$('f-last').value.trim()) e['f-last'] = 'Γράψε το επώνυμό σου.';
    const m = telError($('f-mobile-cc').value, $('f-mobile').value, true); if (m) e['f-mobile'] = m;
    const p = telError($('f-phone-cc').value, $('f-phone').value, false); if (p) e['f-phone'] = p;
    const em = $('f-email').value.trim();
    if (!em) e['f-email'] = 'Γράψε ένα email.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) e['f-email'] = 'Αυτό δεν μοιάζει με email: λείπει κάτι όπως το @ ή η κατάληξη (.gr, .com).';
  } else if (sec === 'deal') {
    const v = $('f-vat').value.trim();
    if (v && !/^\d{9}$/.test(v)) e['f-vat'] = `Ο ΑΦΜ έχει 9 ψηφία (έγραψες ${v.replace(/\D/g, '').length}${/\D/.test(v) ? ', και όχι μόνο αριθμούς' : ''}).`;
    else if (v && !vatOk(v)) e['f-vat'] = 'Αυτός ο ΑΦΜ δεν είναι έγκυρος. Έλεγξε μήπως μπερδεύτηκε κάποιο ψηφίο.';
    const b = $('f-birth').value;
    if (b && (b < '1900-01-01' || b > $('f-birth').max)) e['f-birth'] = 'Έλεγξε την ημερομηνία: πρέπει να είσαι τουλάχιστον 18 ετών.';
  } else if (sec === 'notify') {
    const any = ['favourites', 'ownerReport', 'news'].some((k) => form.elements[k].checked) || $('f-new-searches').value !== 'off';
    if (any && !form.querySelector('[name=ch]:checked')) e['f-ch'] = 'Διάλεξε πού να σου γράφουμε: email, SMS ή και τα δύο.';
  }
  return e;
}

function show(form, e) {
  form.querySelectorAll('.pf-err').forEach((p) => { p.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  for (const [id, text] of Object.entries(e)) {
    $(`${id}-err`).textContent = text;
    const input = $(id);
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), `${id}-err`].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' '));
    }
  }
}

function save(form) {
  const e = errors(form);
  show(form, e);
  const first = Object.keys(e)[0];
  if (first) { ($(first) || form.querySelector(`[name=ch]`)).focus(); return; }
  const v = values(form);
  RWData.send('profile', { section: form.dataset.sec, ...v }).then((r) => {
    if (r.ok) applySaved(form, v); else form.querySelector('.pf-status').textContent = FAILED;
  }, () => { form.querySelector('.pf-status').textContent = FAILED; });
}

function applySaved(form, v) {
  const emailWas = user.email;
  Object.assign(user, v);
  Object.assign(saved.user, v);
  persist();
  fill(form);
  who();
  let msg = 'Αποθηκεύτηκε.';
  if (form.dataset.sec === 'contact' && v.email !== emailWas) {
    msg = live ? `Αποθηκεύτηκε. Σου στείλαμε σύνδεσμο επιβεβαίωσης στο ${v.email}· μέχρι να τον πατήσεις, γράφουμε στο ${emailWas}.`
      : `Αποθηκεύτηκε. Θα σου στέλναμε σύνδεσμο επιβεβαίωσης στο ${v.email}· μέχρι να τον πατήσεις, γράφουμε στο ${emailWas}. Στο παράδειγμα δεν στάλθηκε τίποτα.`;
  }
  if (form.dataset.sec === 'notify' && !v.notify.channels.length) msg = 'Αποθηκεύτηκε. Θα σου γράφουμε μόνο για μηνύματα από τη σύμβουλό σου και για ραντεβού.';
  form.querySelector('.pf-status').textContent = msg;
}

// ---------- Password ----------

function pwRules() {
  const old = $('f-pw-old').value, nw = $('f-pw-new').value, again = $('f-pw-again').value;
  const r = { len: nw.length >= 8, mix: /\p{L}/u.test(nw) && /\d/.test(nw), diff: !!nw && nw !== old, same: !!nw && nw === again };
  for (const [k, ok] of Object.entries(r)) $('pf-pw-rules').querySelector(`[data-rule=${k}]`).classList.toggle('is-ok', ok);
  const all = Object.values(r).every(Boolean) && !!old;
  $('pf-password').querySelector('[type=submit]').disabled = !all;
  return all;
}

function pwOpen(open) {
  $('pf-pw-fields').hidden = !open;
  $('pf-pw-open').hidden = open;
  $('pf-pw-open').setAttribute('aria-expanded', String(open));
  for (const id of ['f-pw-old', 'f-pw-new', 'f-pw-again']) { $(id).value = ''; $(id).type = 'password'; }
  document.querySelectorAll('[data-eye]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  $('pf-password').querySelectorAll('.pf-err').forEach((p) => { p.textContent = ''; });
  pwRules();
  if (open) $('f-pw-old').focus();
}

// ---------- Photo ----------

function photo(file) {
  const hint = $('pf-photo-hint');
  hint.classList.remove('is-err');
  if (!file) return;
  if (!/^image\/(jpeg|png)$/.test(file.type)) { hint.textContent = `Το «${file.name}» δεν είναι JPG ή PNG. Διάλεξε μια φωτογραφία σε μία από αυτές τις μορφές.`; hint.classList.add('is-err'); return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    if (img.naturalWidth < 500 || img.naturalHeight < 500) {
      hint.textContent = `Η φωτογραφία είναι ${img.naturalWidth} × ${img.naturalHeight}· χρειάζεται τουλάχιστον 500 × 500 για να φαίνεται καθαρή.`;
      hint.classList.add('is-err');
      return;
    }
    // A square from the middle, small enough to keep in this browser.
    const side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
    c.width = c.height = 240;
    c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 240, 240);
    const photo = c.toDataURL('image/jpeg', 0.85);
    RWData.send('profile_photo', { file, photo }).then((r) => {
      if (!r.ok) { toast(FAILED); return; }
      saved.photo = photo;
      persist();
      who();
      hint.textContent = 'JPG ή PNG, τουλάχιστον 500 × 500. Φαίνεται στη σύμβουλό σου, στα μηνύματά σας.';
      toast(live ? 'Η φωτογραφία άλλαξε.' : 'Η φωτογραφία άλλαξε. Στο παράδειγμα μένει μόνο σε αυτόν τον browser.');
    }, () => toast(FAILED));
  };
  img.onerror = () => { URL.revokeObjectURL(url); hint.textContent = 'Δεν μπορέσαμε να ανοίξουμε αυτή τη φωτογραφία. Δοκίμασε μια άλλη.'; hint.classList.add('is-err'); };
  img.src = url;
}

// ---------- Data ----------

function exportData() {
  const f = read('rw-favourites'), s = read('rw-searches');
  const data = {
    exported: new Date().toISOString(),
    profile: { first: user.first, last: user.last, mobile: user.mobile, phone: user.phone, email: user.email, contactBy: user.contactBy, hours: user.hours, address: user.address, vat: user.vat, birth: user.birth, since: user.since },
    notifications: user.notify,
    favourites: demo.favourites.filter((x) => !(f.removed || []).includes(x.id)),
    searches: demo.searches.filter((x) => !(s.removed || []).includes(x.key)).map(({ name, query, freq, created }) => ({ name, query, freq, created })),
    properties: (demo.properties || []).map((p) => ({ id: p.id, status: p.status })),
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `rewize-ta-stoixeia-mou-${todayIso()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Κατέβηκε: ${a.download}`);
}

function deleteDialog() {
  const f = read('rw-favourites'), s = read('rw-searches');
  const favs = demo.favourites.filter((x) => !(f.removed || []).includes(x.id)).length;
  const srch = demo.searches.filter((x) => !(s.removed || []).includes(x.key)).length;
  const active = (demo.properties || []).filter((p) => p.status === 'active');
  const items = [
    ...(favs || srch ? [`Χάνονται ${[favs && `${num(favs)} ${favs === 1 ? 'αγαπημένο' : 'αγαπημένα'}`, srch && `${num(srch)} ${srch === 1 ? 'αποθηκευμένη αναζήτηση' : 'αποθηκευμένες αναζητήσεις'}`].filter(Boolean).join(' και ')}, μαζί με τις ειδοποιήσεις τους.`] : []),
    'Σταματούν όλα τα email και τα SMS από εμάς.',
    ...active.map((p) => `Η αγγελία #${p.id} δεν κατεβαίνει: η ανάθεση ισχύει έως ${day(p.assignmentEnds)}. Για να τη σταματήσεις, μίλα με ${demo.agent ? `την ${demo.agent.first}` : 'τον σύμβουλό σου'}.`),
    'Δεν γίνεται αναίρεση. Κράτα πρώτα <a href="#pf-data" data-export>ένα αντίγραφο των στοιχείων σου</a>.',
  ];
  $('pf-del-list').innerHTML = items.map((t) => `<li>${t}</li>`).join('');
  $('pf-del-word').value = '';
  $('pf-del-go').disabled = true;
  $('pf-del-dialog').returnValue = '';
  $('pf-del-dialog').showModal();
  $('pf-del-word').focus();
}

// ---------- Events ----------

function wire() {
  for (const form of document.querySelectorAll('form[data-sec]')) {
    if (form.dataset.sec === 'password') continue;
    form.addEventListener('input', () => changed(form));
    form.addEventListener('change', () => changed(form));
    form.addEventListener('submit', (ev) => { ev.preventDefault(); save(form); });
    form.querySelector('[data-undo]').addEventListener('click', () => { fill(form); form.querySelector('.pf-status').textContent = 'Οι αλλαγές αναιρέθηκαν.'; });
    // A field checked again as soon as it's left, once it has been wrong.
    form.addEventListener('focusout', (ev) => {
      const id = ev.target.id;
      if (!id || !$(`${id}-err`)?.textContent) return;
      const e = errors(form);
      $(`${id}-err`).textContent = e[id] || '';
      if (!e[id]) ev.target.removeAttribute('aria-invalid');
    });
  }
  // Greek numbers grouped as people say them.
  for (const id of ['f-mobile', 'f-phone']) {
    $(id).addEventListener('blur', () => {
      const d = $(id).value.replace(/\D/g, '');
      if ($(`${id}-cc`).value === '+30' && d.length === 10) $(id).value = groupGr(d);
    });
  }
  $('f-vat').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^\d]/g, '').slice(0, 9); });

  $('pf-quiet').addEventListener('click', () => {
    const form = $('pf-notify');
    $('f-new-searches').value = 'off';
    for (const k of ['favourites', 'ownerReport', 'news']) form.elements[k].checked = false;
    changed(form);
    form.querySelector('.pf-status').textContent = 'Πάτα «Αποθήκευση» για να ισχύσει. Οι αναζητήσεις που έχεις ήδη κρατούν τη δική τους επιλογή.';
  });

  $('pf-pw-open').addEventListener('click', () => pwOpen(true));
  $('pf-pw-cancel').addEventListener('click', () => { pwOpen(false); $('pf-pw-open').focus(); });
  $('pf-password').addEventListener('input', pwRules);
  $('pf-password').addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!pwRules()) return;
    RWData.send('password_change', { current: $('f-pw-old').value, password: $('f-pw-new').value }).then((r) => {
      if (!r.ok) { $('pf-password').querySelector('.pf-status').textContent = FAILED; return; }
      user.passwordChanged = saved.user.passwordChanged = todayIso();
      persist();
      pwOpen(false);
      who();
      $('pf-password').querySelector('.pf-status').textContent = '';
      toast(live ? 'Ο κωδικός άλλαξε.' : 'Ο κωδικός άλλαξε. Στο παράδειγμα δεν ελέγχθηκε ούτε αποθηκεύτηκε πουθενά.');
      $('pf-pw-open').focus();
    }, () => { $('pf-password').querySelector('.pf-status').textContent = FAILED; });
  });
  document.querySelectorAll('[data-eye]').forEach((b) => b.addEventListener('click', () => {
    const i = $(b.dataset.eye), show = i.type === 'password';
    i.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? 'Απόκρυψη κωδικού' : 'Εμφάνιση κωδικού');
  }));

  $('pf-photo').addEventListener('change', (e) => { photo(e.target.files[0]); e.target.value = ''; });
  $('pf-photo-rm').addEventListener('click', () => {
    RWData.send('profile_photo', { file: null, photo: null }).then((r) => {
      if (!r.ok) { toast(FAILED); return; }
      delete saved.photo; persist(); who(); toast('Η φωτογραφία αφαιρέθηκε.');
    }, () => toast(FAILED));
  });
  const av = $('pf-avatar');
  av.addEventListener('dragover', (e) => { e.preventDefault(); av.classList.add('is-drop'); });
  av.addEventListener('dragleave', () => av.classList.remove('is-drop'));
  av.addEventListener('drop', (e) => { e.preventDefault(); av.classList.remove('is-drop'); photo(e.dataTransfer.files[0]); });

  $('pf-export').addEventListener('click', exportData);
  $('pf-delete').addEventListener('click', deleteDialog);
  $('pf-del-word').addEventListener('input', (e) => { $('pf-del-go').disabled = !['ΔΙΑΓΡΑΦΗ', 'DELETE'].includes(e.target.value.trim().toLocaleUpperCase('el')); });  // the word as the label shows it
  $('pf-del-list').addEventListener('click', (e) => { if (e.target.closest('[data-export]')) { e.preventDefault(); exportData(); } });
  $('pf-del-dialog').addEventListener('close', () => {
    if ($('pf-del-dialog').returnValue === 'delete') {
      RWData.send('account_delete', {}).then((r) => {
        if (!r.ok) toast(FAILED);
        else toast(live ? 'Σου στείλαμε email για να επιβεβαιώσεις τη διαγραφή.' : 'Στο παράδειγμα δεν διαγράφεται τίποτα. Κανονικά θα σου στέλναμε email επιβεβαίωσης.');
      }, () => toast(FAILED));
    }
    $('pf-delete').focus();
  });

  window.addEventListener('beforeunload', (e) => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } });
}

let toastTimer;
function toast(text) {
  $('pf-toast-text').textContent = text;
  $('pf-toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('pf-toast').hidden = true; }, 6000);
}
