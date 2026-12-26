// rewize.com's clean addresses on the server (plan readiness-20261218-plan-rewize-ssr §2, §3.1 routes.ts, §5 phase 5;
// sites #642). The mapping itself is bridge/links.js, the one the browser runs; this file builds its tables from
// Theo's own files once, at start, and evaluates links.js with them:
//   - routes, docs, EN_KIND, EN_PLACE from his rw-seo.js, run once in a bare jsdom window (its RWSeo export);
//   - blog categories and articles from data/blog.json and data/en/blog.json; guides from data/guides.json;
//   - which legal doc lives in which page from legal.js / order.js (RWDoc.doc([...]));
//   - the member pages: PANEL below, the only list typed here. Every page of his must be mapped or in PANEL:
//     unmapped() names the ones that are not (scripts/test-ssr.mjs fails on any, so a sync cannot drop a page).
// Off unless RW_CLEAN_URLS=1: with it off nothing here runs for a request.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { moved } from './redirects.ts';

export const CLEAN_URLS = process.env.RW_CLEAN_URLS === '1';
const THEO = resolve(process.env.THEO_DIR || 'theo');

/** Theo's member pages (robots.txt disallows /panel/ and /en/panel/; plan Q3): /panel/<name>. */
export const PANEL = ['login', 'me', 'favorites', 'searches', 'profile', 'properties', 'stats'];

export interface Route { page: string; params: URLSearchParams; lang: 'el' | 'en' }
export interface Links {
  clean(page: string, q: URLSearchParams | string, lang: 'el' | 'en'): string | null;
  route(pathname: string, search: string): Route | null;
  href(raw: string, ctx: { origin: string; page: string; params: URLSearchParams; lang: string; path: string; search: string }): string | null;
  articlePath(slug: string, lang: 'el' | 'en'): string | null;
}

function bridgeFile(name: string): string {
  const c = [`bridge/${name}`, `dist/client/_rw/${name}`].map((p) => resolve(p));
  const f = c.find((p) => existsSync(p));
  if (!f) throw new Error(`${name} not found`);
  return f;
}
const json = (rel: string) => JSON.parse(readFileSync(join(THEO, 'data', rel), 'utf8'));

/** rw-seo.js's exports, read by running it once in a bare window (no page: it writes nothing). */
function seoExports() {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', { url: 'https://rewize.com/', runScripts: 'outside-only' });
  try {
    const w = dom.window as any;
    w.RWRoute = { page: () => '__routes__', file: () => '__routes__.html', param: () => null, params: () => new w.URLSearchParams(), setParams: () => {} };
    w.eval(readFileSync(join(THEO, 'rw-seo.js'), 'utf8'));
    const S = w.RWSeo;
    if (!S || !S.routes || !S.docs || !S.EN_KIND || !S.EN_PLACE) throw new Error('rw-seo.js: RWSeo.routes, docs, EN_KIND or EN_PLACE missing (Theo changed it: update routes.ts)');
    return JSON.parse(JSON.stringify({ routes: S.routes, docs: S.docs, enKind: S.EN_KIND, enPlace: S.EN_PLACE }));
  } finally { dom.window.close(); }
}

/** doc → 'legal' | 'order', from his RWDoc.doc(['terms', 'privacy'], …) lines. */
function docFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const page of ['legal', 'order']) {
    const m = /RWDoc\.doc\(\[([^\]]*)\]/.exec(readFileSync(join(THEO, `${page}.js`), 'utf8'));
    if (!m) throw new Error(`${page}.js: RWDoc.doc([...]) not found (Theo changed it: update routes.ts)`);
    for (const d of m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)) out[d] = page;
  }
  return out;
}

let T: any = null;
/** The tables of bridge/links.js (made once). */
export function tables() {
  if (T) return T;
  const seo = seoExports();
  const blog = { el: json('blog.json'), en: json('en/blog.json') };
  const art = (b: any) => Object.fromEntries((b.articles || []).map((a: any) => [a.slug, [a.cat, a.id]]));
  T = {
    ...seo,
    docFile: docFiles(),
    cats: { el: Object.keys(blog.el.cats || {}), en: Object.keys(blog.en.cats || {}) },
    art: { el: art(blog.el), en: art(blog.en) },
    guides: (json('guides.json').guides || []).map((g: any) => [g.slug, g.slug_en]),
    panel: PANEL,
  };
  return T;
}

let L: Links | null = null;
let SCRIPT = '';
/** bridge/links.js made with the tables (the same functions the browser runs). */
export function links(): Links {
  if (L) return L;
  const src = readFileSync(bridgeFile('links.js'), 'utf8');
  const ctx: any = { URL, URLSearchParams };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: '/_rw/links.js' });
  L = ctx.RWLinks.make(tables()) as Links;
  // URLSearchParams from the context are this realm's (passed in), so results compare with ours
  SCRIPT = `${src}\nwindow.RWLinks.tables=${JSON.stringify(tables()).replace(/</g, '\\u003c')};\n`;
  return L;
}

/** /_rw/routes.js: links.js and its tables, for the browser (before bridge.js) and for a server render. */
export function routesScript(): string { links(); return SCRIPT; }

/**
 * A server-rendered page's links at their clean addresses, for crawlers (bridge.js puts his own back in the browser,
 * from data-rw-href, before his scripts run: they find and read links by his hrefs). `ctx`: the page the links are on.
 */
