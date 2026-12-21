// Headless SEO render audit with a score per page template (sites#564; D-20261221-SS-1 §5.8).
// Port of Theo's tools/seo-audit/audit.mjs (ReWize-new-site 6f43767) and his per-template score
// (docs/SEO-AUDIT-2026-12.md §3.1: technical 40, on-page 35, content 25). Analysis and what HP adopts:
// ssot readiness-20261221-theo-seo-for-hp §4.
//
// For each URL it reads the raw HTML (what AI crawlers get) and the rendered DOM in a local Chrome/Edge
// (what Google gets after JS), side by side, at 390×844 (phone) and 1280×800 (desktop).
//
// Usage (from apps/hp):
//   node scripts/render-audit.mjs --base http://127.0.0.1:4396 --mode production --out audit-out
//   node scripts/render-audit.mjs --base https://hp.rewize.app --max 150 --out audit-out
//   pnpm audit:render -- --base … --out …
// Options:
//   --base URL       site to audit (required)
//   --out DIR        where render-audit.json and render-audit.md go (default ./render-audit-out)
//   --mode M         production | preview (default: production only when the base is the public origin).
//                    production: noindex on a sitemap URL is a hard failure; preview: noindex is expected.
//   --forwarded-host H   send x-forwarded-host (a local server in production mode wants www.halkidikiproperties.com)
//   --source S       registry | sitemap | both (default both). Registry = src/data/page-registry.json +
//                    page-urls.snapshot.json (every page × language); sitemap = /sitemap.xml when it answers 200.
//   --langs a,b      languages (default el,en,bg,sr,de,ro,tr,he,ru)
//   --props N        property pages in the sample (default 18)
//   --max N          at most N URLs, picked round-robin across templates and languages
//   --rps R          document requests per second (default 1; the browser's own sub-requests are not counted,
//                    each context keeps its HTTP cache so CSS/JS/fonts load once)
//   --no-desktop     skip the 1280 px pass (LCP/CLS at 390 only)
// Browser: CHROME_PATH, else a local Chrome or Edge from the usual install paths (Windows, macOS, Linux).
// Exit 1 only on hard failures: a 5xx, a 200 page without an H1, or noindex on a sitemap URL in production mode.
// Not in `pnpm test`: it needs a browser and a running site.
//
// HP's rules win over Theo's (readiness §2 «Conflicts»): no neighbourhood in titles (R-006: municipality only,
// so it is never asked for), no counts in H1s (R-010: a count is a finding), and George's spec texts (P01–P21,
// src/content/seo) are fixed: when a spec title/meta breaks a length rule it is reported as «spec», not lost points.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { wantTitle } from './seo-check-lib.mjs';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const flag = (k) => argv.includes(`--${k}`);

const BASE = (arg('base', '') || '').replace(/\/$/, '');
if (!BASE) { console.error('usage: node scripts/render-audit.mjs --base <url> [--out dir] [--mode production|preview] [--max N]'); process.exit(2); }
const PUBLIC = 'https://www.halkidikiproperties.com';
const MODE = arg('mode', BASE === PUBLIC ? 'production' : 'preview');
const FWD = arg('forwarded-host', '');
const OUT = arg('out', 'render-audit-out');
const SOURCE = arg('source', 'both');
const ALL_LANGS = ['el', 'en', 'bg', 'sr', 'de', 'ro', 'tr', 'he', 'ru'];
const LANGS = arg('langs', ALL_LANGS.join(',')).split(',').filter((l) => ALL_LANGS.includes(l));
const PROPS = Number(arg('props', 18));
const MAX = Number(arg('max', Infinity));
const RPS = Number(arg('rps', 1));
const DESKTOP = !flag('no-desktop');
const UA = 'hp-seo-render-audit';
const TEMPLATES = ['home', 'list', 'facet', 'property', 'guide', 'article', 'info'];

// ── throttle: one document request per 1/RPS seconds, across raw fetches and page loads ──
let nextAt = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gate() { const now = Date.now(); const wait = Math.max(0, nextAt - now); nextAt = Math.max(now, nextAt) + 1000 / RPS; if (wait) await sleep(wait); }
const headers = { 'user-agent': UA, ...(FWD ? { 'x-forwarded-host': FWD } : {}) };
const dec = (u) => { try { return decodeURI(u); } catch { return u; } };
const len = (s) => [...(s ?? '')].length;

