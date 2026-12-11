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
  const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');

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
        itemListElement: crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(path) })),
      });
    }
    social();
    watch();
  }

  // Per page: what the page itself does not write.
  const crumbsOf = (name, path) => [['Αρχική', '/'], [name, path]];
  const r = ROUTES[page];
  if (r) {
    const [el, en] = r;
    // A list with filters in its URL is a view of /akinita, not a page of its own: crawled, not indexed.
    // ?page=N is not a filter: rewize.com's /akinita?page=2… are indexed today with their own canonical.
    // (Searches worth a page of their own have one: /akinita/<kind>/<place>, seo.html.)
    const filtered = page === 'list' && [...new URLSearchParams(location.search).keys()].some((k) => k !== 'lang' && k !== 'page');
    // Breadcrumbs for pages without their own (company.html and prices.html write theirs).
    const names = { list: 'Ακίνητα', sell: 'Πώληση μαζί μας', contact: 'Επικοινωνία', areas: 'Περιοχές', blog: 'Blog', 'list-property': 'Καταχώρηση ακινήτου' };
    set({ el, en, noindex: filtered || page === 'index', crumbs: names[page] ? crumbsOf(names[page], el) : undefined });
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
    if (f === 'blog' && q.get('q')) return null;
    if (f === 'blog' && q.get('cat')) return `/blog/${q.get('cat')}`;
    if (f === 'list' && [...q.keys()].some((k) => k !== 'lang' && k !== 'page')) return null;
    return ROUTES[f] ? ROUTES[f][0] : null;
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
      itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(p) })),
    };
  }

  window.RWSeo = { set, crumbs, path, ORIGIN, ORG, abs, routes: ROUTES };
})();
