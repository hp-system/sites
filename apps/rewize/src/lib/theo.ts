// Theo's pages (theo/*.html), read once and served unchanged except for two tags added at the top of <head>:
//   - <meta name="robots" content="noindex, nofollow"> when the site is not indexable (lib/site.ts);
//   - <script src="/_rw/bridge.js"> before Theo's own scripts: the hook through which later stages connect
//     his pages to the CRM without editing them (D-20261211-SS-1).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DIR = resolve(process.env.THEO_DIR || 'theo');
const cache = new Map<string, string>();

export const PAGES: Set<string> = new Set(
  existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.html')) : [],
);

// Theo's home is mix.html (his index.html only redirects to it).
export function pageFor(path: string): string | null {
  const p = path.replace(/^\/+/, '');
  if (p === '' || p === 'index.html') return 'mix.html';
  return PAGES.has(p) ? p : null;
}

/** Theo's page as he wrote it (read once). */
export function template(page: string): string {
  let html = cache.get(page);
  if (html === undefined) {
    html = readFileSync(join(DIR, page), 'utf8');
    cache.set(page, html);
  }
  return html;
}

/** The page a clean address shows (window.RWRouteInit) and the version of /_rw/routes.js. */
export interface RouteInit { init: { page: string; params: string; lang: 'el' | 'en' }; v: string }

/** `live`: what the bridge needs before Theo's scripts run (live mode only, lib/live.ts): JSON, `<` escaped. */
export function render(page: string, opts: { indexable: boolean; live?: unknown; route?: RouteInit }): string {
  return stitch(template(page), opts);
}

/**
 * The per-request tags, right after `<head>`: the robots guard, window.RWLive, the bridge. Used for today's pages and
 * for server-rendered ones (lib/ssr): `robots`, the robots tag Theo's rw-seo.js wrote in the server render, takes the
 * guard's place on an indexable host (elsewhere the guard is stricter and his script overwrites it in the browser).
 */
export function stitch(html: string, opts: { indexable: boolean; live?: unknown; robots?: string; route?: RouteInit }): string {
  // Clean addresses (RW_CLEAN_URLS, sites #642): <base href="/"> first, so his relative URLs (app.css, data/…,
  // list.html) resolve from the root under /akinito/<id>; then the page and its parameters (window.RWRouteInit) and
  // the address tables (/_rw/routes.js) the bridge needs to define RWRoute before his rw-route.js runs.
  const route = opts.route
    ? '\n  <base href="/">' +
      `\n  <script>window.RWRouteInit=${JSON.stringify(opts.route.init).replace(/</g, '\\u003c')}</script>` +
      `\n  <script src="/_rw/routes.js?v=${opts.route.v}"></script>`
    : '';
  const tags = route + (opts.indexable ? (opts.robots ? '\n  ' + opts.robots : '') : '\n  <meta name="robots" content="noindex, nofollow">') +
    (opts.live !== undefined ? `\n  <script>window.RWLive=${JSON.stringify(opts.live).replace(/</g, '\\u003c')}</script>` : '') +
    '\n  <script src="/_rw/bridge.js"></script>';
  const i = html.search(/<head[^>]*>/i);
  if (i < 0) return html;
  const end = html.indexOf('>', i) + 1;
  return html.slice(0, end) + tags + html.slice(end);
}