// ── 1. URLs ──────────────────────────────────────────────────────────────────
const registry = JSON.parse(readFileSync(join(APP, 'src/data/page-registry.json'), 'utf8'));
const snapshot = JSON.parse(readFileSync(join(APP, 'src/data/page-urls.snapshot.json'), 'utf8'));
const GUIDES = new Set(['P03', 'P19', 'P20', 'P21']);
const templateOfId = (p) => {
  if (p.template === 'home') return 'home';
  if (p.id === 'P02') return 'list';
  if (p.template === 'listing') return 'facet';
  if (GUIDES.has(p.id)) return 'guide';
  if (p.template === 'article' || p.template === 'articles') return 'article';
  return 'info';
};
const PROP_SLUG = { el: 'ακινητο', en: 'property', bg: 'Имоти', sr: 'nekretnine', de: 'immobilie', ro: 'proprietate', tr: 'emlak', he: 'neches', ru: 'obekt' };
const langOf = (path) => { const s = dec(path).split('/')[1] ?? ''; return ALL_LANGS.includes(s) && s !== 'el' ? s : 'el'; };
const isProperty = (path) => {
  const segs = dec(path).split('?')[0].split('/').filter(Boolean);
  const l = langOf(path);
  const rest = l === 'el' ? segs : segs.slice(1);
  return rest.length === 2 && rest[0] === PROP_SLUG[l] && /^[\w-]*\d[\w-]*$/.test(rest[1]);
};
const classify = (path) => {
  const p = dec(path);
  if (isProperty(p)) return 'property';
  if (/^\/en\/articles(\/|$)/.test(p)) return 'article';
  if (/^\/en\/property-for-sale\//.test(p)) return 'facet';
  return 'info';
};

const byPath = new Map();   // decoded path → { path, lang, template, id, inSitemap }
const add = (path, o) => { const k = dec(path); if (!byPath.has(k)) byPath.set(k, { path: k, lang: langOf(k), ...o }); else Object.assign(byPath.get(k), Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))); };

if (SOURCE !== 'sitemap') {
  for (const p of registry.pages) {
    if (p.status === 'dropped') continue;
    for (const [key, path] of Object.entries(snapshot)) {
      const [id, lang] = key.split('/');
      if (id === p.id && LANGS.includes(lang)) add(path, { template: templateOfId(p), id: p.id, lang });
    }
  }
}
let sitemap = null;
try {
  await gate();
  const r = await fetch(`${BASE}/sitemap.xml`, { headers });
  if (r.status === 200) {
    const xml = await r.text();
    sitemap = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { const u = m[1].replace(/&amp;/g, '&'); try { const x = new URL(u); return dec(x.pathname + x.search); } catch { return dec(u); } });
  }
} catch { /* no sitemap */ }
const propCandidates = [];
if (sitemap) {
  for (const p of sitemap) {
    if (!LANGS.includes(langOf(p))) continue;
    if (isProperty(p)) { propCandidates.push(p); continue; }
    if (byPath.has(p)) byPath.get(p).inSitemap = true;
    else if (SOURCE !== 'registry') add(p, { template: classify(p), inSitemap: true });
  }
}

