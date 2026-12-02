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
    id: 'P-02', title: 'Phone page title (H1): 28 px; property title 22 px', doc: 'fe-rules-phone P-02 (Sergei 2026-12-02)',
    check: (m, pg) => {
      const want = pg.kind === 'property' ? 22 : 28;
      return m.phone.h1 && m.phone.h1.px !== want ? `H1 ${m.phone.h1.px}px, want ${want}px («${m.phone.h1.text.slice(0, 40)}»)` : null;
    },
  },
  {
    id: 'P-03', title: 'Phone: the title starts at most 24 px under the header', doc: 'fe-rules-phone P-03 (Sergei 2026-12-02 «пустое пространство уменьшить в 2 раза»)',
    // the home (hero photo with the title on it) and the property page (photos first) start differently by design
    applies: (pg) => pg.kind !== 'property' && !HOME(pg.path),
    check: (m) => {
      if (!m.phone.h1) return null;
      const gap = Math.round(m.phone.h1.top - m.phone.headerBottom);
      return gap > 24 || gap < 0 ? `${gap} px from the header to «${m.phone.h1.text.slice(0, 40)}»` : null;
    },
  },
  {
    id: 'P-04', title: 'Phone: breadcrumbs at the end of the page, desktop at the top', doc: 'fe-rules-phone P-04 (Sergei 2026-12-02)',
    check: (m) => {
      const out = [];
      if (m.phone.crumbs.some((c) => !c.inEnd)) out.push('phone: a breadcrumb is not in the end block');
      if (m.desk.crumbs.some((c) => c.inEnd)) out.push('desktop: a breadcrumb is in the phone end block');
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
    id: 'P-07', title: 'Phone tap targets: buttons and fields ≥ 44 px high, list links ≥ 24 px', level: 'open',
    doc: 'fe-rules-phone P-07 (proposed; waits for Sergei — until then reported, not failing)',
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
    check: (m) => {
      const bad = Object.entries(m.desk.sizes).filter(([px]) => !DESK_SIZES.includes(Number(px)) && !EXEMPT_SIZE(m.desk.sizes[px]));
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
