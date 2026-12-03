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
      return gap > 24 ? `${gap} px of empty space under the header (title «${(m.phone.h1?.text ?? '').slice(0, 40)}»)` : null;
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
      const by = {}; for (const t of bad) { const k = `${t.sel} ${t.h}px`; by[k] = (by[k] ?? 0) + 1; }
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
];
