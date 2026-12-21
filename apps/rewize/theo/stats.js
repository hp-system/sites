// "Στατιστικά" (stats.html), a page of the account panel: how the owner's listing is doing.
// Listing 1888 and its details are real (data/listings.json); its daily views and visitors, the dated
// saves, requests, viewings and offers and the visitors' countries are a demo (data/demo-user.json,
// properties[].stats, from tools/make_demo_stats.py). ?period=7|30|182|365|all picks the period,
// ?id= the property; ?as= (panel.js) shows the page as another kind of user: a buyer or a new account has no listing.

const $ = (id) => document.getElementById(id);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const DAY = 864e5;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const at = (s) => Date.parse(s + 'T00:00:00Z');
const fmt = (t, opts) => new Date(t).toLocaleDateString('el-GR', { timeZone: 'UTC', ...opts });
const thumbs = () => {};
// A value the backend gave us. null/undefined/'' (and an empty list) mean "unknown", never zero.
const known = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
// Daily statistics: a backend may send the arrays empty, which means none yet (not zero every day).
const daily = (p) => known(p.stats?.views);

function photo(l) {
  return `<img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">`;
}

// The periods, as rewize.com offers them (week, month, half year, year), plus the whole life of the listing.
// Half a year and a year are whole weeks (26 and 52), so every bar of their charts is a full week.
const PERIODS = {
  7: { days: 7, prev: 'τις προηγούμενες 7 ημέρες', label: 'Τις τελευταίες 7 ημέρες' },
  30: { days: 30, prev: 'τις προηγούμενες 30 ημέρες', label: 'Τις τελευταίες 30 ημέρες' },
  182: { days: 182, prev: 'το προηγούμενο εξάμηνο', label: 'Τους τελευταίους 6 μήνες' },
  365: { days: 364, prev: 'τους προηγούμενους 12 μήνες', label: 'Τους τελευταίους 12 μήνες' },
  all: { days: null, prev: '', label: 'Από τη δημοσίευση' },
};

// The six figures of rewize.com's page, each with what it counts said in words (there it hides behind ⓘ).
const KPIS = [
  ['views', 'Προβολές σελίδας', 'Πόσες φορές άνοιξε η σελίδα της αγγελίας.'],
  ['visitors', 'Επισκέπτες', 'Πόσοι διαφορετικοί άνθρωποι την είδαν.'],
  ['saves', 'Αποθηκεύσεις', 'Πόσοι την έβαλαν στα αγαπημένα τους.'],
  ['requests', 'Ζητήσεις', 'Ερωτήσεις και αιτήματα για πληροφορίες.'],
  ['viewings', 'Υποδείξεις', 'Επισκέψεις στο ακίνητο με τη σύμβουλό σου.'],
  ['offers', 'Σε προσφορές', 'Πόσες φορές οι σύμβουλοί μας το έστειλαν σε αγοραστές που ψάχνουν κάτι ανάλογο.'],
];
const DATED = ['saves', 'requests', 'viewings', 'offers'];

// What else would help, from the listing's completeness (the same checks as properties.html).
const TIPS = [
  [(q) => !q.floorplan, 'Κάτοψη', 'οι αγοραστές καταλαβαίνουν τον χώρο πριν ζητήσουν υπόδειξη.'],
  [(q) => !q.video, 'Βίντεο ή εικονική περιήγηση', 'όσοι είναι μακριά, όπως οι επισκέπτες από το εξωτερικό, βλέπουν το σπίτι χωρίς να ταξιδέψουν.'],
  [(q, l) => !l.en, 'Ενεργειακή κλάση', 'όποιος φιλτράρει με αυτήν δεν βλέπει αγγελίες χωρίς ΠΕΑ.'],
  [(q) => (q.photos || 0) < 15, 'Τουλάχιστον 15 φωτογραφίες', 'ώστε να φαίνεται κάθε χώρος του σπιτιού.'],
];

const params = RWRoute.params();
let demo, today, props = [], prop, period = PERIODS[params.get('period')] ? params.get('period') : '30';
let series = [], focus = -1;