// Round-robin: templates in turn, and inside a template the languages in turn, so --max keeps the spread.
function pick(list, n) {
  const groups = TEMPLATES.map((t) => {
    const ofT = list.filter((u) => u.template === t);
    const byLang = LANGS.map((l) => ofT.filter((u) => u.lang === l));
    const seq = []; for (let i = 0; byLang.some((g) => g[i]); i++) for (const g of byLang) if (g[i]) seq.push(g[i]);
    return seq;
  });
  const out = []; for (let i = 0; out.length < n && groups.some((g) => g[i]); i++) for (const g of groups) if (g[i] && out.length < n) out.push(g[i]);
  return out;
}
// One property per language per round, each language starting further down its list, so the sample is
// different listings and not the same listing in 9 languages.
const sampleProps = (cands) => {
  const seen = new Set(); const uniq = cands.filter((p) => !seen.has(p) && seen.add(p));
  const byLang = LANGS.map((l, li) => { const g = uniq.filter((p) => langOf(p) === l); const k = g.length ? (li * 3) % g.length : 0; return [...g.slice(k), ...g.slice(0, k)]; });
  const out = []; for (let i = 0; out.length < PROPS && byLang.some((g) => g[i]); i++) for (const g of byLang) if (g[i] && out.length < PROPS) out.push(g[i]);
  return out;
};
// No sitemap (the preview serves none): find properties and articles in the links of the full list in each
// language and of the article index.
if (!sitemap) {
  const seeds = [...byPath.values()].filter((u) => u.id === 'P02' || u.id === 'P66').map((u) => u.path);
  for (const path of seeds) {
    await gate();
    try {
      const h = await (await fetch(BASE + encodeURI(path), { headers })).text();
      for (const m of h.matchAll(/href="([^"#?]+)"/g)) {
        const p = dec(m[1].replace(/^https?:\/\/[^/]+/, ''));
        if (isProperty(p) && LANGS.includes(langOf(p))) propCandidates.push(p);
        else if (/^\/en\/articles\/[^/]+\/[^/]+$/.test(p) && SOURCE !== 'registry') add(p, { template: 'article' });
      }
    } catch { /* skip */ }
  }
}
const pageList = [...byPath.values()];
const propBudget = Math.min(PROPS, Number.isFinite(MAX) ? Math.max(0, Math.round(MAX * 0.12)) : PROPS);
let targets = pick(pageList, Number.isFinite(MAX) ? MAX - propBudget : Infinity);

// ── 2. browser ──────────────────────────────────────────────────────────────
function findBrowser() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const e = process.env;
  const c = [
    e.ProgramFiles && join(e.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
    e['ProgramFiles(x86)'] && join(e['ProgramFiles(x86)'], 'Google/Chrome/Application/chrome.exe'),
    e.LOCALAPPDATA && join(e.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    e['ProgramFiles(x86)'] && join(e['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
    e.ProgramFiles && join(e.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  return c.find((p) => existsSync(p));
}
const exe = findBrowser();
if (!exe) { console.error('No Chrome or Edge found: set CHROME_PATH'); process.exit(2); }
const browser = await chromium.launch({ executablePath: exe });
// Analytics and ad hosts are blocked so an audit never shows up as visits.
const BLOCK = /googletagmanager|google-analytics|doubleclick|facebook\.(net|com)|clarity\.ms|hotjar|connect\.facebook/;
async function mkCtx(desktop) {
  const ctx = await browser.newContext(desktop
    ? { viewport: { width: 1280, height: 800 }, userAgent: `${UA} Mozilla/5.0`, extraHTTPHeaders: FWD ? { 'x-forwarded-host': FWD } : {} }
    : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: `${UA} Mozilla/5.0 Mobile`, extraHTTPHeaders: FWD ? { 'x-forwarded-host': FWD } : {} });
  await ctx.route(BLOCK, (r) => r.abort());
  await ctx.addInitScript(() => {
    window.__lcp = 0; window.__cls = 0;
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    } catch { /* old engine */ }
  });
  return ctx;
}
const phone = await mkCtx(false);
const desk = DESKTOP ? await mkCtx(true) : null;

// Generic link texts, 9 languages (Theo's list was Greek/English only).
const GENERIC = [
  'here', 'click here', 'more', 'read more', 'see more', 'learn more', 'details', 'view', 'link', 'this', 'go',
  'εδώ', 'περισσότερα', 'δες', 'δείτε', 'δες περισσότερα', 'διαβάστε περισσότερα', 'κάντε κλικ εδώ', 'πατήστε εδώ', 'λεπτομέρειες',
  'тук', 'още', 'повече', 'вижте', 'прочетете още', 'научете повече', 'детайли', 'щракнете тук',
  'ovde', 'više', 'opširnije', 'pogledajte', 'pročitajte više', 'saznajte više', 'detalji', 'kliknite ovde', 'овде', 'више', 'опширније',
  'hier', 'mehr', 'weiterlesen', 'mehr erfahren', 'mehr lesen', 'klicken sie hier', 'ansehen',
  'aici', 'mai mult', 'citește mai mult', 'citeste mai mult', 'vezi', 'vezi mai mult', 'detalii', 'click aici', 'află mai multe',
  'burada', 'buraya tıklayın', 'daha fazla', 'devamını oku', 'detaylar', 'incele', 'tıklayın',
  'כאן', 'לחץ כאן', 'עוד', 'קרא עוד', 'למידע נוסף', 'פרטים',
  'здесь', 'тут', 'подробнее', 'ещё', 'еще', 'читать далее', 'читать дальше', 'далее', 'нажмите здесь', 'узнать больше',
  '→', '»', '›', '...', '…',
];

// Runs in the page: Theo's evaluate block, plus heading order, missing-text lines and the first paragraph.
function inPage({ generic, origin }) {
  const q = (s) => document.querySelector(s);
  const all = (s) => [...document.querySelectorAll(s)];
  const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && (el.offsetParent !== null || cs.position === 'fixed'); };
  const lds = all('script[type="application/ld+json"]').map((s) => { try { return JSON.parse(s.textContent); } catch { return { PARSE_ERROR: true }; } });
  const types = []; let dateModified = false;
  const walk = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); if (o['@type']) types.push([].concat(o['@type']).join('+')); if (o.dateModified) dateModified = true; Object.values(o).forEach(walk); };
  lds.forEach(walk);
  const hs = all('h1,h2,h3,h4,h5,h6').filter(vis);
  let skips = 0, prev = 0, firstSkip = null;
  for (const h of hs) { const n = +h.tagName[1]; if (prev && n > prev + 1) { skips++; firstSkip ??= `H${prev}→H${n} «${h.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)}»`; } prev = n; }
  const main = q('main') || document.body;
  const clone = main.cloneNode(true); clone.querySelectorAll('header,footer,nav,script,style,[hidden],template').forEach((n) => n.remove());
  // words as Theo counts them: the text of <main> without header/footer/nav (closed accordions included);
  // lines: the visible text, to look for in the raw HTML
  const words = (clone.textContent || '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const lines = (main.innerText || '').split('\n').map((s) => s.trim().replace(/\s+/g, ' ')).filter((s) => s.split(' ').length >= 3);
  const imgs = all('img');
  const as = all('a[href]');
  const host = (a) => a.host === location.host || (origin && a.origin === origin);
  const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.:!?]+$/, '');
  const gen = as.filter((a) => generic.includes(norm(a.textContent))).map((a) => a.textContent.trim());
  const emptyA = as.filter((a) => !a.textContent.trim() && !a.getAttribute('aria-label') && !a.querySelector('img[alt]:not([alt=""])') && a.getAttribute('aria-hidden') !== 'true').length;
  const meta = (n) => q(`meta[name="${n}"]`)?.content ?? q(`meta[property="${n}"]`)?.content ?? null;
  const h1el = all('h1');
  // the first paragraph after the H1 (answer first): its word count
  let firstP = 0;
  if (h1el[0]) { const ps = all('main p').filter((p) => h1el[0].compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING && vis(p)); firstP = (ps[0]?.innerText || '').split(/\s+/).filter(Boolean).length; }
  return {
    lang: document.documentElement.lang, title: document.title, desc: meta('description'),
    canonical: all('link[rel="canonical"]').map((l) => l.href), robots: meta('robots'),
    hreflang: all('link[rel="alternate"][hreflang]').map((l) => [l.hreflang, l.href]),
    og: ['og:title', 'og:description', 'og:image', 'og:url', 'og:type'].filter((k) => meta(k)).length,
    h1: h1el.map((h) => h.textContent.trim().replace(/\s+/g, ' ').slice(0, 120)), headings: hs.map((h) => +h.tagName[1]).join(''), skips, firstSkip,
    words, lines, firstP,
    imgs: imgs.length, noAlt: imgs.filter((i) => !i.hasAttribute('alt')).length, emptyAlt: imgs.filter((i) => i.getAttribute('alt') === '').length,
    noDims: imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length, lazy: imgs.filter((i) => i.loading === 'lazy').length,
    links: as.length, internal: as.filter(host).length, generic: gen, emptyA, clickNoA: all('[onclick],[data-href],[role="link"]').filter((e) => e.tagName !== 'A').length,
    pager: !!q('link[rel="next"], a[href*="page=2"], nav[aria-label*="agination" i]'),
    ldTypes: [...new Set(types)], ldCount: lds.length, ldErrors: lds.filter((x) => x.PARSE_ERROR).length, dateModified,
    crumbs: !!q('nav[aria-label*="readcrumb" i], .crumbs, .breadcrumbs, [class*="crumb"]'),
    faq: all('details, [class*="faq" i]').length, time: all('time').length,
  };
}

