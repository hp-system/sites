// The machine-checkable rules. Each id is the rule's id in ssot (40_frontend/fe-rules-*.md, index fe-rules-index); `doc` names the note.
// `check(m, page)` gets the measurements at both widths (m.phone, m.desk — see measure.mjs) and returns null when the
// page keeps the rule, or a short text saying what is wrong. `applies(page, m)` limits a rule to some pages.
// A rule is never weakened to make a page pass: fix the page, or change the rule in ssot first (with Sergei's word).

// ── X: the same on every device (rules-cross-device) ─────────────────────────────────────────────────────────
// Blocks that differ between widths by LAYOUT, not content: the same controls in another form. Their texts are left
// out of X-01; each entry says what stands in its place on the other width, and who agreed. Adding an entry needs
// Sergei's word, written in rules-cross-device «Allowed layout differences».
export const LAYOUT_ONLY = [
  { sel: '.lbarwrap', on: 'desktop', instead: 'phone: «Filters» button → the filter sheet (.list .tools, dialog.fs)',
    why: 'list filters: a bar on desktop, a sheet on phones', agreed: 'Sergei 2026-11 (filter sheet), D-20261201-SS-1 «only layout adapts»' },
  { sel: '.list .tools', on: 'phone', instead: 'desktop: the filter bar .lbarwrap with the same filters and sort',
    why: 'list filters and sort on phones', agreed: 'as above' },
  { sel: '.search__more--short, .search__more--long, .search__golabel', on: 'both', instead: 'the same button with a shorter or longer label',
    why: 'home search bar: short labels where the row is narrow', agreed: 'D-20261201-SS-1 (labels of one control)' },
  { sel: '.lres__d', on: 'desktop', instead: 'phone: sort in the tool row (.list .tools); no per-page — the pager is enough',
    why: 'list results row: sort and per page on desktop', agreed: 'L1 (sort) Sergei 2026-12-01; per page: Sergei 2026-12-03 (Q4)' },
  { sel: 'main.prop > .bar', on: 'phone', instead: 'desktop: the price box with the request form and the phone number in the header',
    why: 'property action bar (viewing · WhatsApp · Call) — chrome, not content', agreed: 'L4, D-20261201-SS-1 (2026-12-01)' },
  { sel: '.gal__all', on: 'phone', instead: 'desktop: a click on a gallery photo opens the same all-photos window',
    why: 'property page: the button that opens the all-photos grid on touch screens', agreed: 'Sergei 2026-12-03 (Q4 in rules-phone §18)' },
];
export const LAYOUT_SELECTORS = LAYOUT_ONLY.map((l) => l.sel);

// only words and numbers are content: a separator glyph (› · |) or an arrow differs by layout and says nothing
const diff = (a, b) => a.filter((t) => /[\p{L}\p{N}]/u.test(t) && !b.includes(t));

const PHONE_SIZES = [13, 17, 22, 28];
const DESK_SIZES = [13, 17, 22, 28, 35, 44, 56];
// a size outside the tokens that a rule allows, by the element it was measured on (sample text «… @ tag.class»)
const EXEMPT = [
  /@ span\.cx__pw$/,   // Construction: the one word sized to its neighbours (canon-exception in the CSS, desktop)
];
const EXEMPT_SIZE = (sample) => EXEMPT.some((r) => r.test(sample));
// desktop only: the home line «One signature from you» is fitted to the width (Sergei 2026-12-03, Q6 in rules-phone §18)
const DESK_EXEMPT = (sample, path) => HOME(path) && /@ p\.t-h2$/.test(sample);
const LOGIN = (path) => /^\/(?:(?:en|ru|de|tr|he|bg|ro|sr)\/)?login\/?$/.test(path);
// an indexable page: its canonical is itself (a page in a language without its own text points at the original)
const selfCanonM = (pg, m) => { const c = m.desk.seo.canonical[0]; try { return !!c && (decodeURI(new URL(c).pathname).replace(/\/$/, '') || '/') === (decodeURI(pg.path).replace(/\/$/, '') || '/'); } catch { return false; } };
const HOME = (path) => /^\/(en|ru|de|tr|he|bg|ro|sr)?$/.test(path);
const CONTROL = (sel) => /^(button|input|select|summary|textarea)\b/.test(sel) || /\.(btn|btnw)\b/.test(sel);