Promise.all([
  fetch('data/demo-user.json').then((r) => r.json()),
  fetch('data/listings.json').then((r) => r.json()),
]).then(([d, data]) => {
  demo = RWPanel.account(d);
  today = at(data.snapshot);
  const byId = new Map(data.listings.map((l) => [l.id, l]));
  const all = demo.properties;
  props = all.filter((p) => p.stats && byId.has(p.id)).map((p) => ({ ...p, l: byId.get(p.id) }));
  prop = props.find((p) => String(p.id) === params.get('id')) || props[0];
  RWPanel.shell(demo);
  const waiting = all.filter((p) => p.status === 'review');
  if (!prop) {
    $('st-empty').hidden = false;
    if (waiting.length) $('st-empty-text').textContent = 'Το ακίνητό σου είναι σε έλεγχο. Μόλις δημοσιευτεί, εδώ θα βλέπεις πόσοι το είδαν, πόσοι το αποθήκευσαν, ποιος ζήτησε πληροφορίες ή υπόδειξη και από πού είναι οι επισκέπτες.';
    return;
  }
  $('st-body').hidden = false;
  $('st-csv').hidden = false;
  propHtml(waiting);
  document.querySelector(`#st-period input[value="${period}"]`).checked = true;
  wire();
  render();
});

// ---------- Days ----------

// One row per day from the listing's first day to the snapshot: views, visitors and the dated counts.
function days(p) {
  const s = p.stats, t0 = at(s.start);
  const rows = s.views.map((v, i) => ({ t: t0 + i * DAY, views: v, visitors: s.visitors[i], saves: 0, requests: 0, viewings: 0, offers: 0, price: null }));
  for (const k of DATED) for (const d of s[k] || []) { const r = rows[Math.round((at(d) - t0) / DAY)]; if (r) r[k] += 1; }
  for (const h of (p.priceHistory || []).slice(1)) { const r = rows[Math.round((at(h.date) - t0) / DAY)]; if (r) r.price = h.price; }
  return rows;
}

const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);

// The period's days and the same number of days before them (empty when the listing wasn't up yet).
function window_(rows) {
  const n = PERIODS[period].days;
  if (!n) return { cur: rows, prev: null };
  const cur = rows.slice(-n);
  const prev = rows.length >= 2 * n ? rows.slice(-2 * n, -n) : null;
  return { cur, prev };
}

// ---------- Render ----------

// The parts drawn from daily figures, hidden for a listing that has none yet.
const DAILY_PARTS = ['#st-period', '#st-csv', '#st-kpis', '.st-chart', '.st-grid'];

function render() {
  const has = daily(prop);
  DAILY_PARTS.forEach((sel) => { const el = document.querySelector(sel); if (has) el.style.removeProperty('display'); else el.style.display = 'none'; });
  if (!has) {
    $('st-sum').textContent = 'Τα στατιστικά ανά ημέρα δεν είναι ακόμη διαθέσιμα.';
    series = [];
    leave();
    tips();
    return;
  }
  const rows = days(prop);
  const { cur, prev } = window_(rows);
  const P = PERIODS[period];
  const tot = Object.fromEntries(KPIS.map(([k]) => [k, sum(cur, k)]));
  const was = prev && Object.fromEntries(KPIS.map(([k]) => [k, sum(prev, k)]));
  const booked = (prop.stats.viewings || []).filter((d) => at(d) > today);

  $('st-sum').innerHTML = `${P.label}: <b>${num(tot.views)}</b> ${tot.views === 1 ? 'προβολή' : 'προβολές'} από ${num(tot.visitors)} ${tot.visitors === 1 ? 'επισκέπτη' : 'επισκέπτες'}, ${count(tot.saves, 'αποθήκευση', 'αποθηκεύσεις')} και ${count(tot.requests, 'ζήτηση', 'ζητήσεις')}. Στοιχεία έως ${esc(fmt(today, { day: 'numeric', month: 'long', year: 'numeric' }))}.`;

  $('st-kpis').innerHTML = KPIS.map(([k, label, what]) => {
    let extra = '';
    if (k === 'viewings' && booked.length) extra = `<span class="st-kpi__next">Επόμενη: ${esc(fmt(at(booked[0]), { weekday: 'short', day: 'numeric', month: 'short' }))}</span>`;
    return `<div class="st-kpi">
      <div class="st-kpi__label">${label}</div>
      <b>${num(tot[k])}</b>
      ${delta(tot[k], was?.[k], P)}${extra}
      <p>${what}</p>
    </div>`;
  }).join('');

  series = buckets(cur);
  $('st-chart-lead').textContent = `${series.unit === 'day' ? 'Ανά ημέρα' : series.unit === 'week' ? 'Ανά εβδομάδα' : 'Ανά μήνα'}, ${P.label.toLowerCase()}.`;
  focus = -1;
  chart();
  funnel(tot);
  countries(tot.visitors);
  tips();
}

const count = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