// Raw HTML (no JS): words of <main> without header/footer/nav, and the normalised text to find rendered lines in.
const textOf = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<template[\s\S]*?<\/template>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;|&#34;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
// case, accents and final sigma folded: CSS text-transform changes innerText («ΘΑΛΑΣΣΑ» for «θάλασσα»)
const squash = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]+/gu, '');
function rawInfo(html) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? html.slice(html.search(/<body/i));
  const body = main.replace(/<(header|footer|nav)\b[\s\S]*?<\/\1>/gi, ' ');
  const t = textOf(body);
  return {
    title: textOf(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim() || null,
    desc: /<meta[^>]+name="description"/i.test(html), canonical: /rel="canonical"/i.test(html), hreflang: (html.match(/hreflang=/g) || []).length,
    ld: (html.match(/application\/ld\+json/g) || []).length,
    h1: (html.match(/<h1\b/gi) || []).length,
    words: t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length,
    squashed: squash(textOf(main)),
    kb: Math.round(html.length / 1024),
  };
}

// Spec texts (George, P01–P21): a length rule broken by his own text is «spec», not a failure.
const specCache = new Map();
function specOf(id, lang) {
  if (!id || !/^P(0\d|1\d|2[01])$/.test(id)) return null;
  const k = `${id}/${lang}`;
  if (!specCache.has(k)) { try { specCache.set(k, JSON.parse(readFileSync(join(APP, 'src/content/seo', id, `${lang}.json`), 'utf8'))); } catch { specCache.set(k, null); } }
  return specCache.get(k);
}
// R-010 / George 17/10: no counts in an H1. A number standing alone that is not a price, size, year or ordinal.
const countIn = (h) => h.replace(/\d{1,3}(?:[.,\s\u00a0\u202f]\d{3})+/g, ' ')   // 150,000 / 400.000: a price, never a count
  .replace(/[€$£]\s?[\d.,\s]+|[\d.,\s]+\s?(€|eur|euro|евро|ευρώ|avro|אירו|m²|m2|τ\.μ\.?|кв\.?|sq|%)/gi, ' ').replace(/\b(19|20)\d\d\b/g, ' ').match(/(?<![\p{L}\d])\d{1,5}(?![\p{L}\d])/u)?.[0];