export function cleanLinks(html: string, ctx: { page: string; params: URLSearchParams; lang: 'el' | 'en'; path: string; search: string }): string {
  const l = links();
  const unesc = (v: string) => v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return html.replace(/<a\b[^>]*>/gi, (tag) => {
    if (/\sdata-rw-href=/i.test(tag)) return tag;
    const m = /\shref="([^"]*)"/i.exec(tag);
    if (!m) return tag;
    const raw = unesc(m[1]);
    const to = l.href(raw, { origin: 'https://rewize.com', ...ctx });
    if (!to || to === raw) return tag;
    return tag.slice(0, m.index) + ` href="${esc(to)}" data-rw-href="${esc(raw)}"` + tag.slice(m.index + m[0].length);
  });
}

/** Theo's pages that have no clean address and are not member pages (must be empty). */
export function unmapped(): string[] {
  const l = links();
  const sample: Record<string, string> = { property: 'id=1', area: 'a=x', seo: 'k=polisi&p=x', article: `a=${Object.keys(tables().art.el)[0]}`, legal: 'doc=terms', order: 'doc=anathesi', guide: `g=${tables().guides[0]?.[0]}` };
  return readdirSync(THEO).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, ''))
    .filter((p) => p !== 'index' && !l.clean(p, new URLSearchParams(sample[p] || ''), 'el'));
}

// ── the address forms (plan §5 phase 5 step 2; Theo's docs/REDIRECTS.md §2) ──
// Answered before routing, one hop to the final address, the query kept:
//   www.rewize.com → rewize.com (production hosts only) · a trailing slash · upper case (paths only) · /el, /el/<path>
//   · /property/<id> → /akinito/<id> · /blog, /en/blog → the blog's page · /<file>.html?… → its clean address
//   · ?lang= on an address of the other language → that language's address · the list's old ?limit and ?order
//   · an article under the wrong category, or by its other language's slug → its own address.
// /index.html and /index.php answer 404 (REDIRECTS §2). Other paths (assets, data, /_rw/, the APIs): untouched.
export type Normal = { status: 301; location: string } | { status: 404 } | null;

const SKIP = /^\/(?:_rw|_astro|data|assets|api|rw-api|healthz|i18n)(?:\/|$)|\.(?:css|js|mjs|json|png|jpe?g|webp|svg|ico|woff2?|ttf|txt|xml|webmanifest|map|pdf)$/i;

export function normalise(url: URL, opts: { production: boolean }): Normal {
  let path = url.pathname;
  if (SKIP.test(path)) return null;
  if (/^\/index\.(html|php)$/i.test(path)) return { status: 404 };
  const l = links();
  const q = new URLSearchParams(url.search);
  let host = url.host;
  if (opts.production && /^www\.rewize\.com$/i.test(host)) host = 'rewize.com';
  let dec: string;
  try { dec = decodeURIComponent(path); } catch { return null; }
  // the forms, in this order, each on the result of the one before (one hop for all of them together)
  if (dec.length > 1) dec = dec.replace(/\/+$/, '') || '/';
  if (dec !== dec.toLowerCase()) dec = dec.toLowerCase();
  if (dec === '/el') dec = '/';
  else if (dec.startsWith('/el/')) dec = dec.slice(3);
  dec = dec.replace(/^\/property\/(\d+)$/, '/akinito/$1');
  if (dec === '/blog') dec = (tables().routes.blog as string[])[0];
  if (dec === '/en/blog') dec = (tables().routes.blog as string[])[1];
  let target: string | null = null;   // path + query
  const file = /^\/([\w-]+)\.html$/.exec(dec);
  const old = moved(dec);   // Theo's map of the old rewize.com addresses (redirects.ts, sites #644): its address, the query kept
  if (old) {
    const to = new URL(old, 'https://rewize.com');
    for (const [k, v] of q) if (!to.searchParams.has(k)) to.searchParams.append(k, v);
    target = to.pathname + to.search;
  } else if (file) {
    target = l.clean(file[1], q, q.get('lang') === 'en' ? 'en' : 'el');
    if (!target) return host !== url.host ? { status: 301, location: `https://${host}${url.pathname}${url.search}` } : null;   // no clean address (property.html without id): as today
  } else {
    const r = l.route(dec, url.search);
    if (r) {
      const want = q.get('lang') === 'en' || q.get('lang') === 'el' ? q.get('lang') as 'el' | 'en' : r.lang;
      const own = new URLSearchParams(r.params);
      own.delete('lang');
      if (r.page === 'list') { own.delete('limit'); own.delete('order'); }
      let c = l.clean(r.page, own, want);
      if (r.page === 'article') { const a = r.params.get('a'); const p = a && l.articlePath(a, want); if (p) c = p + (c?.includes('?') ? c.slice(c.indexOf('?')) : ''); }
      target = c;
    }
    if (!target) target = encodePath(dec) + url.search;
  }
  const now = url.pathname + url.search;
  if (same(target, now) && host === url.host) return null;
  // the same host: a path (the server behind the tunnel sees http); another host: https
  return { status: 301, location: host === url.host ? target : `https://${host}${target}` };
}

/** A path as sent: every segment percent-encoded, a «+» kept (REDIRECTS §3). */
const encodePath = (p: string) => p.split('/').map((s) => encodeURIComponent(s).replace(/%2B/g, '+')).join('/');
/** Two addresses alike once decoded (a raw UTF-8 path and its percent-encoded form are the same page). */
function same(a: string, b: string) {
  const d = (x: string) => { const u = new URL(x, 'https://x'); let p = u.pathname; try { p = decodeURIComponent(p); } catch { /* as is */ } return p + '?' + new URLSearchParams(u.search).toString(); };
  return d(a) === d(b);
}