export const RULES = [
  {
    id: 'X-01', title: 'Same content on phone and desktop', doc: 'fe-rules-cross-device X-01 (D-20261201-SS-1)',
    check: (m) => {
      const ph = diff(m.phone.texts, m.desk.texts);
      const dk = diff(m.desk.texts, m.phone.texts);
      if (!ph.length && !dk.length) return null;
      const q = (l) => l.slice(0, 6).map((t) => `«${t.slice(0, 50)}»`).join(', ') + (l.length > 6 ? ` +${l.length - 6}` : '');
      return [dk.length && `desktop only: ${q(dk)}`, ph.length && `phone only: ${q(ph)}`].filter(Boolean).join(' · ');
    },
  },
  {
    id: 'X-02', title: 'No sideways scroll', doc: 'fe-rules-cross-device X-02',
    check: (m) => {
      const b = [['phone', m.phone], ['desktop', m.desk]].filter(([, x]) => x.scrollW > x.w + 1);
      return b.length ? b.map(([n, x]) => `${n}: page ${x.scrollW} px wide in a ${x.w} px window`).join(' · ') : null;
    },
  },
  {
    id: 'X-03', title: 'No visible text under 13 px', doc: 'fe-rules-cross-device X-03 (type canon, smallest token 13)',
    check: (m) => {
      const b = [['phone', m.phone], ['desktop', m.desk]].filter(([, x]) => x.smallCount);
      return b.length ? b.map(([n, x]) => `${n}: ${x.smallCount} × e.g. ${x.small.slice(0, 2).map((s) => `«${s.text}» ${s.px}px ${s.sel}`).join(', ')}`).join(' · ') : null;
    },
  },
  {
    id: 'X-04', title: 'No words glued together (a block without its layout)', doc: 'fe-rules-cross-device X-04',
    check: (m) => {
      const b = [['phone', m.phone], ['desktop', m.desk]].filter(([, x]) => x.glued.length);
      return b.length ? b.map(([n, x]) => `${n}: ${x.glued.slice(0, 3).map((g) => `«${g.replace('|', '⟂')}»`).join(', ')}`).join(' · ') : null;
    },
  },
  // ── P: phones (rules-phone) — measured at 390 × 844, touch ─────────────────────────────────────────────────
  {
    id: 'P-01', title: 'Phone type sizes only 13 / 17 / 22 / 28 px', doc: 'fe-rules-phone P-01 (tokens.css under 760 px)',
    check: (m) => {
      const bad = Object.entries(m.phone.sizes).filter(([px]) => !PHONE_SIZES.includes(Number(px)) && !EXEMPT_SIZE(m.phone.sizes[px]));
      return bad.length ? bad.map(([px, ex]) => `${px}px «${ex}»`).join(' · ') : null;
    },
  },
  {
    id: 'P-02', title: 'Phone page title (H1): 28 px; property and sign-in title 22 px', doc: 'fe-rules-phone P-02 (Sergei 2026-12-02; sign-in 22 px: 2026-12-03, Q7)',
    check: (m, pg) => {
      const want = pg.kind === 'property' || LOGIN(pg.path) ? 22 : 28;
      return m.phone.h1 && m.phone.h1.px !== want ? `H1 ${m.phone.h1.px}px, want ${want}px («${m.phone.h1.text.slice(0, 40)}»)` : null;
    },
  },
  {
    id: 'P-03', title: 'Phone: at most 24 px of empty space under the header', doc: 'fe-rules-phone P-03 (Sergei 2026-12-02 «над заголовками пустое пространство … уменьшить в 2 раза»)',
    // measured to the first thing the page shows (its label, title, photo); the home's hero photo and the property's
    // photos start right under the header by design, so they pass by the same measure
    check: (m) => {
      if (m.phone.firstTop == null) return null;
      const gap = Math.round(m.phone.firstTop - m.phone.headerBottom);
      return gap > 24 ? `${gap} px of empty space under the header; first shown: ${m.phone.firstWhat}` : null;
    },
  },
  {
    id: 'P-04', title: 'Phone: breadcrumbs at the end of the page, desktop at the top', doc: 'fe-rules-phone P-04 (Sergei 2026-12-02)',
    check: (m) => {
      const out = [];
      if (m.phone.crumbs.some((c) => !c.inEnd)) out.push('phone: a breadcrumb is not in the end block');
      // desktop may repeat the breadcrumb above the footer (the «dir» bar of the mockup) — but never only there
      if (m.desk.crumbs.length && m.desk.crumbs.every((c) => c.inEnd)) out.push('desktop: the breadcrumb is only at the end');
      if (m.phone.crumbs.length && !m.desk.crumbs.length) out.push('phone has a breadcrumb, desktop has none');
      if (m.desk.crumbs.length && !m.phone.crumbs.length) out.push('desktop has a breadcrumb, phone has none');
      return out.length ? out.join(' · ') : null;
    },
  },
  {
    id: 'P-05', title: 'Phone: no carousel arrows or dashes (swipe)', doc: 'fe-rules-phone P-05 (Sergei 2026-12-01)',
    check: (m) => (m.phone.railCtl ? `${m.phone.railCtl} carousel controls shown` : null),
  },
  {
    id: 'P-06', title: 'Phone header: mark, name/door and menu only', doc: 'fe-rules-phone P-06 (Sergei 2026-11-30, 2026-12-01)',
    check: (m) => (m.phone.hdr.length ? `header shows ${m.phone.hdr.join(', ')}` : null),
  },
  {
    id: 'P-07', title: 'Phone tap targets: buttons and fields ≥ 44 px high, list links ≥ 24 px',
    doc: 'fe-rules-phone P-07 (Sergei 2026-12-03, Q1)',
    check: (m) => {
      const bad = m.phone.taps.filter((t) => (CONTROL(t.sel) ? t.h < 44 : t.h < 24));
      if (!bad.length) return null;
      const by = {}; for (const t of bad) { const k = `${t.sel} ${t.h}px in ${t.in}`; by[k] = (by[k] ?? 0) + 1; }
      return Object.entries(by).slice(0, 6).map(([k, n]) => `${k} ×${n}`).join(' · ');
    },
  },
  // ── D: desktop (rules-desktop) — measured at 1280 × 800 ──────────────────────────────────────────────────────
  {
    id: 'D-01', title: 'Desktop type sizes only the 7 tokens', doc: 'fe-rules-index (desktop rulebook to write) D-01 (tokens.css from 760 px)',
    check: (m, pg) => {
      const bad = Object.entries(m.desk.sizes).filter(([px]) => !DESK_SIZES.includes(Number(px)) && !EXEMPT_SIZE(m.desk.sizes[px]) && !DESK_EXEMPT(m.desk.sizes[px], pg.path));
      return bad.length ? bad.map(([px, ex]) => `${px}px «${ex}»`).join(' · ') : null;
    },
  },
  // ── S: SEO (rules-seo) ──────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'S-01', title: 'Exactly one H1', doc: 'fe-rules-index (SEO rulebook to write) S-01',
    check: (m) => (m.desk.h1Count === 1 ? null : `${m.desk.h1Count} H1 in the page`),
  },
  {
    id: 'S-02', title: 'No visible colon in H1–H3', doc: 'fe-rules-index (SEO rulebook to write) S-02 (Sergei 2026-12-02)',
    check: (m) => {
      const b = [...m.desk.headings, ...m.phone.headings].filter((h) => /:\s/.test(h.text) || /:$/.test(h.text)).map((h) => `${h.tag} «${h.text.slice(0, 60)}»`);
      return b.length ? [...new Set(b)].slice(0, 4).join(' · ') : null;
    },
  },

  {
    id: 'S-03', title: 'One title, set, at most 60 characters (indexable pages; property pages: one title only)', doc: 'fe-rules-seo S-03 (George rule 6; Sergei 2026-12-03: the twin note stays even past 60)',
    applies: (pg, m) => selfCanonM(pg, m),
    check: (m, pg) => {
      const t = m.desk.seo.title ?? ''; const n = [...t].length;
      if (m.desk.seo.titles !== 1 || !t.trim()) return `${m.desk.seo.titles} title tag(s), «${t}»`;
      if (n <= 60) return null;
      // A property title is George's pattern word for word (61–63 in bg/ro/tr with a long municipality), plus
      // « · <feature>» when another home shares its type, municipality and m² (#254). Sergei 2026-12-03: the note stays.
      if (pg?.kind === 'property') return null;
      return `${n} characters: «${t}»`;
    },
  },
  {
    id: 'S-04', title: 'One meta description, 70–160 characters (indexable pages)', doc: 'fe-rules-seo S-04 (George rule 7: 130–155 on spec pages; Q2 closed by Sergei 2026-12-07: 70–160 everywhere, an error)',
    applies: (pg, m) => selfCanonM(pg, m),
    check: (m) => {
      const d = m.desk.seo.desc ?? ''; const n = [...d].length;
      if (m.desk.seo.descs !== 1 || !d.trim()) return `${m.desk.seo.descs} description tag(s)`;
      return n < 70 || n > 160 ? `${n} characters: «${d.slice(0, 80)}»` : null;
    },
  },
  {
    id: 'S-05', title: 'One canonical, on the site\'s own host', doc: 'fe-rules-seo S-05 (George rules 2, 4)',
    check: (m) => {
      const c = m.desk.seo.canonical;
      if (c.length !== 1) return `${c.length} canonical links`;
      return /^https:\/\/www\.halkidikiproperties\.com(\/|$)/.test(c[0]) ? null : `canonical ${c[0]}`;
    },
  },
  {
    id: 'S-06', title: 'hreflang: the page itself and x-default are listed', doc: 'fe-rules-seo S-06 (George rule 5; Google)',
    // a page shown in a language without its own text (English fallback) points its canonical at the original and is
    // left out of the cluster on purpose (fe-seo-layer, B-16)
    applies: (pg, m) => { const c = m.desk.seo.canonical[0]; try { return c && (decodeURI(new URL(c).pathname).replace(/\/$/, '') || '/') === (decodeURI(pg.path).replace(/\/$/, '') || '/'); } catch { return false; } },
    check: (m, pg) => {
      const h = m.desk.seo.hreflang; const out = [];
      if (!h['x-default']) out.push('no x-default');
      if (!Object.keys(h).length) return 'no hreflang';
      const own = h[pg.lang] && decodeURI(new URL(h[pg.lang]).pathname);
      const canon = m.desk.seo.canonical[0] && decodeURI(new URL(m.desk.seo.canonical[0]).pathname);
      if (!h[pg.lang]) out.push(`its own language (${pg.lang}) is not listed`);
      else if (own !== canon) out.push(`${pg.lang} → ${own}, canonical ${canon}`);
      return out.length ? out.join(' · ') : null;
    },
  },
  {
    id: 'S-07', title: 'html lang is the page\'s language; Hebrew right to left', doc: 'fe-rules-seo S-07 (George rule 5)',
    check: (m, pg) => {
      const s = m.desk.seo; const out = [];
      if (s.lang !== pg.lang) out.push(`lang="${s.lang}"`);
      if ((pg.lang === 'he') !== (s.dir === 'rtl')) out.push(`dir="${s.dir}"`);
      return out.length ? out.join(' · ') : null;
    },
  },
  {
    id: 'S-08', title: 'Preview is never indexed (robots noindex on every page)', doc: 'fe-rules-seo S-08 (fe-seo-layer, trap T-A01)',
    applies: (pg, m) => m.preview,
    check: (m) => (/noindex/.test(m.desk.seo.robots ?? '') ? null : `robots «${m.desk.seo.robots}»`),
  },
  {
    id: 'S-09', title: 'Open Graph: title, description, image, locale of the language', doc: 'fe-rules-seo S-09 (George rule 21)',
    check: (m, pg) => {
      const o = m.desk.seo.og; const out = [];
      const LOC = { el: 'el_GR', en: 'en_GB', de: 'de_DE', sr: 'sr_RS', bg: 'bg_BG', ro: 'ro_RO', ru: 'ru_RU', tr: 'tr_TR', he: 'he_IL' };
      for (const k of ['title', 'description', 'image']) if (!o[k]) out.push(`no og:${k}`);
      if (o.locale !== LOC[pg.lang]) out.push(`og:locale ${o.locale}`);
      if (!m.desk.seo.twitter) out.push('no twitter:card');
      return out.length ? out.join(' · ') : null;
    },
  },
  {
    id: 'S-10', title: 'Structured data parses; a breadcrumb has BreadcrumbList', doc: 'fe-rules-seo S-10 (George rule 11; Google)',
    check: (m) => {
      const s = m.desk.seo; const out = [];
      if (s.ldError) out.push(`${s.ldError} JSON-LD block(s) do not parse`);
      if (m.desk.crumbs.length && !s.ldTypes.includes('BreadcrumbList')) out.push('breadcrumb shown, no BreadcrumbList');
      return out.length ? out.join(' · ') : null;
    },
  },
  {
    id: 'S-11', title: 'No coordinates in the text or the markup', doc: 'fe-rules-seo S-11 (R-006, George rule 12)',
    check: (m) => {
      const s = m.desk.seo; const out = [];
      if (s.ldGeo) out.push('geo / latitude / longitude in JSON-LD');
      if (s.coords.length) out.push(`coordinate-like numbers: ${s.coords.join(', ')}`);
      return out.length ? out.join(' · ') : null;
    },
  },
  {
    id: 'S-12', title: 'Every image has an alt attribute', doc: 'fe-rules-seo S-12 (George rule 14; Google)',
    check: (m) => (m.desk.seo.imgNoAlt.length ? `${m.desk.seo.imgNoAlt.length}+ without alt: ${m.desk.seo.imgNoAlt.join(', ')}` : null),
  },
  {
    id: 'S-13', title: 'Links are real <a href> (no javascript:)', doc: 'fe-rules-seo S-13 (Google)',
    check: (m) => (m.desk.seo.jsLinks ? `${m.desk.seo.jsLinks} javascript: link(s)` : null),
  },
  {
    id: 'S-16', title: 'No property counts in title, description or H1', doc: 'fe-rules-seo S-16 (George rule 13, R-010)',
    check: (m) => {
      const s = m.desk.seo;
      const re = /\b\d{2,}\s+(properties|listings|homes|villas|ακίνητα|объект\S*|недвижимост\S*|immobilien|emlak|имот\S*|proprietăți|nekretnin\S*|נכסים)\b/i;
      const hit = [s.title, s.desc, s.h1Text].find((x) => re.test(x ?? ''));
      return hit ? `«${hit.slice(0, 80)}»` : null;
    },
  },
];