// The change against the period before: a percentage when there's enough to compare, else the earlier count.
function delta(now, before, P) {
  if (before == null) return period === 'all' ? '' : '<span class="st-delta">Η αγγελία δεν ήταν ακόμη δημοσιευμένη πριν.</span>';
  if (before >= 10) {
    const pct = Math.round((now / before - 1) * 100);
    const cls = pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : '';
    return `<span class="st-delta"><i class="${cls}">${pct > 0 ? '+' : pct < 0 ? '−' : '±'}${Math.abs(pct)}%</i> έναντι ${num(before)} ${P.prev}</span>`;
  }
  const cls = now > before ? 'is-up' : now < before ? 'is-down' : '';
  return `<span class="st-delta"><i class="${cls}">${now > before ? '▲' : now < before ? '▼' : '='}</i> έναντι ${num(before)} ${P.prev}</span>`;
}

// Days for a week or a month, weeks for half a year or a year, months for the listing's whole life.
function buckets(rows) {
  const unit = rows.length <= 31 ? 'day' : rows.length <= 364 ? 'week' : 'month';
  const out = [];
  if (unit === 'day') rows.forEach((r) => out.push({ ...r, from: r.t, to: r.t }));
  else if (unit === 'week') {
    // Weeks ending on the last day, so the newest bar is a whole week.
    for (let end = rows.length; end > 0; end -= 7) out.unshift(merge(rows.slice(Math.max(0, end - 7), end)));
  } else {
    let cur = [];
    rows.forEach((r, i) => {
      cur.push(r);
      const next = rows[i + 1];
      if (!next || new Date(next.t).getUTCMonth() !== new Date(r.t).getUTCMonth()) { out.push(merge(cur)); cur = []; }
    });
  }
  out.unit = unit;
  return out;
}

function merge(rows) {
  const m = { from: rows[0].t, to: rows.at(-1).t, price: rows.reduce((a, r) => r.price ?? a, null) };
  for (const k of ['views', 'visitors', ...DATED]) m[k] = sum(rows, k);
  return m;
}

// ---------- Chart ----------

// The top of the scale: four equal whole-number steps (1, 2, 5, 10, 20, 50…) above the highest value.
function niceMax(v) {
  const raw = Math.max(1, Math.ceil(v / 4));
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((f) => f * mag).find((f) => f >= raw);
  return step * 4;
}

function chart() {
  const svg = $('st-svg');
  const W = Math.max(280, $('st-plot').clientWidth), H = W < 520 ? 220 : 280;
  const pad = { l: 34, r: 10, t: 12, b: 46 };
  const n = series.length;
  const max = niceMax(Math.max(1, ...series.map((b) => b.views)));
  const x = (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const base = H - pad.b;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);

  const ticks = [0, 1, 2, 3, 4].map((k) => (max / 4) * k);
  const grid = ticks.map((v) => `<line class="st-grid-l" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="st-ax" x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('');

  // About six dates under the axis, never crowding on a phone.
  const every = Math.max(1, Math.ceil(n / (W < 520 ? 4 : 7)));
  const label = (b) => (series.unit === 'month' ? fmt(b.from, { month: 'short', year: '2-digit' }) : fmt(series.unit === 'week' ? b.to : b.from, { day: 'numeric', month: 'numeric' }));
  const xs = series.map((b, i) => ((n - 1 - i) % every === 0 ? `<text class="st-ax" x="${x(i)}" y="${base + 18}" text-anchor="middle">${esc(label(b))}</text>` : '')).join('');

  const line = (k) => series.map((b, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(b[k]).toFixed(1)}`).join('');
  const area = `${line('views')}L${x(n - 1)},${base}L${x(0)},${base}Z`;
  const marks = series.map((b, i) => (b.viewings || b.requests || b.price ? `<circle class="st-ev" cx="${x(i)}" cy="${base + 32}" r="4"/>` : '')).join('');

  svg.innerHTML = `${grid}${xs}
    <path class="st-area" d="${area}"/>
    <path class="st-line st-line--views" d="${line('views')}"/>
    <path class="st-line st-line--visitors" d="${line('visitors')}"/>
    ${marks}
    <g id="st-cursor" display="none"><line class="st-cursor" y1="${pad.t}" y2="${base}"/><circle class="st-dot st-dot--views" r="4.5"/><circle class="st-dot st-dot--visitors" r="4"/></g>`;
  svg.setAttribute('aria-label', `Γράφημα: ${num(sum(series, 'views'))} προβολές και ${num(sum(series, 'visitors'))} επισκέπτες, ${PERIODS[period].label.toLowerCase()}.`);
  chart.geo = { x, y, n, W };
  if (focus >= 0) point(focus);
}

