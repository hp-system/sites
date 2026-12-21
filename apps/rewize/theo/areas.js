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

  // The hub's opening answer (docs/SEO-AUDIT-2026-12.md §3.2, P3 18): how many guides, and per city the most affordable
  // and the most expensive area by median €/τ.μ., counting only areas with 5 homes for sale or more. Built per language
  // (the names come from the language's areas.json), so the dictionary has nothing to match here.
  function intro(rows, groups, snapshot) {
    const en = RWI18n.lang === 'en';
    const eur = (n) => (en ? `€${Math.round(n).toLocaleString('en-GB')}` : `${num(Math.round(n))} €`);
    const ends = groups.map((g) => {
      const ok = rows.filter((r) => city(r.a) === g && r.per && r.homes >= 5).sort((x, y) => x.per - y.per);
      return ok.length >= 2 ? { g, lo: ok[0], hi: ok[ok.length - 1] } : null;
    }).filter(Boolean);
    const link = (r) => `<a href="area.html?a=${esc(r.a.slug)}">${esc(r.a.name)}</a>`;
    const where = { 'Θεσσαλονίκη': en ? 'In Thessaloniki' : 'Στη Θεσσαλονίκη', 'Αθήνα και Αττική': en ? 'in Athens and Attica' : 'στην Αθήνα και την Αττική' };
    const parts = ends.map(({ g, lo, hi }, i) => {
      const w = i ? where[g] : where[g].replace(/^in /, 'In ');
      return en ? `${w} the most affordable is ${link(lo)} (${eur(lo.per)}/m²) and the most expensive ${link(hi)} (${eur(hi.per)}/m²)`
        : `${where[g]} η πιο προσιτή περιοχή: ${link(lo)} (${eur(lo.per)}/τ.μ.), η πιο ακριβή: ${link(hi)} (${eur(hi.per)}/τ.μ.)`;  // no article: names differ in gender
    });
    const date = snapshot ? new Date(`${snapshot}T12:00:00`).toLocaleDateString(en ? 'en-GB' : 'el-GR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    $('idx-intro').innerHTML = en
      ? `Guides to ${rows.length} areas of Thessaloniki and Athens, each with the ReWize homes there and the median asking price per m² of homes for sale. ${parts.join('; ')}${parts.length ? '.' : ''} Read an area's guide before you search for a home there${date ? ` (prices of ${date})` : ''}.`
      : `Οδηγοί για ${num(rows.length)} περιοχές της Θεσσαλονίκης και της Αθήνας, με τα ακίνητα της ReWize σε καθεμία και τη διάμεση ζητούμενη τιμή ανά τ.μ. για κατοικίες προς πώληση. ${parts.join('· ')}${parts.length ? '.' : ''} Διάβασε τον οδηγό μιας περιοχής πριν αναζητήσεις ακίνητο εκεί${date ? ` (τιμές ${date})` : ''}.`;
  }

  Promise.all([fetch('data/listings.json').then((r) => r.json()), fetch(RWI18n.data('areas.json')).then((r) => r.json())]).then(([cat, areas]) => {
    const rows = areas.map((a) => {
      const ls = cat.listings.filter((l) => l.pref === a.pref && l.muni === a.muni && (!a.area || l.area === a.area));
      const homes = ls.filter((l) => l.mode === 'sale' && HOMES.includes(l.type) && !l.ask && l.sqm > 0);
      return { a, n: ls.length, per: median(homes.map((l) => l.price / l.sqm)), homes: homes.length };
    });
    const groups = [...new Set(rows.map((r) => city(r.a)))];
    intro(rows, groups, cat.snapshot);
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
