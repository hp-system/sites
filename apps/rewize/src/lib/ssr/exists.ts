// Not-found decisions from the data, before a render (plan readiness-20261218-plan-rewize-ssr §3.1 exists.ts, §5 phase 3;
// sites #640). With RW_SSR=1 a page whose subject is not there answers HTTP 404 (and noindex); everything else 200.
//
//   property  ?id=<n>        the listing is in the visitor's set (catalog.ts: GR → the Greek set), the same set the
//                            renderer's fetch reads (data-local.ts); demo mode: Theo's data/property/<n>.json
//   area      ?a=<slug>      the slug is in Theo's areas file of the page's language (i18n.js RWI18n.data)
//   article   ?a=<slug>      Greek: the slug is a Greek article; English: an English one, or a Greek one (article.js
//                            then shows the Greek text)
//   blog      ?cat=<c>       the category is in the language's blog.json (blog.js would show every article instead;
//                            the plan's route table makes an unknown category a 404)
//   seo       ?k=…&p=…       not decided here: his seo.js resolves kinds through aliases and places through the
//                            catalogue, and his verdict is the render's (RWSeo.notFound); 'unknown'
// 'unknown' also where his script picks a default (property, area or article without its parameter): the render's
// verdict (RWSeo.notFound) decides. ssr.ts counts every case where the two disagree (/healthz ssr.existsMismatch).
// Only what a guest may see is read: ids and slugs, never a listing's fields.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type Verdict = 'yes' | 'no' | 'unknown';

const THEO = resolve(process.env.THEO_DIR || 'theo');
const files = new Map<string, any>();
function theoJson(rel: string): any {
  if (!files.has(rel)) {
    let v: any = null;
    try { v = JSON.parse(readFileSync(join(THEO, 'data', rel), 'utf8')); } catch { /* absent → nothing is there */ }
    files.set(rel, v);
  }
  return files.get(rel);
}
/** i18n.js RWI18n.data(): the English file for areas, blog and articles */
const inLang = (rel: string, lang: 'el' | 'en') => (lang === 'en' ? `en/${rel}` : rel);

/** The listing ids of the visitor's set (ssr.ts: catalog.ts docs + idOf), or null in demo mode (no public DB). */
export type ListingIds = (country: string | null) => Promise<Set<number> | null>;

/** The page's language as his i18n.js reads it on today's file-name URLs. */
export const langOf = (q: URLSearchParams): 'el' | 'en' => (q.get('lang') === 'en' ? 'en' : 'el');

/** Whether the subject of `page` (Theo's name without .html) with this query exists for this visitor. */
export async function exists(page: string, q: URLSearchParams, country: string | null, listingIds: ListingIds): Promise<Verdict> {
  const lang = langOf(q);
  if (page === 'property') {
    const raw = q.get('id');
    if (!raw) return 'unknown';
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) return 'unknown';   // property.js falls back to a sample: his verdict
    const ids = await listingIds(country);
    if (ids) return ids.has(id) ? 'yes' : 'no';
    return existsSync(join(THEO, 'data', 'property', `${id}.json`)) ? 'yes' : 'no';
  }
  if (page === 'area') {
    const slug = q.get('a');
    if (!slug) return 'unknown';
    const list = theoJson(inLang('areas.json', lang));
    return Array.isArray(list) && list.some((a: any) => a?.slug === slug) ? 'yes' : 'no';
  }
  if (page === 'article') {
    const slug = q.get('a');
    if (!slug) return 'unknown';
    const has = (rel: string) => (theoJson(rel)?.articles ?? []).some((a: any) => a?.slug === slug);
    return has(inLang('blog.json', lang)) || (lang === 'en' && has('blog.json')) ? 'yes' : 'no';
  }
  if (page === 'blog') {
    const cat = q.get('cat');
    if (!cat) return 'yes';
    const cats = theoJson(inLang('blog.json', lang))?.cats ?? {};
    return Object.prototype.hasOwnProperty.call(cats, cat) ? 'yes' : 'no';
  }
  return page === 'seo' ? 'unknown' : 'yes';
}