// The tooltip of a day, a week or a month: its figures and what happened then, in Greek.
function point(i) {
  const { x, y, W } = chart.geo;
  const b = series[i];
  focus = i;
  const g = $('st-cursor');
  g.removeAttribute('display');
  g.querySelector('line').setAttribute('x1', x(i));
  g.querySelector('line').setAttribute('x2', x(i));
  g.querySelector('.st-dot--views').setAttribute('cx', x(i));
  g.querySelector('.st-dot--views').setAttribute('cy', y(b.views));
  g.querySelector('.st-dot--visitors').setAttribute('cx', x(i));
  g.querySelector('.st-dot--visitors').setAttribute('cy', y(b.visitors));
  const when = series.unit === 'day' ? fmt(b.from, { weekday: 'long', day: 'numeric', month: 'long' })
    : series.unit === 'week' ? `${fmt(b.from, { day: 'numeric', month: 'short' })} – ${fmt(b.to, { day: 'numeric', month: 'short' })}`
      : fmt(b.from, { month: 'long', year: 'numeric' });
  const what = [
    b.saves && count(b.saves, 'αποθήκευση', 'αποθηκεύσεις'),
    b.requests && count(b.requests, 'ζήτηση', 'ζητήσεις'),
    b.viewings && count(b.viewings, 'υπόδειξη', 'υποδείξεις'),
    b.offers && `σε ${count(b.offers, 'προσφορά', 'προσφορές')}`,
    b.price && `νέα τιμή ${num(b.price)} €`,
  ].filter(Boolean);
  const tip = $('st-tip');
  tip.innerHTML = `<b>${esc(when)}</b><span><i class="st-key st-key--views"></i>${count(b.views, 'προβολή', 'προβολές')}</span><span><i class="st-key st-key--visitors"></i>${count(b.visitors, 'επισκέπτης', 'επισκέπτες')}</span>${what.length ? `<em>${esc(what.join(' · '))}</em>` : ''}`;
  tip.hidden = false;
  const left = Math.min(Math.max(x(i) - tip.offsetWidth / 2, 0), W - tip.offsetWidth);
  tip.style.left = `${left}px`;
}

function leave() {
  focus = -1;
  $('st-tip').hidden = true;
  const g = $('st-cursor');
  if (g) g.setAttribute('display', 'none');
}

// ---------- Funnel and countries ----------

function funnel(t) {
  const steps = [
    ['visitors', 'Επισκέπτες', 'είδαν την αγγελία'],
    ['saves', 'Αποθηκεύσεις', 'την κράτησαν στα αγαπημένα'],
    ['requests', 'Ζητήσεις', 'ζήτησαν πληροφορίες'],
    ['viewings', 'Υποδείξεις', 'είδαν το ακίνητο από κοντά'],
  ];
  const top = t.visitors;
  $('st-funnel').innerHTML = steps.map(([k, label, what], i) => {
    const v = t[k];
    const w = top ? Math.max(v ? 3 : 0, Math.sqrt(v / top) * 100) : 0;
    const ratio = i && top && v ? `1 στους ${num(Math.max(1, Math.round(top / v)))} επισκέπτες` : '';
    return `<li>
      <div class="st-funnel__row"><span>${label}</span><b>${num(v)}</b></div>
      <div class="st-funnel__bar"><i style="width:${w.toFixed(1)}%"></i></div>
      <small>${what}${ratio ? ` · ${ratio}` : ''}</small>
    </li>`;
  }).join('');
}

function countries(visitors) {
  const list = prop.stats.countries || [];
  $('st-countries-lead').textContent = visitors && list.length ? `Από τη θέση της σύνδεσης, για ${count(visitors, 'επισκέπτη', 'επισκέπτες')}.` : '';
  if (visitors && !list.length) { $('st-countries').innerHTML = ''; return; }  // countries unknown
  if (!visitors) {
    $('st-countries').innerHTML = '<li class="st-none">Δεν υπάρχουν επισκέπτες σε αυτή την περίοδο.</li>';
    return;
  }
  // Whole people per country (largest remainder), shares as given; "other countries" stays last.
  const raw = list.map(([name, s]) => ({ name, x: (visitors * s) / 100 }));
  raw.forEach((r) => { r.n = Math.floor(r.x); });
  let left = visitors - raw.reduce((a, r) => a + r.n, 0);
  [...raw].sort((a, b) => (b.x - b.n) - (a.x - a.n)).forEach((r) => { if (left > 0) { r.n += 1; left -= 1; } });
  const shown = raw.filter((r) => r.n > 0);
  const max = Math.max(...shown.map((r) => r.n));
  $('st-countries').innerHTML = shown.map((r) => `<li>
      <span>${esc(r.name)}</span><b>${num(r.n)}</b><small>${Math.round((r.n / visitors) * 100)}%</small>
      <div class="st-funnel__bar"><i style="width:${((r.n / max) * 100).toFixed(1)}%"></i></div>
    </li>`).join('');
}