// ── 3. audit one URL ────────────────────────────────────────────────────────
async function load(ctx, url) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERR ' + e.message.slice(0, 140)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 140)); });
  await gate();
  let status = 0;
  try {
    const r = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    status = r?.status() ?? 0;
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(600);
  } catch (e) { errors.push('GOTO ' + e.message.slice(0, 100)); }
  return { page, errors, status };
}

async function audit(t) {
  const url = BASE + encodeURI(t.path);
  const rec = { url: t.path, lang: t.lang, template: t.template, id: t.id ?? null, inSitemap: !!t.inSitemap };
  await gate();
  let res, html = '';
  try { res = await fetch(url, { headers, redirect: 'manual' }); html = await res.text(); } catch (e) { rec.status = 0; rec.errors = [`fetch ${e.message}`]; return rec; }
  rec.status = res.status;
  if (res.status >= 300 && res.status < 400) { rec.redirect = res.headers.get('location'); return rec; }
  rec.xRobots = res.headers.get('x-robots-tag');
  if (res.status !== 200) return rec;
  const raw = rawInfo(html);
  const m = await load(phone, url);
  const d = await m.page.evaluate(inPage, { generic: GENERIC, origin: MODE === 'production' ? PUBLIC : new URL(BASE).origin }).catch((e) => ({ evalError: e.message }));
  rec.lcp390 = Math.round(await m.page.evaluate(() => window.__lcp).catch(() => 0));
  rec.cls390 = +(await m.page.evaluate(() => window.__cls).catch(() => 0)).toFixed(3);
  rec.errorsJs = m.errors.slice(0, 5);
  await m.page.close();
  if (desk) {
    const k = await load(desk, url);
    rec.lcp1280 = Math.round(await k.page.evaluate(() => window.__lcp).catch(() => 0));
    rec.cls1280 = +(await k.page.evaluate(() => window.__cls).catch(() => 0)).toFixed(3);
    await k.page.close();
  }
  if (d.evalError) { rec.errors = [d.evalError]; return rec; }
  // rendered lines that the raw HTML does not carry (client-only text)
  const missing = d.lines.filter((l) => { const s = squash(l); return s.length >= 12 && !raw.squashed.includes(s); });
  const missingWords = missing.reduce((n, l) => n + l.split(' ').length, 0);
  delete d.lines; delete raw.squashed;
  Object.assign(rec, d, { raw, missingText: missing.slice(0, 5), missingWords, missingPct: d.words ? Math.round((100 * missingWords) / d.words) : 0 });
  rec.titleLen = len(d.title); rec.descLen = len(d.desc);
  const spec = specOf(t.id, t.lang);
  rec.spec = spec ? { title: d.title === wantTitle(spec.title), meta: d.desc === spec.meta, h1: (d.h1[0] ?? '').replace(/\s+([:;,.!?])/g, '$1') === spec.h1 } : null;
  rec.h1Count = d.h1.map(countIn).find(Boolean) ?? null;
  score(rec);
  return rec;
}

