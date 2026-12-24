// rw-links: rewize.com's clean addresses ⇄ Theo's pages (plan readiness-20261218-plan-rewize-ssr §2, §3.1 links.ts /
// routes.ts, §5 phase 5; sites #642). One copy of the mapping for the browser and the server:
//   - the browser gets it in /_rw/routes.js (with the tables), before bridge.js: the bridge's RWRoute and its link
//     rewriter use it;
//   - the server evaluates the same text (src/lib/routes.ts) to route a request, to 301 a *.html address and to
//     rewrite the links of a server render (the bridge runs in the render too).
// Plain JavaScript, no dependency. RWLinks.make(tables) → { clean, route, href }.
//
// The tables (src/lib/routes.ts builds them from Theo's own files at start, never typed in):
//   routes   rw-seo.js RWSeo.routes   page → [Greek path, English path]
//   docs     rw-seo.js RWSeo.docs     legal doc → [Greek path, English path]; docFile: doc → 'legal' | 'order'
//   enKind, enPlace                   rw-seo.js RWSeo.EN_KIND, EN_PLACE (search pages' English words)
//   cats     { el: [...], en: [...] } blog categories (data/blog.json, data/en/blog.json)
//   art      { el: {slug: [cat, id]}, en: {…} } the articles (an article is the same id in both languages); the
//            categories' pairs (agorastis ↔ buyers) follow from them, as blog.js EN_CAT has them
//   guides   [[slug, slug_en]]        data/guides.json (guide.js: /odigoi/<slug>, /en/guides/<slug_en>)
//   panel    the member pages         /panel/<name>, /en/panel/<name> (robots.txt disallows both)
//
// Addresses (the clean path decides the language; a query is kept where the page reads one):
//   mix /, /en · list /akinita, /en/properties (+ ?page=N, filters as a query) · property /akinito/<id>, /en/property/<id>
//   seo /akinita/<kind>/<place>, /en/properties/<en-kind>/<en-place> · areas, prices, sell, contact, company,
//   black-friday, list-property: rw-seo.js routes · area /areas/<slug>, /en/areas/<slug>
//   blog /blog/ola-ta-arthra, /en/blog/all-news (+ ?page, ?q) · blog?cat /blog/<cat>, /en/blog/<cat> (+ ?page)
//   article /blog/<cat>/<slug>, /en/blog/<cat>/<slug> · legal, order: rw-seo.js docs · guide /odigoi/<slug>, /en/guides/<slug_en>
//   panel pages /panel/<name>, /en/panel/<name>
(function (root) {
  'use strict';
  function make(T) {
    const inv = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [v, k]));
    const kindEl = inv(T.enKind), placeEl = inv(T.enPlace);
    const guideEn = Object.fromEntries((T.guides || []).map(([el, en]) => [en, el]));
    const guideOf = Object.fromEntries((T.guides || []).map(([el, en]) => [el, en]));
    const panel = new Set(T.panel || []);
    // the same article in the other language (by id), and the categories' pairs that follow from it
    const byId = { el: {}, en: {} };
    for (const L of ['el', 'en']) for (const [slug, [, id]] of Object.entries(T.art[L])) byId[L][id] = slug;
    const catTo = { el: {}, en: {} };   // catTo.en[elCat] = enCat, catTo.el[enCat] = elCat
    for (const [slug, [cat, id]] of Object.entries(T.art.el)) {
      const e = byId.en[id];
      if (e) { catTo.en[cat] ??= T.art.en[e][0]; catTo.el[T.art.en[e][0]] ??= cat; }
    }
    const catIn = (c, L) => (T.cats[L].includes(c) ? c : catTo[L][c] || c);
    /** an article slug of either language → [slug, cat] in language L (its own when it has none there) */
    const artIn = (a, L) => {
      if (T.art[L][a]) return [a, T.art[L][a][0]];
      const O = L === 'en' ? 'el' : 'en';
      const other = T.art[O][a];
      if (!other) return null;
      const mine = byId[L][other[1]];
      return mine ? [mine, T.art[L][mine][0]] : [a, other[0]];
    };
    const enc = (s) => encodeURIComponent(s).replace(/%2B/g, '+');   // a «+» in a slug stays a plus (REDIRECTS §3)
    const qs = (q) => { const s = q.toString(); return s ? `?${s}` : ''; };
    const without = (q, ...names) => { const o = new URLSearchParams(q); for (const n of names) o.delete(n); return o; };
    const pageQ = (q) => { const n = Number(q.get('page')); return Number.isInteger(n) && n > 1 ? `?page=${n}` : ''; };

    /** Theo's page `page` (file name without .html) with query `q` in language `lang` → clean path + query, or null. */
    function clean(page, q, lang) {
      q = new URLSearchParams(q);
      const L = q.get('lang') === 'en' || q.get('lang') === 'el' ? q.get('lang') : lang === 'en' ? 'en' : 'el';
      const en = L === 'en';
      q.delete('lang');
      const two = (pair) => (pair ? pair[en ? 1 : 0] : null);
      if (page === 'index' || page === 'mix' || page === '') return (en ? '/en' : '/') + qs(q);
      if (page === 'list') return two(T.routes.list) + qs(q);
      if (page === 'property') { const id = q.get('id'); return /^\d+$/.test(id || '') ? `${en ? '/en/property' : '/akinito'}/${id}${qs(without(q, 'id'))}` : null; }
      if (page === 'area') { const a = q.get('a'); return a ? `${en ? '/en' : ''}/areas/${enc(a)}${qs(without(q, 'a'))}` : null; }
      if (page === 'seo') {
        const k = q.get('k'), p = q.get('p');
        if (!k || !p) return null;
        return (en ? `/en/properties/${enc((T.enKind || {})[k] || k)}/${enc((T.enPlace || {})[p] || p)}` : `/akinita/${enc(k)}/${enc(p)}`) + qs(without(q, 'k', 'p'));
      }
      if (page === 'blog') {
        const c = q.get('cat');
        if (c) return `${en ? '/en' : ''}/blog/${enc(catIn(c, L))}${qs(without(q, 'cat'))}`;
        return two(T.routes.blog) + qs(q);
      }
      if (page === 'article') {
        const a = q.get('a');
        if (!a) return null;
        const x = artIn(a, L);
        return x ? `${en ? '/en' : ''}/blog/${enc(x[1])}/${enc(x[0])}${qs(without(q, 'a'))}` : null;
      }
      if (page === 'legal' || page === 'order') {
        const d = q.get('doc');
        return d && T.docs[d] && T.docFile[d] === page ? two(T.docs[d]) + qs(without(q, 'doc')) : null;
      }
      if (page === 'guide') {
        const g = q.get('g');
        if (!g || !(g in guideOf)) return null;
        return (en ? `/en/guides/${enc(guideOf[g])}` : `/odigoi/${enc(g)}`) + qs(without(q, 'g'));
      }
      if (panel.has(page)) return `${en ? '/en' : ''}/panel/${page}${qs(q)}`;
      if (T.routes[page]) return two(T.routes[page]) + qs(q);
      return null;
    }

    const dec = (s) => { try { return decodeURIComponent(s); } catch { return null; } };
    const routeBy = new Map();   // Greek or English path of a fixed page → [page, lang]
    for (const [page, [el, en]] of Object.entries(T.routes)) { if (page !== 'index') { routeBy.set(el, [page, 'el']); routeBy.set(en, [page, 'en']); } }
    const docBy = new Map();
    for (const [d, [el, en]] of Object.entries(T.docs)) { docBy.set(el, [d, 'el']); docBy.set(en, [d, 'en']); }

    /**
     * A clean path (as requested: percent-encoded or raw UTF-8) and its query → { page, params, lang }, or null.
     * `params` is what Theo's scripts read through RWRoute: the path's own parameters, then the query; lang is 'en'
     * for /en/… addresses and 'el' for Greek ones. Case and slashes are
     * not forgiven here: the middleware 301s those forms first.
     */
    function route(pathname, search) {
      const path = dec(pathname);
      if (path === null) return null;
      const q = new URLSearchParams(search || '');
      const out = (page, own, lang) => {
        const params = new URLSearchParams(own);
        for (const [k, v] of q) if (!params.has(k) && k !== 'lang') params.append(k, v);
        params.set('lang', lang);   // the path decides (plan §4.2): a stored rw-lang never shows English on a Greek address
        return { page, params, lang };
      };
      if (path === '/') return out('mix', {}, 'el');
      if (path === '/en') return out('mix', {}, 'en');
      const fixed = routeBy.get(path);
      if (fixed) return out(fixed[0], {}, fixed[1]);
      const doc = docBy.get(path);
      if (doc) return out(T.docFile[doc[0]], { doc: doc[0] }, doc[1]);
      let m;
      if ((m = /^\/akinito\/(\d+)$/.exec(path))) return out('property', { id: m[1] }, 'el');
      if ((m = /^\/en\/property\/(\d+)$/.exec(path))) return out('property', { id: m[1] }, 'en');
      if ((m = /^\/(en\/)?areas\/([^/]+)$/.exec(path))) return out('area', { a: m[2] }, m[1] ? 'en' : 'el');
      if ((m = /^\/akinita\/([^/]+)\/([^/]+)$/.exec(path))) return out('seo', { k: m[1], p: m[2] }, 'el');
      if ((m = /^\/en\/properties\/([^/]+)\/([^/]+)$/.exec(path))) return out('seo', { k: kindEl[m[1]] || m[1], p: placeEl[m[2]] || m[2] }, 'en');
      if ((m = /^\/(en\/)?blog\/([^/]+)$/.exec(path))) return out('blog', { cat: m[2] }, m[1] ? 'en' : 'el');
      if ((m = /^\/(en\/)?blog\/([^/]+)\/([^/]+)$/.exec(path))) return out('article', { a: m[3] }, m[1] ? 'en' : 'el');
      if ((m = /^\/odigoi\/([^/]+)$/.exec(path))) return out('guide', { g: m[1] }, 'el');
      if ((m = /^\/en\/guides\/([^/]+)$/.exec(path))) return guideEn[m[1]] ? out('guide', { g: guideEn[m[1]] }, 'en') : null;
      if ((m = /^\/(en\/)?panel\/([a-z-]+)$/.exec(path)) && panel.has(m[2])) return out(m[2], {}, m[1] ? 'en' : 'el');
      return null;
    }

    /** The clean path of an article slug in a language (the 301 from a wrong category or the other language's slug). */
    const articlePath = (slug, lang) => clean('article', new URLSearchParams({ a: slug }), lang);

    /**
     * A link of Theo's design as written in a page (`raw`: its href attribute) → its clean address, or null when it
     * is not a link to one of his pages (another host, an asset, mailto:, a page without a clean address).
     * ctx: { origin, page, params, lang, path }: the page the link is on (its design address and its clean path).
     *   '#x'                → <the page's clean path>#x (a <base href="/"> would send it to /#x)
     *   '<last segment>?…'  → i18n.js RWI18n.href() writes the current address's last path segment and query
     *                         (the language switch): the same page with that query
     */
    function href(raw, ctx) {
      if (raw == null) return null;
      const s = String(raw).trim();
      if (!s || /^(mailto:|tel:|javascript:|data:|sms:|whatsapp:)/i.test(s)) return null;
      if (s[0] === '#') return s.length > 1 ? ctx.path + ctx.search + s : null;
      const design = `${ctx.origin}/${ctx.page}.html${qs(without(ctx.params, 'lang'))}`;
      const seg = ctx.path.split('/').pop();
      let u;
      try { u = new URL(s, design); } catch { return null; }
      const home = u.origin === ctx.origin || u.origin === 'https://rewize.com';
      if (!home) return null;
      // a list address of the old site (in his articles: /akinita?page=1&limit=15&order=1&…): its final form, so the
      // link answers without the 301 the server gives it (REDIRECTS additions: limit and order are dropped)
      if (u.searchParams.has('limit') || u.searchParams.has('order')) {
        const r = route(u.pathname, u.search);
        if (r && r.page === 'list') { const c = clean('list', without(r.params, 'lang', 'limit', 'order'), r.lang); return c ? c + u.hash : null; }
      }
      // his other absolute rewize.com links (rw-seo.js ORIGIN, mix.js /akinito/<n>) stay as they are
      if (u.origin !== ctx.origin) return null;
      let page = u.pathname.replace(/^\//, '');
      if (seg && page === seg && !/\.html$/.test(seg) && !s.startsWith('/')) {
        // RWI18n.href(): '<seg>?…' on a clean address = this page, its own parameters kept
        const q = new URLSearchParams(ctx.params);
        q.delete('lang');
        for (const [k, v] of u.searchParams) q.set(k, v);
        const c = clean(ctx.page, q, q.get('lang') || ctx.lang);
        return c ? c + u.hash : null;
      }
      if (page === '') page = 'mix';
      else if (/^[\w-]+\.html$/.test(page)) page = page.replace(/\.html$/, '');
      else return null;   // a clean path already, an asset, data/…
      const c = clean(page, u.searchParams, ctx.lang);
      return c ? c + u.hash : null;
    }

    return { clean, route, href, articlePath };
  }
  root.RWLinks = { make };
})(typeof window !== 'undefined' ? window : globalThis);