function tips() {
  const q = prop.quality || {};
  const items = TIPS.filter(([test]) => test(q, prop.l));
  $('st-tips').hidden = !items.length;
  $('st-tips-list').innerHTML = items.map(([, what, why]) => `<li><b>${what}:</b> ${why}</li>`).join('');
}

// ---------- The property ----------

function propHtml(waiting) {
  const p = prop, l = p.l;
  const pick = props.length > 1
    ? `<label class="sr-only" for="st-pick">Ακίνητο</label><select id="st-pick">${props.map((x) => `<option value="${x.id}"${x === p ? ' selected' : ''}>#${x.id} · ${esc(x.l.type)} ${num(x.l.sqm)} τ.μ., ${esc(x.l.area || x.l.muni)}</option>`).join('')}</select>`
    : '';
  $('st-prop').innerHTML = `<span class="st-prop__img">${photo(l)}</span>
    <span class="st-prop__text"><b>${esc(l.type)} ${num(l.sqm)} τ.μ. · ${esc(l.area || l.muni)}</b>
    <small>#${l.id}${p.listed ? ` · στον αέρα από ${esc(fmt(at(p.listed), { day: 'numeric', month: 'short', year: 'numeric' }))}` : ''}${waiting.length ? ` · ${waiting.length === 1 ? 'ένα ακίνητο σε έλεγχο, χωρίς στατιστικά ακόμη' : `${num(waiting.length)} σε έλεγχο`}` : ''}</small></span>${pick}`;
  thumbs($('st-prop'));
}

// ---------- Events ----------

function wire() {
  $('st-period').addEventListener('change', (e) => {
    period = e.target.value;
    params.set('period', period);
    RWRoute.setParams(params, { hash: false });
    render();
  });
  $('st-prop').addEventListener('change', (e) => {
    if (e.target.id !== 'st-pick') return;
    prop = props.find((p) => String(p.id) === e.target.value);
    params.set('id', prop.id);
    RWRoute.setParams(params, { hash: false });
    propHtml(demo.properties.filter((p) => p.status === 'review'));
    render();
  });

  const svg = $('st-svg');
  const nearest = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * chart.geo.W;
    let best = 0;
    for (let i = 1; i < series.length; i += 1) if (Math.abs(chart.geo.x(i) - px) < Math.abs(chart.geo.x(best) - px)) best = i;
    return best;
  };
  svg.addEventListener('pointermove', (ev) => point(nearest(ev)));
  svg.addEventListener('pointerdown', (ev) => point(nearest(ev)));
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') leave(); });
  svg.addEventListener('blur', leave);
  svg.addEventListener('keydown', (ev) => {
    const go = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[ev.key];
    if (go === undefined) return;
    ev.preventDefault();
    const i = focus < 0 ? series.length - 1 : focus + go;
    point(Math.min(series.length - 1, Math.max(0, Number.isFinite(i) ? i : go > 0 ? series.length - 1 : 0)));
  });
  svg.addEventListener('focus', () => { if (focus < 0) point(series.length - 1); });
  new ResizeObserver(() => { if (series.length) chart(); }).observe($('st-plot'));

  $('st-csv').addEventListener('click', csv);
}

// The period's days as a spreadsheet, for the owner's own records.
function csv() {
  const { cur } = window_(days(prop));
  const head = ['Ημερομηνία', 'Προβολές', 'Επισκέπτες', 'Αποθηκεύσεις', 'Ζητήσεις', 'Υποδείξεις', 'Σε προσφορές'];
  const lines = [head, ...cur.map((r) => [iso(r.t), r.views, r.visitors, r.saves, r.requests, r.viewings, r.offers])].map((r) => r.join(';'));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `rewize-${prop.id}-statistika-${period === 'all' ? 'ola' : `${period}-imeres`}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Κατέβηκε: ${a.download} (${num(cur.length)} ημέρες).`);
}

let toastTimer;
function toast(text) {
  $('st-toast-text').textContent = text;
  $('st-toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('st-toast').hidden = true; }, 5000);
}