// ── 4. score (Theo §3.1 weights; the sub-checks are this port's reading of his groups) ────
const WORDS_TARGET = { home: 300, list: 300, facet: 300, property: 250, guide: 600, article: 600, info: 250 };
function score(r) {
  const miss = []; const spec = [];
  const lose = (pts, why) => { if (pts > 0) miss.push([Math.round(pts * 10) / 10, why]); return pts; };
  const self = (u) => { try { const x = new URL(u); return dec(x.pathname + x.search); } catch { return dec(u); } };
  // Technical 40
  let tech = 40;
  const noindex = /noindex/i.test(`${r.robots ?? ''} ${r.xRobots ?? ''}`);
  // As in Theo's table, a page that is rightly noindex (thin facet, spec rule 10; out of the sitemap) is not scored.
  if (MODE === 'production' && noindex && sitemap && !r.inSitemap) { r.notScored = 'noindex, not in the sitemap (thin page, spec rule 10)'; return; }
  if (MODE === 'production' && noindex) tech -= lose(4, 'noindex');
  if (r.canonical.length !== 1) tech -= lose(4, `${r.canonical.length} canonical tags`);
  else if (self(r.canonical[0]) !== r.url) tech -= lose(2, `canonical → ${self(r.canonical[0])}`);
  if (!r.raw.canonical) tech -= lose(2, 'canonical not in the raw HTML');
  const hl = Object.fromEntries(r.hreflang);
  if (!r.hreflang.length) tech -= lose(5, 'no hreflang');
  else { if (!hl['x-default']) tech -= lose(2, 'hreflang without x-default'); if (!hl[r.lang] || self(hl[r.lang]) !== r.url) tech -= lose(2, 'hreflang does not list the page itself'); }
  if (!r.ldCount) tech -= lose(10, 'no JSON-LD');
  else {
    if (r.ldErrors) tech -= lose(4, `${r.ldErrors} JSON-LD block(s) do not parse`);
    if (r.template !== 'home' && !r.ldTypes.some((x) => /BreadcrumbList/.test(x))) tech -= lose(3, 'no BreadcrumbList');
    if (r.raw.ld < r.ldCount) tech -= lose(3, 'JSON-LD added by JS only');
  }
  if (r.internal < 10) tech -= lose(3, `${r.internal} internal links`);
  if (r.emptyA) tech -= lose(2, `${r.emptyA} links without text`);
  if (r.clickNoA) tech -= lose(1, `${r.clickNoA} clickable non-links`);
  // a facet may fit on one page, so only the full list must have numbered links
  if (r.template === 'list' && !r.pager) tech -= lose(2, 'no crawlable pagination');
  if (r.noDims) tech -= lose(Math.min(3, (3 * r.noDims) / Math.max(1, r.imgs)), `${r.noDims}/${r.imgs} images without width/height`);
  if (r.lcp390 > 4000) tech -= lose(2, `LCP 390 ${r.lcp390} ms`); else if (r.lcp390 > 2500) tech -= lose(1, `LCP 390 ${r.lcp390} ms`);
  const cls = Math.max(r.cls390 ?? 0, r.cls1280 ?? 0);
  if (cls > 0.25) tech -= lose(2, `CLS ${cls}`); else if (cls > 0.1) tech -= lose(1, `CLS ${cls}`);
  // On-page 35
  let on = 35;
  if (!r.title) on -= lose(8, 'no title');
  else if (r.titleLen > 60) { if (r.spec?.title) spec.push(`title ${r.titleLen} chars (spec text)`); else on -= lose(r.titleLen > 70 ? 5 : 3, `title ${r.titleLen} chars`); }
  if (!r.desc) on -= lose(6, 'no meta description');
  else if (r.descLen < 120 || r.descLen > 155) {
    if (r.spec?.meta) spec.push(`meta ${r.descLen} chars (spec text)`);
    else on -= lose(r.descLen < 100 || r.descLen > 170 ? 4 : 2, `meta ${r.descLen} chars`);
  }
  if (r.h1.length !== 1) on -= lose(4, `${r.h1.length} H1`);
  if (r.skips) on -= lose(r.skips > 1 ? 3 : 1.5, `${r.skips} heading jump(s), first ${r.firstSkip}`);
  if (r.h1Count) { if (r.spec?.h1) spec.push(`H1 has «${r.h1Count}» (spec text)`); else on -= lose(1, `count «${r.h1Count}» in the H1 (R-010)`); }
  const fixedUrl = !!r.id;   // registry URLs are George's spec or frozen (R-012)
  if (!fixedUrl) {
    if (/[A-Z]/.test(r.url.replace(/^\/bg\/Имоти/, ''))) on -= lose(2, 'uppercase in the URL');
    if (r.url.includes('?')) on -= lose(2, 'query string in the URL');
    if (len(r.url) > 115) on -= lose(1, 'URL over 115 chars');
  }
  if (r.template !== 'home' && !r.crumbs) on -= lose(3, 'no visible breadcrumbs');
  if (r.generic.length) on -= lose(r.generic.length > 2 ? 3 : 1.5, `generic link text: ${[...new Set(r.generic)].slice(0, 3).join(', ')}`);
  if (r.internal < 20) on -= lose(r.internal < 10 ? 2 : 1, `${r.internal} internal links`);
  // Content and GEO 25
  let co = 25;
  const target = WORDS_TARGET[r.template] ?? 250;
  if (r.words < target) co -= lose(7 * (1 - r.words / target), `${r.words} words in <main> (target ${target})`);
  if (r.raw.words < 0.9 * r.words || r.missingPct > 10) co -= lose(3, `${r.missingPct}% of the text only after JS`);
  if (!r.time) co -= lose(4, 'no visible date (<time>)');
  if (!r.dateModified) co -= lose(4, 'no dateModified');
  if (!r.faq && !r.ldTypes.some((x) => /FAQPage/.test(x))) co -= lose(4, 'no FAQ');
  if (r.firstP < 25) co -= lose(3, `first paragraph after the H1: ${r.firstP} words (answer first)`);
  r.score = { tech: Math.round(Math.max(0, tech) * 10) / 10, onpage: Math.round(Math.max(0, on) * 10) / 10, content: Math.round(Math.max(0, co) * 10) / 10 };
  r.score.total = Math.round(r.score.tech + r.score.onpage + r.score.content);
  r.missing = miss.sort((a, b) => b[0] - a[0]);
  r.specNotes = spec;
}

