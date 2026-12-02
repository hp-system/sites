// The page list every rule check runs on — never a sample (Sergei 2026-12-02: «ты говоришь что проверил все
// страницы, но на самом деле нет»). Two sources, joined:
//   1. every path of the page registry (src/data/page-registry.json) in every language it has;
//   2. every same-language link found on those pages and on the pages they lead to (articles, areas, services …),
//      with at most PROPS property pages per language (they share one template; a few prove it).
// The result carries the coverage numbers, so a report can say «N pages of N» instead of «all».
import { readFileSync } from 'node:fs';

export const LANGS = ['el', 'en', 'ru', 'de', 'tr', 'he', 'bg', 'ro', 'sr'];
const PROPS = 3;
// a property page: «<prefix>/<property slug>/<id>» (lib/i18n.ts propertyUrl); the slugs are read from i18n.ts so a renamed
// slug cannot silently drop property pages out of the checks
const PROP_SLUGS = [...readFileSync(new URL('../../src/lib/i18n.ts', import.meta.url), 'utf8').matchAll(/property:\s*'([^']+)'/g)].map((m) => m[1]);
const IS_PROP = (path) => { const s = path.split('/').filter(Boolean); const i = s.length - 2; return i >= 0 && PROP_SLUGS.includes(decodeURI(s[i])) && /^(?:[A-Z]{1,3}-?)?\d{1,6}$/.test(s[i + 1]); };   // id: 6335 or HP-6335 (REF_RE of lib/api.ts, upper case: bg lists share the slug, «do-50000» is a list)
const SKIP = /^\/(?:api|_astro|_image|skeleton|login|member|viewing-order|favicon|apple-touch|robots|sitemap)/;

const langOf = (path) => {
  const seg = path.split('/')[1] ?? '';
  return LANGS.includes(seg) && seg !== 'el' ? seg : 'el';
};

/** Registry paths, by language. */
export function registryPaths(file = new URL('../../src/data/page-registry.json', import.meta.url)) {
  const reg = JSON.parse(readFileSync(file, 'utf8'));
  const out = [];
  for (const p of reg.pages) {
    if (!p.paths || p.status === 'dropped') continue;
    for (const [lang, path] of Object.entries(p.paths)) if (typeof path === 'string' && path.startsWith('/')) out.push({ id: p.id, lang, path });
  }
  return out;
}

/**
 * Crawl `base` from the registry paths. `fetchHtml(url)` returns { status, html }.
 * Returns { pages: [{ path, lang, kind }], coverage: { lang: { pages, registry, registryFound, props } }, missing: [...] }.
 */
export async function collectPages(base, fetchHtml, { maxPages = 2000, concurrency = 8 } = {}) {
  const reg = registryPaths();
  const seen = new Map();            // path → { lang, kind, status }
  const props = Object.fromEntries(LANGS.map((l) => [l, 0]));
  const queue = [];
  const add = (path, from) => {
    path = decodeURI(path).replace(/\/+$/, '') || '/';
    if (seen.has(path) || SKIP.test(path) || /\.[a-z0-9]{2,5}$/i.test(path)) return;
    const lang = langOf(path);
    if (from && langOf(from) !== lang) return;        // stay in the language we came from
    const prop = IS_PROP(path);
    if (prop) { if (props[lang] >= PROPS) return; props[lang]++; }
    seen.set(path, { lang, kind: prop ? 'property' : 'page', status: 0 });
    queue.push(path);
  };
  for (const r of reg) add(r.path, null);
  for (const l of LANGS) add(l === 'el' ? '/' : `/${l}`, null);

  const work = async () => {
    while (queue.length && seen.size <= maxPages) {
      const path = queue.shift();
      let res;
      try { res = await fetchHtml(base + encodeURI(path)); } catch { res = { status: 0, html: '' }; }
      seen.get(path).status = res.status;
      if (res.status !== 200) continue;
      for (const m of res.html.matchAll(/href="(\/[^"#?]*)"/g)) add(m[1], path);
    }
  };
  // a crawl runs until no worker finds anything new
  while (queue.length) await Promise.all(Array.from({ length: concurrency }, work));

  const pages = [...seen].filter(([, v]) => v.status === 200).map(([path, v]) => ({ path, lang: v.lang, kind: v.kind }));
  const regSet = new Set(reg.map((r) => decodeURI(r.path).replace(/\/+$/, '') || '/'));
  const ok = new Set(pages.map((p) => p.path));
  const missing = [...regSet].filter((p) => !ok.has(p)).map((p) => ({ path: p, status: seen.get(p)?.status ?? 'not crawled' }));
  const coverage = {};
  for (const l of LANGS) {
    const inReg = reg.filter((r) => r.lang === l).length;
    coverage[l] = {
      pages: pages.filter((p) => p.lang === l).length,
      registry: inReg,
      registryFound: reg.filter((r) => r.lang === l && ok.has(decodeURI(r.path).replace(/\/+$/, '') || '/')).length,
      props: pages.filter((p) => p.lang === l && p.kind === 'property').length,
    };
  }
  return { pages, coverage, missing };
}
