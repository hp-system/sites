// All area pages (areas.html): rewize.com/areas as cards, grouped by city, each with its listings
// and median asking price per m² of homes for sale, counted the way area.html counts them.

(function areasIndex() {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const num = (n) => Number(n).toLocaleString('el-GR');
  const HOMES = ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'];
  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const city = (a) => (a.pref === 'Θεσσαλονίκη' ? 'Θεσσαλονίκη' : 'Αθήνα και Αττική');

  Promise.all([fetch('data/listings.json').then((r) => r.json()), fetch(RWI18n.data('areas.json')).then((r) => r.json())]).then(([cat, areas]) => {
    const rows = areas.map((a) => {
      const ls = cat.listings.filter((l) => l.pref === a.pref && l.muni === a.muni && (!a.area || l.area === a.area));
      const per = median(ls.filter((l) => l.mode === 'sale' && HOMES.includes(l.type) && !l.ask && l.sqm > 0).map((l) => l.price / l.sqm));
      return { a, n: ls.length, per };
    });
    const groups = [...new Set(rows.map((r) => city(r.a)))];
    $('ar-groups').innerHTML = groups.map((g) => {
      const items = rows.filter((r) => city(r.a) === g);
      return `<section class="ar-index__group" aria-label="${esc(g)}">
        <h2>${esc(g)} <small>${num(items.length)} ${items.length === 1 ? 'περιοχή' : 'περιοχές'}</small></h2>
        <div class="ar-areas">${items.map(({ a, n, per }) => `<a class="ar-area" href="area.html?a=${esc(a.slug)}">
          <span class="ar-area__img"><img width="800" height="533" src="${esc(a.img)}" alt="" loading="lazy"></span>
          <span class="ar-area__name">${esc(a.name)}</span>
          <span class="ar-area__meta">${n ? `${num(n)} ${n === 1 ? 'ακίνητο' : 'ακίνητα'}` : 'Οδηγός περιοχής'}${per ? ` · ${num(Math.round(per))} €/τ.μ.` : ''}</span></a>`).join('')}</div>
      </section>`;
    }).join('');
    // The hub's spokes for search engines: every area guide, in the order shown.
    const ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: document.title, url: RWSeo.abs(RWI18n.lang === 'en' ? '/en/areas' : '/areas'),
      mainEntity: { '@type': 'ItemList', numberOfItems: rows.length, itemListElement: groups.flatMap((g) => rows.filter((r) => city(r.a) === g)).map(({ a }, i) => ({
        '@type': 'ListItem', position: i + 1, name: a.name, url: RWSeo.abs(`${RWI18n.lang === 'en' ? '/en' : ''}/areas/${a.slug}`) })) },
    });
    document.head.append(ld);
  }).catch(() => { $('ar-groups').textContent = 'Οι περιοχές δεν φορτώθηκαν.'; });
})();
