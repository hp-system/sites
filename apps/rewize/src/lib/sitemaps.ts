// The sitemaps (plan readiness-20261218-plan-rewize-ssr §5 phase 6, sites #643), at rewize.com's clean addresses
// (routes.ts); served only with RW_CLEAN_URLS=1, else 404 as today.
//   /sitemap.xml             the index of the five below
//   /sitemap-pages.xml       home, list, the company pages, the legal texts (rw-seo.js routes and docs)
//   /sitemap-listings.xml    every listing of the full set (the set Google gets, D-20261221-SS-1 §2)
//   /sitemap-areas.xml       /areas and every area guide
//   /sitemap-search.xml      the search pages (/akinita/<kind>/<place>) his seo.js indexes (3 listings or more)
//   /sitemap-categories.xml  the same as sitemap-search.xml: the name rewize.com and Theo's robots.txt use
//   /sitemap-blog.xml        the blog, its categories, the articles and the guides
// Each address with its language pairs (xhtml:link el, en, x-default) where it has an English twin, and a real
// lastmod: a listing's updatedAt, an article's `updated` or `date`, the catalogue's changedAt day for the pages
// drawn from the catalogue; none where there is no date.
// Only indexable addresses. The pages his scripts can mark noindex (seo.js: a search with fewer than three listings;
// blog.js: a category with fewer than three articles; guide.js: an English guide with too few English articles) are
// read from the server render of that page, for the full set (its robots tag and status; ssr.ts probe), and left out
// when noindex or 404. A page whose render is not known yet is rendered in the background and enters the sitemap once
// it is: the pre-warm renders them all after a data change (RW_SSR=1 is needed). The other pages (home, list, his
// fixed pages, legal texts, every listing, area and article of the catalogue) have no noindex rule of their own
// (rw-seo.js): they are listed as they are. A listing in the catalogue is for sale or rent (sold ones leave it).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { links, tables } from './routes';
import { docs, changedAt } from './catalog';
import { idOf } from './crm-listing';
import { probe } from './ssr/ssr';

const ORIGIN = 'https://rewize.com';
const THEO = resolve(process.env.THEO_DIR || 'theo');
const json = (rel: string) => JSON.parse(readFileSync(join(THEO, 'data', rel), 'utf8'));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = (s: unknown) => { const d = s ? new Date(String(s)) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null; };

export const NAMES = ['pages', 'listings', 'areas', 'search', 'blog'] as const;
export type Name = (typeof NAMES)[number] | 'categories';

/** One address of a sitemap: Theo's page + query (Greek), whether it has an English twin, its lastmod. */
interface Item { page: string; q: Record<string, string>; en: boolean; enQ?: Record<string, string>; lastmod: string | null; check?: boolean }

