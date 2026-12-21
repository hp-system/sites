// The <head> every public page should have on rewize.com, written on load (rewize.com renders it on the
// server; docs/SEO-ARCHITECTURE.md is the spec). Loaded right after i18n.js.
//   canonical       the page's own rewize.com URL in the language shown (never a filtered or ?lang URL)
//   hreflang        el, en and x-default (= Greek), the pairs rewize.com/sitemap.xml already uses
//   robots          noindex,follow where the architecture says so (filtered lists, thin search pages)
//   Open Graph      og:* and twitter:* copied from the page's title and description, also after English
//   JSON-LD         one entity for ReWize (@id https://rewize.com/#organization, as on company.html) and,
//                   per page, WebSite, ContactPage, CollectionPage or BreadcrumbList where the page script doesn't
// Pages with an entity (area, seo, property, article) call RWSeo.set() with their own paths once their data is in.
(() => {
  const ORIGIN = 'https://rewize.com';
  const ORG = `${ORIGIN}/#organization`;
  const SITE = `${ORIGIN}/#website`;
  const LOGO = `${ORIGIN}/assets/img/app-icon-512.png`;
  const SHARE_IMG = `${ORIGIN}/assets/img/og-rewize.jpg`;  // 1200×630, to be made by ReWize (see the spec)
  const lang = () => (window.RWI18n && RWI18n.lang === 'en' ? 'en' : 'el');
  const page = RWRoute.page('index');

  // Page file → [Greek path, English path], from rewize.com/sitemap.xml (2026-11-11).
  const ROUTES = {
    index: ['/', '/en'],
    mix: ['/', '/en'],
    list: ['/akinita', '/en/properties'],
    sell: ['/synergasteite-mazi-mas', '/en/sell-with-us'],
    contact: ['/epikoinonia', '/en/contact'],
    areas: ['/areas', '/en/areas'],
    blog: ['/blog/ola-ta-arthra', '/en/blog/all-news'],
    company: ['/i-etaireia', '/en/about-rewize'],
    prices: ['/times-akiniton', '/en/house-prices'],
    'black-friday': ['/black-friday', '/en/black-friday'],  // new page (2026-11): add to rewize.com's sitemap while it runs
    'list-property': ['/list-property', '/en/list-property'],  // not in rewize.com's sitemap today: add it
  };
  // The legal texts: legal.html?doc= and order.html?doc= (one page each, the paths rewize.com has today).
  const DOCS = {
    terms: ['/oroi-kai-proupotheseis', '/en/terms-of-services'],
    privacy: ['/politiki-aporritou', '/en/privacy-policy'],
    anathesi: ['/entoli-anathesis', '/en/assignment-order'],
    upodeiksi: ['/entoli-upodeiksis', '/en/indication-order'],
  };

  // The full entity, on the homepage and the contact page (company.html carries it in its own JSON-LD).
  const ORG_NODE = {
    '@type': 'RealEstateAgent', '@id': ORG, name: 'ReWize Real Estate', alternateName: 'ReWize', legalName: 'REWIZE Ι.Κ.Ε.',
    slogan: 'Agent-First Real Estate', url: `${ORIGIN}/`, logo: LOGO, image: LOGO, foundingDate: '2023-11',
    description: 'Το πρώτο ψηφιακό δίκτυο μεσιτών στην Ελλάδα, με έδρα τη Θεσσαλονίκη: ακίνητα προς πώληση και ενοικίαση σε όλη την Ελλάδα από συνεργαζόμενους μεσίτες.',
    telephone: '+30 2311 241560', email: 'info@rewize.com',
    address: { '@type': 'PostalAddress', addressLocality: 'Νέο Ρύσιο', postalCode: '57001', addressRegion: 'Θεσσαλονίκη', addressCountry: 'GR' },
    areaServed: [{ '@type': 'City', name: 'Θεσσαλονίκη' }, { '@type': 'City', name: 'Αθήνα' }, { '@type': 'Country', name: 'Ελλάδα' }],
    identifier: { '@type': 'PropertyValue', propertyID: 'ΓΕΜΗ', value: '181367406000' },
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '09:30', closes: '19:00' }],
    sameAs: ['https://www.facebook.com/rewize.io', 'https://www.instagram.com/rewize.gr', 'https://www.linkedin.com/company/rewize-com', 'https://agents.rewize.com/'],
  };

  const head = document.head;
  function tag(sel, make) {
    let el = head.querySelector(sel);
    if (!el) { el = make(); head.append(el); }
    return el;
  }
  function meta(attr, key, value) {
    const el = tag(`meta[${attr}="${key}"]`, () => { const m = document.createElement('meta'); m.setAttribute(attr, key); return m; });
    el.setAttribute('content', value);
    el.setAttribute('translate', 'no');  // i18n.js translates title and description; these are copies of them
  }
  function link(rel, href, hreflang) {
    const sel = hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]`;
    const el = tag(sel, () => document.createElement('link'));
    el.rel = rel;
    if (hreflang) el.hreflang = hreflang;
    el.href = href;
  }
  function jsonld(id, data) {
    const el = tag(`script[data-seo="${id}"]`, () => Object.assign(document.createElement('script'), { type: 'application/ld+json' }));
    el.dataset.seo = id;
    el.textContent = JSON.stringify(data);
  }
  const abs = (path) => (/^https?:/.test(path) ? path : ORIGIN + path);
  const description = () => head.querySelector('meta[name="description"]')?.content || '';

  // Title and description into og:* and twitter:*; again whenever English replaces them.
  function social() {
    meta('property', 'og:title', document.title);
    meta('property', 'og:description', description());
    meta('name', 'twitter:title', document.title);
    meta('name', 'twitter:description', description());
  }
  let watching = false;
  function watch() {
    if (watching) return;
    watching = true;
    const titleEl = head.querySelector('title');
    const descEl = head.querySelector('meta[name="description"]');
    const mo = new MutationObserver(social);
    if (titleEl) mo.observe(titleEl, { childList: true, characterData: true, subtree: true });
    if (descEl) mo.observe(descEl, { attributes: true, attributeFilter: ['content'] });
  }

  // A Greek path in the page's language, for breadcrumbs: the English page where rewize.com has a known one.
  // Search pages' English words, as rewize.com names them (sitemap-categories.xml); seo.js uses the same.
  const EN_KIND = {
    polisi: 'for-sale', enoikiasi: 'for-rent', diamerismata: 'apartments', 'enoikiasi-diamerismaton': 'apartments-for-rent',
    'diamerismata-polisi': 'apartments-for-sale', monokatoikies: 'houses', neodmita: 'new-builds', foititika: 'student-housing',
    epaggelmatika: 'commercial', oikopeda: 'plots', stoudio: 'studios',
  };
  const EN_PLACE = { ellada: 'greece', athina: 'athens', 'kentro-thessalonikis': 'thessaloniki-city-centre' };
  function inLang(p) {
    if (p) p = p.replace(ORIGIN, '') || '/';
    if (lang() !== 'en' || !p || p.startsWith('/en')) return p;
    const r = [...Object.values(ROUTES), ...Object.values(DOCS)].find(([el]) => el === p.replace(/\?.*$/, ''));
    if (r) return r[1] + (p.match(/\?.*$/) || [''])[0];
    return p.replace(/^\/akinito\/(\d+)$/, '/en/property/$1').replace(/^\/areas\/([\w-]+)$/, '/en/areas/$1')
      .replace(/^\/akinita\/([\w-]+)\/([\w-]+)$/, (m, k, pl) => `/en/properties/${EN_KIND[k] || k}/${EN_PLACE[pl] || pl}`);
  }

  // state: the paths this page was last set with, so a later call can change one thing (e.g. robots)
  const state = {};
  function set(o = {}) {
    Object.assign(state, o);
    const { el, en, noindex, image, type, crumbs } = state;
    if (noindex) { meta('name', 'robots', 'noindex, follow'); head.querySelector('meta[name="robots"]').dataset.seo = '1'; }
    else head.querySelector('meta[name="robots"][data-seo]')?.remove();  // only ours: a page's own noindex stays
    if (el) {
      const self = lang() === 'en' && en ? en : el;
      link('canonical', abs(self));
      link('alternate', abs(el), 'el');
      if (en) link('alternate', abs(en), 'en');
      link('alternate', abs(el), 'x-default');
      meta('property', 'og:url', abs(self));
    }
    meta('property', 'og:type', type || 'website');
    meta('property', 'og:site_name', 'ReWize');
    meta('property', 'og:locale', lang() === 'en' ? 'en_GB' : 'el_GR');
    meta('property', 'og:locale:alternate', lang() === 'en' ? 'el_GR' : 'en_GB');
    meta('property', 'og:image', abs(image || SHARE_IMG));
    meta('name', 'twitter:card', 'summary_large_image');
    if (crumbs) {
      jsonld('breadcrumbs', {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(inLang(path)) })),
      });
    }
    social();
    watch();
  }

  // ?page=N of a list (1 when absent or not a number).
  function pageNo() { return Math.max(1, parseInt(RWRoute.param('page'), 10) || 1); }

  // Numbered pages under a list: real links a crawler follows to page 2, 3… (docs/SEO-AUDIT-2026-12.md T3).
  // The first, the last and two either side of the current one; href(n) is the link to page n.
  function pager(cur, total, href) {
    if (total < 2) return '';
    const want = new Set([1, total]);
    for (let i = cur - 2; i <= cur + 2; i++) if (i > 1 && i < total) want.add(i);
    const nums = [...want].sort((a, b) => a - b);
    let out = '', last = 0;
    for (const i of nums) {
      if (i - last > 1) out += '<span class="pager__gap" aria-hidden="true">…</span>';
      out += i === cur ? `<span class="pager__n" aria-current="page">${i}</span>` : `<a class="pager__n" href="${href(i)}">${i}</a>`;
      last = i;
    }
    const prev = cur > 1 ? `<a class="pager__step" href="${href(cur - 1)}" rel="prev"><span aria-hidden="true">‹</span> <span class="pager__word">Προηγούμενη</span></a>` : '';
    const next = cur < total ? `<a class="pager__step" href="${href(cur + 1)}" rel="next"><span class="pager__word">Επόμενη</span> <span aria-hidden="true">›</span></a>` : '';
    return `<nav class="pager" aria-label="Σελίδες">${prev}${out}${next}</nav>`;
  }

  // Per page: what the page itself does not write.
  const crumbsOf = (name, path) => [['Αρχική', '/'], [name, path]];
  const r = ROUTES[page];
  if (r) {
    const [el, en] = r;
    // A list with filters in its URL is a view of /akinita, not a page of its own: crawled, not indexed.
    // ?page=N is not a filter: rewize.com's /akinita?page=2… are indexed today with their own canonical.
    // (Searches worth a page of their own have one: /akinita/<kind>/<place>, seo.html.)
    const filtered = page === 'list' && [...RWRoute.params().keys()].some((k) => k !== 'lang' && k !== 'page');
    // Page 2, 3… of the list or the blog is a page of its own, canonical to itself (never to page 1).
    const n = pageNo();
    const pg = (page === 'list' || page === 'blog') && !filtered && n > 1 ? `?page=${n}` : '';
    // Breadcrumbs for pages without their own (company.html and prices.html write theirs).
    const names = { list: 'Ακίνητα', sell: 'Πώληση μαζί μας', contact: 'Επικοινωνία', areas: 'Περιοχές', blog: 'Blog', 'list-property': 'Καταχώρηση ακινήτου' };
    set({ el: el + pg, en: en + pg, noindex: filtered || page === 'index', crumbs: names[page] ? crumbsOf(names[page], el) : undefined });
  }
  if (page === 'mix' || page === 'index') {
    jsonld('site', {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', '@id': SITE, url: `${ORIGIN}/`, name: 'ReWize', alternateName: 'ReWize Real Estate', inLanguage: ['el', 'en'], publisher: { '@id': ORG } },
        ORG_NODE,
      ],
    });
  }
  if (page === 'contact') {
    jsonld('page', {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'ContactPage', url: `${ORIGIN}/epikoinonia`, name: 'Επικοινωνία με τη ReWize', inLanguage: 'el', about: { '@id': ORG } },
        { ...ORG_NODE, contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer service', telephone: '+30 2311 241560', email: 'info@rewize.com', availableLanguage: ['el', 'en'] }] },
      ],
    });
  }
  if (page === 'blog') {
    jsonld('page', { '@context': 'https://schema.org', '@type': 'Blog', '@id': `${ORIGIN}/blog/ola-ta-arthra#blog`, url: `${ORIGIN}/blog/ola-ta-arthra`, name: 'ReWize Blog', inLanguage: 'el', publisher: { '@id': ORG } });
  }
  if (page === 'sell' || page === 'list-property') {
    jsonld('page', {
      '@context': 'https://schema.org', '@type': 'Service', serviceType: page === 'sell' ? 'Μεσιτεία πώλησης και ενοικίασης ακινήτου' : 'Ανάθεση ακινήτου σε μεσίτη',
      provider: { '@id': ORG }, areaServed: { '@type': 'Country', name: 'Ελλάδα' }, url: abs(ROUTES[page][0]),
    });
  }

  // A link of this design → its rewize.com path; null for a view that is not a page of its own (a filtered list).
  function path(href) {
    const u = new URL(href, location.href);
    const f = u.pathname.split('/').pop().replace(/\.html$/, '');
    const q = u.searchParams;
    if (f === 'area') return q.get('a') ? `/areas/${q.get('a')}` : null;
    if (f === 'seo') return q.get('k') && q.get('p') ? `/akinita/${q.get('k')}/${q.get('p')}` : null;
    if (f === 'property') return q.get('id') ? `/akinito/${q.get('id')}` : null;
    if (f === 'legal' || f === 'order') return DOCS[q.get('doc')] ? DOCS[q.get('doc')][0] : null;
    if (f === 'blog' && q.get('q')) return null;
    const pg = Number(q.get('page')) > 1 ? `?page=${Number(q.get('page'))}` : '';
    if (f === 'blog' && q.get('cat')) return `/blog/${q.get('cat')}${pg}`;
    if (f === 'list' && [...q.keys()].some((k) => k !== 'lang' && k !== 'page')) return null;
    return ROUTES[f] ? ROUTES[f][0] + (f === 'list' || f === 'blog' ? pg : '') : null;
  }
  // The page's visible breadcrumbs (<ol> of <li>, the last one the page itself) as BreadcrumbList JSON-LD.
  // Every item but the last needs its URL; a crumb that is not a page of its own is left out.
  function crumbs(sel, self) {
    const lis = [...document.querySelectorAll(`${sel} li`)];
    const items = lis.map((li, i) => {
      const a = li.querySelector('a');
      return [li.textContent.trim(), i === lis.length - 1 ? self : a && path(a.getAttribute('href'))];
    }).filter(([, p]) => p);
    return {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(inLang(p)) })),
    };
  }

  // The items of a list page (listings, articles) as ItemList, in the order shown: rewize.com paths. None: no ItemList
  // (a filtered view, a search). docs/SEO-AUDIT-2026-12.md T8.
  function items(paths) {
    const old = head.querySelector('script[data-seo="items"]');
    if (!paths || !paths.length) { old?.remove(); return; }
    jsonld('items', { '@context': 'https://schema.org', '@type': 'ItemList', numberOfItems: paths.length,
      itemListElement: paths.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(p) })) });
  }

  // "Ενημερώθηκε: 29 Οκτωβρίου 2026", dated for machines too: pages whose numbers come from the catalogue say when
  // (docs/SEO-AUDIT-2026-12.md O8; answer engines prefer a dated source). iso: YYYY-MM-DD.
  function updated(iso) {
    const d = new Date(`${iso}T12:00:00`).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
    return `<time datetime="${iso}">Ενημερώθηκε: ${d}</time>`;
  }

  // A listing, article, area or search that is not there: not a page to index. On rewize.com the server answers
  // HTTP 404 for an id that never existed (a listing that did exist follows docs/SEO-AUDIT-2026-12.md §5.5);
  // here the head says it: noindex, no canonical or language pairs, a title of its own.
  function notFound(title) {
    document.title = `${title} | ReWize`;
    head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang], meta[property="og:url"]').forEach((e) => e.remove());
    head.querySelectorAll('script[data-seo]').forEach((e) => e.remove());
    meta('name', 'robots', 'noindex, follow');
    head.querySelector('meta[name="robots"]').dataset.seo = '1';
  }

  window.RWSeo = { set, crumbs, path, pager, pageNo, notFound, updated, items, EN_KIND, EN_PLACE, ORIGIN, ORG, abs, routes: ROUTES, docs: DOCS };
})();