// ── 5. run ──────────────────────────────────────────────────────────────────
const results = [];
const t0 = Date.now();
const run = async (list) => { for (const t of list) { const r = await audit(t); results.push(r); process.stderr.write(`${results.length} ${r.status} ${r.template} ${r.url}${r.score ? ' ' + r.score.total : ''}\n`); } };
console.error(`${targets.length} pages${sitemap ? `, sitemap ${sitemap.length} URLs` : ', no sitemap'}; mode ${MODE}; ${RPS} req/s; ${exe}`);
await run(targets);
// property sample: from the sitemap, else from the links found above
let props = sampleProps(propCandidates);
props = props.slice(0, Number.isFinite(MAX) ? Math.max(0, MAX - targets.length) : PROPS);
await run(props.map((p) => ({ path: p, lang: langOf(p), template: 'property', inSitemap: !!sitemap?.includes(p) })));
await phone.close(); await desk?.close(); await browser.close();

// ── 6. report ───────────────────────────────────────────────────────────────
const hard = [];
for (const r of results) {
  if (r.status >= 500 || r.status === 0) hard.push(`${r.url}: status ${r.status}`);
  if (r.status === 200 && r.h1 && r.h1.length === 0) hard.push(`${r.url}: no H1`);
  if (MODE === 'production' && r.status === 200 && /noindex/i.test(`${r.robots ?? ''} ${r.xRobots ?? ''}`) && (r.inSitemap || !sitemap)) hard.push(`${r.url}: noindex in production`);
}
const med = (a) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const avg = (a) => (a.length ? Math.round((10 * a.reduce((x, y) => x + y, 0)) / a.length) / 10 : null);
const perTemplate = TEMPLATES.map((t) => {
  const ok = results.filter((r) => r.template === t && r.score);
  const reasons = new Map();
  for (const r of ok) for (const [pts, why] of r.missing) { const k = why.replace(/-?\d[\d.,]*/g, 'N').replace(/«[^»]*»/g, '«…»').replace(/: .*$/, ''); const e = reasons.get(k) ?? { pts: 0, n: 0, ex: why }; e.pts += pts; e.n++; reasons.set(k, e); }
  const top = [...reasons.values()].sort((a, b) => b.pts - a.pts).slice(0, 4).map((e) => `${e.ex} (${e.n}/${ok.length}, −${Math.round((10 * e.pts) / ok.length) / 10})`);
  return {
    template: t, pages: results.filter((r) => r.template === t).length, scored: ok.length,
    tech: avg(ok.map((r) => r.score.tech)), onpage: avg(ok.map((r) => r.score.onpage)), content: avg(ok.map((r) => r.score.content)),
    score: ok.length ? Math.round(avg(ok.map((r) => r.score.total))) : null,
    lcp390: med(ok.map((r) => r.lcp390)), lcp1280: med(ok.map((r) => r.lcp1280)), cls: med(ok.map((r) => Math.max(r.cls390 ?? 0, r.cls1280 ?? 0))),
    words: med(ok.map((r) => r.words)), langs: [...new Set(ok.map((r) => r.lang))].join(' '), top,
  };
});
const statusCount = results.reduce((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
const specNotes = results.flatMap((r) => (r.specNotes ?? []).map((n) => `${r.url}: ${n}`));
const meta = { base: BASE, mode: MODE, when: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), urls: results.length, statusCount, rps: RPS, browser: exe.split(/[\\/]/).pop(), sitemap: sitemap?.length ?? null };
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'render-audit.json'), JSON.stringify({ meta, perTemplate, hard, specNotes, pages: results }, null, 1));