/** The design addresses of a sitemap (before the indexability check). */
async function items(name: Name): Promise<Item[]> {
  const T = tables();
  const hub = day(changedAt());
  if (name === 'pages') {
    const out: Item[] = [{ page: 'mix', q: {}, en: true, lastmod: hub }, { page: 'list', q: {}, en: true, lastmod: hub }];
    for (const p of Object.keys(T.routes)) if (!['index', 'mix', 'list', 'areas', 'blog'].includes(p)) out.push({ page: p, q: {}, en: true, lastmod: p === 'prices' ? hub : null });
    for (const [d, file] of Object.entries(T.docFile as Record<string, string>)) out.push({ page: file, q: { doc: d }, en: true, lastmod: null });
    return out;
  }
  if (name === 'listings') {
    const ds = await docs(null);
    // no public DB and no fixture: Theo's demo listings (no dates)
    if (!ds) return (json('listings.json').listings ?? []).map((l: any) => ({ page: 'property', q: { id: String(l.id) }, en: true, lastmod: null }));
    return ds.map((d) => ({ id: idOf(d), d })).filter((x) => x.id).map(({ id, d }) => ({ page: 'property', q: { id: String(id) }, en: true, lastmod: day(d.updatedAt) }));
  }
  if (name === 'areas') {
    const en = new Set(json('en/areas.json').map((a: any) => a.slug));
    return [{ page: 'areas', q: {}, en: true, lastmod: hub }, ...json('areas.json').map((a: any) => ({ page: 'area', q: { a: a.slug }, en: en.has(a.slug), lastmod: hub }))];
  }
  if (name === 'search' || name === 'categories') {
    const seo = readFileSync(join(THEO, 'seo.js'), 'utf8');
    const keys = (n: string) => { const m = new RegExp(`\\nconst ${n} = \\{\\n([\\s\\S]*?)\\n\\};`).exec(seo); return m ? [...m[1].matchAll(/^ {2}(?:'([^']+)'|([\w-]+)):/gm)].map((x) => x[1] || x[2]) : []; };
    const places = [...new Set([...keys('OWN'), ...json('areas.json').map((a: any) => a.slug)])];
    const out: Item[] = [];
    for (const k of keys('KINDS')) for (const p of places) out.push({ page: 'seo', q: { k, p }, en: true, lastmod: hub, check: true });
    return out;
  }
  // blog
  const el = json('blog.json'), en = json('en/blog.json');
  const enById = new Map(en.articles.map((a: any) => [a.id, a]));
  const elIds = new Set(el.articles.map((a: any) => a.id));
  const out: Item[] = [{ page: 'blog', q: {}, en: true, lastmod: null }];
  for (const c of Object.keys(el.cats)) out.push({ page: 'blog', q: { cat: c }, en: true, lastmod: null, check: true });
  for (const a of el.articles) out.push({ page: 'article', q: { a: a.slug }, en: enById.has(a.id), enQ: enById.has(a.id) ? { a: (enById.get(a.id) as any).slug } : undefined, lastmod: day(a.updated || a.date) });
  // English articles without a Greek one: their own entry, English only
  for (const a of en.articles) if (!elIds.has(a.id)) out.push({ page: 'article', q: { a: a.slug, lang: 'en' }, en: false, lastmod: day(a.updated || a.date) });
  for (const [g] of T.guides as [string, string][]) out.push({ page: 'guide', q: { g }, en: true, lastmod: null, check: true });
  return out;
}

/** The pages the sitemaps probe (page, query with lang): rendered in the background by the pre-warm (ssr.ts). */
export async function warmPages(): Promise<[string, URLSearchParams][]> {
  const out: [string, URLSearchParams][] = [];
  for (const name of ['search', 'blog'] as const) {
    for (const it of await items(name)) {
      if (!it.check) continue;
      if (it.q.lang !== 'en') out.push([it.page, new URLSearchParams(it.q)]);
      if (it.en || it.q.lang === 'en') out.push([it.page, new URLSearchParams({ ...(it.enQ ?? it.q), lang: 'en' })]);
    }
  }
  return out;
}

interface Url { loc: string; alt: { el?: string; en?: string } | null; lastmod: string | null }

/** The addresses of one sitemap: indexable ones only (see the header). */
export async function urls(name: Name): Promise<Url[]> {
  const l = links();
  const out: Url[] = [];
  for (const it of await items(name)) {
    const enOnly = it.q.lang === 'en';
    const q = new URLSearchParams(it.q);
    q.delete('lang');
    const elPath = enOnly ? null : l.clean(it.page, q, 'el');
    const enQ = new URLSearchParams(it.enQ ?? Object.fromEntries(q));
    const enPath = it.en || enOnly ? l.clean(it.page, enQ, 'en') : null;
    const pick = async (path: string | null, lang: 'el' | 'en') => {
      if (!path) return false;
      if (!it.check) return true;
      const v = await probe(it.page, lang === 'en' ? new URLSearchParams([...enQ, ['lang', 'en']]) : q);
      return !!v && v.status === 200 && !/noindex/i.test(v.robots || '');
    };
    const [okEl, okEn] = await Promise.all([pick(elPath, 'el'), pick(enPath, 'en')]);
    const alt = okEl && okEn ? { el: ORIGIN + elPath, en: ORIGIN + enPath } : null;
    if (okEl) out.push({ loc: ORIGIN + elPath, alt, lastmod: it.lastmod });
    if (okEn) out.push({ loc: ORIGIN + enPath, alt, lastmod: it.lastmod });
  }
  return out;
}

export async function sitemapXml(name: Name): Promise<string> {
  const us = await urls(name);
  const body = us.map((u) => {
    const alt = u.alt ? `\n    <xhtml:link rel="alternate" hreflang="el" href="${esc(u.alt.el!)}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${esc(u.alt.en!)}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(u.alt.el!)}"/>` : '';
    return `  <url>\n    <loc>${esc(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}${alt}\n  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
}

export function indexXml(): string {
  const hub = day(changedAt());
  const maps = NAMES.map((n) => `  <sitemap>\n    <loc>${ORIGIN}/sitemap-${n}.xml</loc>${hub ? `\n    <lastmod>${hub}</lastmod>` : ''}\n  </sitemap>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps}\n</sitemapindex>\n`;
}
