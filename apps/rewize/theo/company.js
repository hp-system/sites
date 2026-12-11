// "Η εταιρεία" (company.html). The figures, the map and the "today" step of the story come from the
// catalogue (data/listings.json), so the page says what is true on the day it is read.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => Number(n).toLocaleString('el-GR');
const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
const TOP = 6;

// GEMH number: copy to the clipboard.
document.querySelectorAll('[data-copy]').forEach((b) => {
  const label = b.querySelector('span');
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); } catch { return; }
    label.textContent = 'Αντιγράφηκε';
    b.classList.add('is-done');
    setTimeout(() => { label.textContent = 'Αντιγραφή'; b.classList.remove('is-done'); }, 1800);
  });
});

fetch('data/listings.json').then((r) => r.json()).then((data) => {
  const all = data.listings;
  const count = (f) => all.filter((l) => RWSearch.matches(l, f)).length;
  const prefs = new Set(all.map((l) => l.pref)).size;
  const areas = new Set(all.filter((l) => l.area).map((l) => `${l.area}|${l.muni}`)).size;
  const sale = all.filter((l) => l.mode === 'sale').length;
  const fig = {
    all: all.length, sale, rent: all.length - sale, prefs, areas,
    resSale: count({ ...RWSearch.empty('sale'), cat: 'res' }),
    resRent: count({ ...RWSearch.empty('rent'), cat: 'res' }),
  };
  document.querySelectorAll('[data-co]').forEach((el) => { el.textContent = num(fig[el.dataset.co]); });
  $('co-split-sale').style.width = `${(sale / all.length) * 100}%`;

  const [y, m, d] = (data.snapshot || '').split('-').map(Number);
  if (y) {
    $('co-date').textContent = `Ενημέρωση ${d}/${m}/${y}`;
    $('co-now-time').textContent = `${MONTHS[m - 1]} ${y}`;
    $('co-now-time').setAttribute('datetime', data.snapshot);
  }
  $('co-now').textContent = `${num(all.length)} ακίνητα στον κατάλογο, σε ${num(prefs)} νομούς και ${num(areas)} περιοχές της Ελλάδας.`;

  // The prefectures with the most listings, each a link to its listings.
  const byPref = new Map();
  all.forEach((l) => byPref.set(l.pref, (byPref.get(l.pref) || 0) + 1));
  const ranked = [...byPref].sort((a, b) => b[1] - a[1]);
  const max = ranked[0][1];
  $('co-prefs').innerHTML = ranked.slice(0, TOP).map(([p, n]) => {
    const href = `list.html?${RWSearch.toParams({ ...RWSearch.empty('sale'), cat: '', places: [{ key: `pref|${p}` }] })}`;
    return `<li><a href="${href}" data-pref="${esc(p)}"><span class="co-prefs__name">${esc(p)}</span><b>${num(n)}</b><span class="co-prefs__bar"><i style="width:${(n / max) * 100}%"></i></span></a></li>`;
  }).join('');
  const rest = ranked.slice(TOP);
  $('co-prefs-rest').textContent = rest.length
    ? `Και ακόμη ${num(rest.length)} νομοί με ${num(rest.reduce((s, [, n]) => s + n, 0))} ακίνητα.` : '';

  drawMap(all);
});

// Greece from the municipality outlines (data/basemap.json), one dot per listing. Equirectangular,
// scaled by cos(38.5°) so the country keeps its shape.
function drawMap(all) {
  const svg = $('co-map');
  const W = [19.3, 29.7], H = [34.75, 41.8], K = Math.cos((38.5 * Math.PI) / 180), S = 100;
  const x = (lng) => (lng - W[0]) * K * S;
  const y = (lat) => (H[1] - lat) * S;
  svg.setAttribute('viewBox', `0 0 ${Math.round(x(W[1]))} ${Math.round(y(H[0]))}`);
  const NS = 'http://www.w3.org/2000/svg';

  fetch('data/basemap.json').then((r) => r.json()).then((geo) => {
    let d = '';
    const ring = (pts) => {
      let lx = null, ly = null, out = '';
      pts.forEach(([lng, lat], i) => {
        const px = x(lng), py = y(lat);
        if (i && Math.abs(px - lx) < 0.7 && Math.abs(py - ly) < 0.7 && i < pts.length - 1) return;
        out += `${out ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
        lx = px; ly = py;
      });
      return `${out}Z`;
    };
    geo.features.forEach((f) => {
      const g = f.geometry;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      polys.forEach((p) => p.forEach((r) => { d += ring(r); }));
    });
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', 'co-map__land');
    svg.prepend(path);
  }).catch(() => {});

  // Listings close together share one dot, sized by how many it holds.
  const cells = new Map();
  all.forEach((l) => {
    if (l.lat == null || l.lng == null) return;
    const cx = Math.round(x(l.lng) / 3) * 3, cy = Math.round(y(l.lat) / 3) * 3;
    const k = `${l.pref}|${cx}|${cy}`;
    const c = cells.get(k) || { pref: l.pref, cx, cy, n: 0 };
    c.n += 1;
    cells.set(k, c);
  });
  const groups = new Map();
  [...cells.values()].sort((a, b) => b.n - a.n).forEach((c) => {
    if (!groups.has(c.pref)) {
      const g = document.createElementNS(NS, 'g');
      g.dataset.pref = c.pref;
      groups.set(c.pref, g);
      svg.append(g);
    }
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', c.cx);
    dot.setAttribute('cy', c.cy);
    dot.setAttribute('r', (2.4 + Math.sqrt(c.n) * 1.1).toFixed(1));
    groups.get(c.pref).append(dot);
  });

  // A prefecture in the list lights up its dots.
  const hot = (pref) => {
    svg.classList.toggle('is-focus', !!pref);
    groups.forEach((g, p) => g.classList.toggle('is-hot', p === pref));
  };
  document.querySelectorAll('#co-prefs a').forEach((a) => {
    a.addEventListener('mouseenter', () => hot(a.dataset.pref));
    a.addEventListener('focus', () => hot(a.dataset.pref));
    a.addEventListener('mouseleave', () => hot(null));
    a.addEventListener('blur', () => hot(null));
  });
}