const md = [];
md.push(`# Render audit — ${BASE} (${MODE})`, '');
md.push(`${meta.when.slice(0, 16)} · ${results.length} URLs · ${LANGS.length} languages · status ${Object.entries(statusCount).map(([k, v]) => `${k}×${v}`).join(' ')} · ${meta.seconds} s at ≤ ${RPS} req/s · ${meta.browser}`, '');
md.push('| Template | URLs | Tech /40 | On-page /35 | Content /25 | **Score** | LCP 390 / 1280 ms | CLS | Words | What is missing for 100 (pages, avg points) |', '|---|---:|---:|---:|---:|---:|---|---:|---:|---|');
for (const t of perTemplate) if (t.pages) md.push(`| ${t.template} | ${t.scored}/${t.pages} | ${t.tech ?? '—'} | ${t.onpage ?? '—'} | ${t.content ?? '—'} | **${t.score ?? '—'}** | ${t.lcp390 ?? '—'} / ${t.lcp1280 ?? '—'} | ${t.cls ?? '—'} | ${t.words ?? '—'} | ${t.top.join('; ')} |`);
const all = results.filter((r) => r.score);
md.push('', `Average of scored pages: **${Math.round(avg(all.map((r) => r.score.total)) ?? 0)}**. Not scored: ${results.filter((r) => r.status !== 200).length} non-200 answer(s), ${results.filter((r) => r.notScored).length} rightly noindex page(s) out of the sitemap (thin, spec rule 10).`, '');
md.push(`**Hard failures (${hard.length})**${hard.length ? '' : ': none'}`, ...hard.slice(0, 20).map((h) => `- ${h}`), '');
const nonOk = results.filter((r) => r.status !== 200);
if (nonOk.length) md.push(`**Not 200 (${nonOk.length})**`, ...nonOk.slice(0, 12).map((r) => `- ${r.status} ${r.url}${r.redirect ? ' → ' + dec(r.redirect) : ''}`), '');
const clientOnly = all.filter((r) => r.missingPct > 10);
md.push(`**Raw vs rendered:** median words in <main> raw ${med(all.map((r) => r.raw.words))} / rendered ${med(all.map((r) => r.words))}; ${all.filter((r) => r.raw.words < 0.9 * r.words).length} page(s) with < 90% of the rendered words in the raw HTML; ${clientOnly.length} page(s) with > 10% of the text only after JS${clientOnly.length ? ': ' + clientOnly.slice(0, 5).map((r) => `${r.url} (${r.missingPct}%)`).join(', ') : ''}.`, '');
md.push(`**«spec» (George's fixed texts, not counted as failures): ${specNotes.length}**`, ...specNotes.slice(0, 8).map((s) => `- ${s}`), specNotes.length > 8 ? `- … ${specNotes.length - 8} more in the JSON` : '', '');
md.push('Scoring: Theo\'s weights (technical 40, on-page 35, content 25; ReWize-new-site docs/SEO-AUDIT-2026-12.md §3.1); HP rules win: no neighbourhood asked in titles (R-006), a count in an H1 is a finding (R-010), spec texts reported as «spec». Script: apps/hp/scripts/render-audit.mjs.');
writeFileSync(join(OUT, 'render-audit.md'), md.filter((l) => l !== undefined).join('\n') + '\n');
console.log(md.join('\n'));
process.exit(hard.length ? 1 : 0);
