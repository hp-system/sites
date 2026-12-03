// What a rule check reads from one page at one width: runs inside the browser (page.evaluate), returns plain data.
// Kept in one function so every page is measured the same way at 390 px and at 1280 px.

/* eslint-disable no-undef */
export function measure(layoutOnly = []) {
  // entry animations (a title rising 14 px …) are run to their end: the page is measured as it rests
  for (const an of document.getAnimations()) { try { if (an.effect?.getTiming().iterations !== Infinity) an.finish(); } catch { /* ignore */ } }
  const LAYOUT = layoutOnly.join(', ');
  // «on the page» = displayed, or inside a block that one tap opens on that width: a tab panel (desktop tabs,
  // phone cards), a closed <details>. A popup or the menu is not page content and is left out below.
  const OPENABLE = '[role=tabpanel], details';
  const vis = (el) => {
    const op = el.closest(OPENABLE);
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      // inside a closed tab panel or <details> only display:none of its own parts counts (visibility is inherited
      // from the closed panel); the panel itself and the rest of the page above it are checked as usual
      const inside = op && op.contains(e);
      if (inside && e === op) continue;
      if (cs.display === 'none') return false;
      if (!inside && (cs.visibility === 'hidden' || cs.visibility === 'collapse')) return false;
    }
    return true;
  };
  // page content = <main> and the footer; the header, the menu panel, dialogs and the cookie banner are chrome
  const CHROME = 'header.site-header, .mm, [data-mm], dialog, .ck, .cookie, [role=dialog]';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg', 'SVG']);
  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  // 1. visible text: every text node whose element chain is displayed (text inside a closed <details> counts —
  //    it is on the page, one tap away, the same as a collapsed block on desktop)
  const texts = new Set();
  const small = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement;
      if (!p || SKIP.has(p.tagName) || p.closest('svg,script,style,noscript,template')) return NodeFilter.FILTER_REJECT;
      return norm(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const visCache = new Map();
  const isVis = (el) => { if (!visCache.has(el)) visCache.set(el, vis(el)); return visCache.get(el); };
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!isVis(el)) continue;
    const t = norm(n.nodeValue);
    if (el.closest('main, footer') && !el.closest(CHROME) && !(LAYOUT && el.closest(LAYOUT))) texts.add(t);   // content; the size rule below covers everything
    const r = el.getBoundingClientRect();
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const srOnly = r.width <= 1 && r.height <= 1;
    if (!srOnly && fs < 13 && /[\p{L}\p{N}]/u.test(t)) small.push({ text: t.slice(0, 60), px: fs, sel: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/)[0] : '') });
  }

  // 2. headings: level, visible text (sr-only spans left out), font size, position
  const visibleText = (el) => {
    let out = '';
    el.childNodes.forEach((c) => {
      if (c.nodeType === 3) out += c.nodeValue;
      else if (c.nodeType === 1) {
        const r = c.getBoundingClientRect();
        if (getComputedStyle(c).display === 'none' || (r.width <= 1 && r.height <= 1)) return;
        out += c.tagName === 'BR' ? ' ' : visibleText(c);
      }
    });
    return out;
  };
  const headings = [...document.querySelectorAll('h1,h2,h3')].filter(isVis).map((h) => {
    const r = h.getBoundingClientRect();
    return { tag: h.tagName.toLowerCase(), text: norm(visibleText(h)).slice(0, 140), px: parseFloat(getComputedStyle(h).fontSize),
             top: r.top + scrollY, cls: typeof h.className === 'string' ? h.className : '' };
  });

  // 3. the top of the page: header bottom → first H1
  const header = document.querySelector('header.site-header');
  const hb = header ? header.getBoundingClientRect().bottom + scrollY : 0;
  const h1 = headings.find((h) => h.tag === 'h1');
  // the first thing the page shows under the header (text, photo or icon) — the empty space above it is P-03's measure
  let firstTop = null, firstWhat = '';
  // the whole page under the header, not only <main>: the home's hero photo stands before <main>
  const mainEl = document.body;
  if (mainEl) {
    const tw = document.createTreeWalker(mainEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let seen = 0;
    for (let n = tw.nextNode(); n && seen < 600; n = tw.nextNode()) {
      const el = n.nodeType === 3 ? n.parentElement : n;
      // text, a picture, or a block painted with a photo (CSS background)
      const shows = n.nodeType === 3 ? /\S/.test(n.textContent)
        : /^(IMG|SVG|PICTURE|VIDEO|svg|BUTTON|INPUT|SELECT)$/.test(n.tagName) || n.matches('.btn, .btnw') || (n.childElementCount < 40 && getComputedStyle(n).backgroundImage.startsWith('url('));
      if (!shows) continue;
      if (!isVis(el) || el.closest(`.sr-only, .m-crumbs, script, style, noscript, footer, ${CHROME}`)) continue;
      const r = n.nodeType === 3 ? (() => { const rg = document.createRange(); rg.selectNodeContents(n); return rg.getBoundingClientRect(); })() : n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      seen++;
      // a text's top from CSS, not from the glyphs: the line box top + half the leading. The font's own ascent differs
      // between Windows and Linux for the same file, so a glyph box would give another number in CI.
      let top = r.top + scrollY;
      if (n.nodeType === 3) {
        const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize);
        const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
        const rects = (() => { const rg = document.createRange(); rg.selectNodeContents(n); return [...rg.getClientRects()]; })();
        const line = rects[0] ?? r;
        top = line.top + (line.height - lh) / 2 + (lh - fs) / 2 + scrollY;
      }
      if (firstTop === null || top < firstTop) { firstTop = top; firstWhat = (n.nodeType === 3 ? `«${norm(n.textContent).slice(0, 24)}» in ` : '') + el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/)[0] : ''); }
    }
  }

  // 4. breadcrumbs: where they stand (in the phone's end block or at the top)
  const crumbs = [...document.querySelectorAll('nav.crumb, nav.gp__crumb, .m-crumbs > nav')].filter(isVis).map((n) => ({
    inEnd: !!n.closest('.m-crumbs, .crumb--foot, .pcrumb-foot'), top: n.getBoundingClientRect().top + scrollY,
  }));
  const main = document.querySelector('main');
  const mainBottom = main ? main.getBoundingClientRect().bottom + scrollY : 0;

  // 5. words glued together: two neighbouring elements whose texts touch with no space and both are letters at the
  //    seam («We loveWe love our country») — what an unstyled block looks like when its layout CSS does not apply
  const glued = [];
  // the rendered edge glyphs of an element: its last / first visible letter, measured with a Range
  const edgeRect = (el, last) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.trim() && isVis(n.parentElement)) nodes.push(n);
    const n = last ? nodes.at(-1) : nodes[0];
    if (!n) return null;
    const v = n.nodeValue; const k = last ? v.search(/\S\s*$/) : v.search(/\S/);
    if (k < 0 || !/\p{L}/u.test(v[k])) return null;
    const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 1);
    const b = r.getBoundingClientRect();
    return b.width ? b : null;
  };
  for (const el of document.querySelectorAll('main *, footer *')) {
    const nx = el.nextElementSibling;
    if (!nx || el.nextSibling !== nx || !isVis(el) || !isVis(nx) || el.closest(CHROME)) continue;   // no text/space between them
    const a = edgeRect(el, true), b = edgeRect(nx, false);
    if (!a || !b) continue;
    const sameLine = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;
    const gap = b.left - a.right;
    if (sameLine && gap > -1 && gap < 1.5) {
      glued.push(`${norm(el.textContent).slice(-25)}|${norm(nx.textContent).slice(0, 25)}`);
      if (glued.length >= 10) break;
    }
  }

  // 6. type sizes in use: every visible text's computed size (rounded), one sample each
  const sizes = {};
  for (const el of visCache.keys()) {
    if (!visCache.get(el) || el.closest('.sr-only')) continue;
    // only elements that hold text of their own (the cache also holds pictures and fields seen by other checks)
    if (![...el.childNodes].some((n) => n.nodeType === 3 && /\S/.test(n.textContent))) continue;
    const r = el.getBoundingClientRect(); if (r.width <= 1 && r.height <= 1) continue;
    const px = Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10;
    if (!sizes[px]) sizes[px] = `${norm(el.textContent).slice(0, 40)} @ ${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/).filter((c) => !c.startsWith('astro'))[0] : ''}`;
  }

  // 7. tap targets: links, buttons and fields a finger uses (a link inside running text is exempt, as in WCAG 2.5.8)
  const taps = [];
  for (const el of document.querySelectorAll('a[href], button, summary, input:not([type=hidden]), select, textarea, [role=button], [role=tab]')) {
    if (!isVis(el) || el.closest(CHROME + ', .sr-only') && !el.closest('header.site-header')) continue;
    let r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || el.closest('[inert]')) continue;
    // an inline element: its line height plus its own padding — the glyph box (the browser's rect) takes the font's
    // ascent, which differs between Windows and Linux for the same font file
    { const ics = getComputedStyle(el);
      if (ics.display === 'inline') { const fs = parseFloat(ics.fontSize); const lh = ics.lineHeight === 'normal' ? fs * 1.2 : parseFloat(ics.lineHeight);
        r = { width: r.width, height: lh + parseFloat(ics.paddingTop) + parseFloat(ics.paddingBottom) }; } }
    // the area a finger can hit, not only the element's own box: a field inside its <label> (a tap on the label
    // focuses it), and a «stretched» link or button whose ::after (absolute, inset 0) covers its positioned block
    const lab = el.matches('input, select, textarea') ? el.closest('label') : null;
    const af = getComputedStyle(el, '::after');
    const stretched = af.content !== 'none' && af.position === 'absolute' && /px$/.test(af.top) && /px$/.test(af.bottom);
    const own = getComputedStyle(el).position !== 'static';
    const cb = stretched && !own && af.top === '0px' && af.bottom === '0px' ? el.offsetParent : null;
    for (const big of [lab, cb]) { if (!big) continue; const br = big.getBoundingClientRect(); if (br.height > r.height) r = br; }
    // ::after placed around the element itself (inset: -11px …): the hit area is the element plus that margin
    if (stretched && own) { const h = r.height - parseFloat(af.top) - parseFloat(af.bottom); if (h > r.height) r = { width: r.width, height: h }; }
    // a link inside running text is exempt (rules-phone P-07): inline, and its parent has words of its own beside it
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline'
      && (el.closest('p, td, .desc') || [...el.parentElement.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent)))) continue;
    const cs = getComputedStyle(el); if (cs.pointerEvents === 'none' || cs.opacity === '0') continue;
    taps.push({ w: Math.round(r.width), h: Math.round(r.height), text: norm(el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').slice(0, 30),
      sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/).filter((c) => !c.startsWith('astro'))[0] : ''),
      // where it sits: the nearest two ancestors that have a class (to find the block in the code)
      in: (() => { const out = []; for (let a = el.parentElement; a && out.length < 2; a = a.parentElement) { const c = typeof a.className === 'string' ? a.className.split(/\s+/).filter((x) => x && !x.startsWith('astro'))[0] : ''; if (c) out.push(a.tagName.toLowerCase() + '.' + c); } return out.join(' < '); })() });
  }

  // 8. carousel controls shown (dashes / arrows) — phones swipe instead
  const railCtl = [...document.querySelectorAll('.h-dash, .k-dash, .ir-dash, .rdash, .ra')].filter(isVis).length;
  // 9. header contents shown
  const hdr = header ? [...header.querySelectorAll('.navlinks, .tel, .acct, .hlogin, .langslot')].filter(isVis).map((e) => e.className.split(/\s+/)[0]) : [];

  // 10. SEO: what the head says, the structured data, images, links (rules-seo S-…)
  const metaC = (sel) => document.head.querySelector(sel)?.getAttribute('content') ?? null;
  const ld = []; let ldError = 0;
  for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { const j = JSON.parse(sc.textContent); for (const x of [].concat(j)) ld.push(...(x['@graph'] ?? [x])); } catch { ldError++; }
  }
  const ldRaw = [...document.querySelectorAll('script[type="application/ld+json"]')].map((x) => x.textContent).join('\n');
  const imgs = [...document.querySelectorAll('main img, footer img')];
  const bodyText = (document.querySelector('main')?.innerText ?? '');
  const seo = {
    title: document.title, titles: document.querySelectorAll('head title').length,
    desc: metaC('meta[name="description"]'), descs: document.head.querySelectorAll('meta[name="description"]').length,
    robots: metaC('meta[name="robots"]'),
    canonical: [...document.head.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute('href')),
    hreflang: Object.fromEntries([...document.head.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')])),
    lang: document.documentElement.getAttribute('lang'), dir: document.documentElement.getAttribute('dir'),
    og: { title: metaC('meta[property="og:title"]'), description: metaC('meta[property="og:description"]'), image: metaC('meta[property="og:image"]'),
          url: metaC('meta[property="og:url"]'), locale: metaC('meta[property="og:locale"]'), type: metaC('meta[property="og:type"]') },
    twitter: metaC('meta[name="twitter:card"]'),
    ldTypes: [...new Set(ld.flatMap((x) => [].concat(x?.['@type'] ?? [])))], ldError,
    ldGeo: /"(latitude|longitude|geo)"\s*:/.test(ldRaw),
    imgNoAlt: imgs.filter((i) => !i.hasAttribute('alt')).map((i) => (i.getAttribute('src') ?? '').slice(-50)).slice(0, 5),
    jsLinks: [...document.querySelectorAll('a[href^="javascript:" i]')].length,
    coords: (bodyText.replace(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g, '').match(/(?<![\d.,])\d{1,3}\.\d{4,}(?![\d.])/g) ?? []).slice(0, 3),
    h1Text: norm(document.querySelector('h1')?.innerText ?? ''),
  };

  return {
    seo,
    sizes, taps, railCtl, hdr,
    glued,
    w: innerWidth,
    scrollW: document.documentElement.scrollWidth,
    texts: [...texts],
    small: small.slice(0, 20), smallCount: small.length,
    headings, headerBottom: hb, firstTop, firstWhat, h1: h1 ?? null, h1Count: document.querySelectorAll('h1').length,
    crumbs, mainBottom,
    lang: document.documentElement.lang, dir: document.documentElement.dir,
  };
}