// ── rules over the whole crawl (each page against the others) ───────────────────────────────────────────────
// `pages` = [{ pg, seo }] of every page checked; returns [{ path, detail }].
const pathOf = (u) => { try { return decodeURI(new URL(u).pathname).replace(/\/$/, '') || '/'; } catch { return u; } };
const selfCanon = ({ pg, seo }) => seo.canonical.length === 1 && pathOf(seo.canonical[0]) === (decodeURI(pg.path).replace(/\/$/, '') || '/');
export const SITE_RULES = [
  {
    id: 'S-06r', title: 'hreflang is returned: every language a page names names it back', doc: 'fe-rules-seo S-06 (Google: a cluster that is not reciprocal is dropped)',
    check: (pages) => {
      const by = new Map(pages.map((x) => [decodeURI(x.pg.path).replace(/\/$/, '') || '/', x]));
      const out = [];
      for (const x of pages) {
        if (!selfCanon(x)) continue;
        const me = decodeURI(x.pg.path).replace(/\/$/, '') || '/';
        for (const [l, u] of Object.entries(x.seo.hreflang)) {
          if (l === 'x-default') continue;
          const other = by.get(pathOf(u));
          if (!other || other === x) continue;   // not in the crawl, or itself
          const back = Object.values(other.seo.hreflang).map(pathOf);
          if (!back.includes(me)) out.push({ path: x.pg.path, detail: `${l} → ${pathOf(u)} does not list this page back` });
        }
      }
      return out;
    },
  },
  {
    id: 'S-14', title: 'Each title is unique (indexable pages)', doc: 'fe-rules-seo S-14 (George rule 6)',
    check: (pages) => dupes(pages, (x) => x.seo.title, 'title'),
  },
  {
    id: 'S-15', title: 'Each meta description is unique (indexable pages)', doc: 'fe-rules-seo S-15 (George rule 7)',
    check: (pages) => dupes(pages, (x) => x.seo.desc, 'description'),
  },
];
function dupes(pages, key, what) {
  const seen = new Map();
  // within one language: the same page in two languages may share a text the CRM has in one language only
  for (const x of pages.filter(selfCanon)) { const k = x.pg.lang + '|' + (key(x) ?? '').trim(); if (k.endsWith('|')) continue; (seen.get(k) ?? seen.set(k, []).get(k)).push(x.pg.path); }
  return [...seen.values()].filter((l) => l.length > 1).map((l) => ({ path: l[0], detail: `same ${what} on ${l.length} pages: ${l.slice(1, 4).join(', ')}${l.length > 4 ? ' …' : ''}` }));
}
