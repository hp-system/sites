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

/** `live`: what the bridge needs before Theo's scripts run (live mode only, lib/live.ts): JSON, `<` escaped. */
export function render(page: string, opts: { indexable: boolean; live?: unknown }): string {
  let html = cache.get(page);
  if (html === undefined) {
    html = readFileSync(join(DIR, page), 'utf8');
    cache.set(page, html);
  }
  const tags = (opts.indexable ? '' : '\n  <meta name="robots" content="noindex, nofollow">') +
    (opts.live !== undefined ? `\n  <script>window.RWLive=${JSON.stringify(opts.live).replace(/</g, '\\u003c')}</script>` : '') +
    '\n  <script src="/_rw/bridge.js"></script>';
  const i = html.search(/<head[^>]*>/i);
  if (i < 0) return html;
  const end = html.indexOf('>', i) + 1;
  return html.slice(0, end) + tags + html.slice(end);
}
