// "Επικοινωνία" (contact.html): opening hours with today's state, the contact form (validated
// here, sent through RWData.send('contact', …): the demo sends nothing, and the page says so) and the office map.

(function contact() {
  const $ = (id) => document.getElementById(id);

  // ---------- Opening hours: today's row and whether the office is open now (Athens time) ----------
  const HOURS = { 1: ['09:30', '19:00'], 2: ['09:30', '19:00'], 3: ['09:30', '19:00'], 4: ['09:30', '19:00'], 5: ['09:30', '19:00'], 6: ['10:00', '14:00'] };
  const DAY = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
  const mins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

  function athensNow() {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map((p) => [p.type, p.value]));
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
    return { day, min: Number(parts.hour) * 60 + Number(parts.minute) };
  }

  function showHours() {
    const { day, min } = athensNow();
    document.querySelectorAll('.ct-hours [data-days]').forEach((row) => row.classList.toggle('is-today', row.dataset.days.split(',').includes(String(day))));
    const today = HOURS[day];
    let text;
    let open = false;
    if (today && min >= mins(today[0]) && min < mins(today[1])) {
      open = true;
      text = `Ανοιχτά τώρα · έως ${today[1]}`;
    } else if (today && min < mins(today[0])) {
      text = `Κλειστά · ανοίγει σήμερα ${today[0]}`;
    } else {
      let d = (day + 1) % 7;
      while (!HOURS[d]) d = (d + 1) % 7;
      text = `Κλειστά · ανοίγει ${d === (day + 1) % 7 ? 'αύριο' : `${DAY[d]}`} ${HOURS[d][0]}`;
    }
    const el = $('ct-open');
    el.textContent = text;
    el.classList.toggle('is-open', open);
    el.hidden = false;
  }
  showHours();
  setInterval(showHours, 60000);

  // ---------- Form ----------
  const form = $('ct-form');
  const CHECKS = {
    name: (v) => v.trim() ? '' : 'Συμπληρώστε το όνομά σας.',
    surname: (v) => v.trim() ? '' : 'Συμπληρώστε το επώνυμό σας.',
    phone: (v) => v.replace(/\D/g, '').length >= 10 ? '' : 'Συμπληρώστε ένα κινητό, π.χ. +30 69…',
    email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Συμπληρώστε ένα έγκυρο email.',
    message: (v) => v.trim() ? '' : 'Γράψτε μας πώς μπορούμε να βοηθήσουμε.',
  };

  function check(input) {
    const msg = CHECKS[input.name](input.value);
    const field = input.closest('.ct-field');
    field.classList.toggle('is-bad', Boolean(msg));
    let em = field.querySelector('em');
    if (msg && !em) {
      em = document.createElement('em');
      em.id = `err-${input.name}`;
      field.append(em);
    }
    if (em) em.textContent = msg;
    input.setAttribute('aria-invalid', String(Boolean(msg)));
    if (msg) input.setAttribute('aria-describedby', `err-${input.name}`); else input.removeAttribute('aria-describedby');
    return !msg;
  }

  const inputs = Object.keys(CHECKS).map((name) => form.elements[name]);
  // Errors show after leaving a field, then update while typing.
  inputs.forEach((input) => {
    input.addEventListener('blur', () => { if (input.value.trim() && input.value.trim() !== '+30') check(input); });
    input.addEventListener('input', () => { if (input.closest('.is-bad')) check(input); });
  });

  // "Ιδιοκτήτης" points to the owners' page; ?role=owner (from sell.html) preselects it.
  const ownerNote = $('ct-owner');
  const setRole = () => { ownerNote.hidden = form.elements.role.value !== 'owner'; };
  form.querySelectorAll('input[name="role"]').forEach((r) => r.addEventListener('change', setRole));
  if (RWRoute.param('role') === 'owner') form.elements.role.value = 'owner';
  // The note that the message was not sent: the demo only.
  if (RWData.live) $('ct-done').querySelector('p')?.remove();
  setRole();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = inputs.filter((input) => !check(input));
    if (bad.length) { bad[0].focus(); return; }
    const send = form.querySelector('.ct-send');
    const v = (name) => form.elements[name].value.trim();
    const failed = () => {
      send.disabled = false;
      if (!form.querySelector('.ct-fail')) send.insertAdjacentHTML('afterend', '<p class="ct-fine ct-fail" role="alert">Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.</p>');
    };
    send.disabled = true;
    RWData.send('contact', { role: form.elements.role.value, name: v('name'), surname: v('surname'), phone: v('phone'), email: v('email'), message: v('message') }).then((r) => {
      if (!r.ok) { failed(); return; }
      send.disabled = false;
      form.querySelector('.ct-fail')?.remove();
      $('ct-done-name').textContent = v('name');
      $('ct-done').hidden = false;
      $('ct-again').focus();
    }, failed);
  });
  $('ct-again').addEventListener('click', () => {
    form.reset();
    setRole();
    $('ct-done').hidden = true;
    form.elements.name.focus();
  });

  // ---------- Map: the municipalities basemap (no tiles), Θέρμη highlighted, the office pinned ----------
  const OFFICE = [40.5084, 22.9931];  // the pin on rewize.com/epikoinonia
  if (!window.L) return;
  const map = L.map('ct-map', { zoomControl: false, attributionControl: false, scrollWheelZoom: false, minZoom: 8, maxZoom: 14, zoomSnap: 0.5 })
    .setView([40.54, 22.99], 11);
  L.control.zoom({ position: 'topright' }).addTo(map);
  fetch('data/basemap.json').then((r) => r.json()).then((geo) => {
    L.geoJSON(geo, {
      interactive: false,
      style: (f) => (f.properties.name === 'Θέρμης'
        ? { color: '#25767C', weight: 1.4, fillColor: '#E9F1F2', fillOpacity: 1 }
        : { color: '#D9D5CB', weight: 0.8, fillColor: '#FBFAF7', fillOpacity: 1 }),
    }).addTo(map);
    const label = (latlng, text, cls) => L.marker(latlng, { interactive: false, keyboard: false, icon: L.divIcon({ className: `ct-label ${cls}`, html: text, iconSize: null }) }).addTo(map);
    label([40.6403, 22.9353], 'Θεσσαλονίκη', '');
    label([40.455, 23.085], 'Δήμος Θέρμης', 'ct-label--muni');
    L.marker(OFFICE, {
      keyboard: false, interactive: false, zIndexOffset: 1000,
      icon: L.divIcon({ className: 'ct-pin', iconSize: [0, 0], html: '<span class="ct-pin__b"><span class="ct-pin__mark">RW</span><span>ReWize<small>Νέο Ρύσιο</small></span></span>' }),
    }).addTo(map);
  }).catch(() => {});
})();
