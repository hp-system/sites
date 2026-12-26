// The pages the sitemap lists, moved out of src/pages/sitemap.xml.ts (unchanged) so that /llms.txt links exactly
// the same URLs: one list, two outputs. The rules and their history are in the head of sitemap.xml.ts.
import { redirectFor } from './redirects';
import { hreflangs, hreflangsBy, propertyUrl, type Lang } from './i18n';
import { allProperties, refOf } from './api';
import { facetUrl, FACETS, PAIRS, matches, minLive, type Query } from './listing';
import { PAGE_KEYS, pageExists, pageLangs, contentUrl, TAKEN_OVER } from './pages';
import { BUILD_DAY, ORIGIN } from './seo';
import { AREA_PAGES, areaPath } from '../content/areas/en';
import { CATEGORIES, allArticles, articleUrl, categoryUrl, inCategory } from './articles';
import { allInfoPages, infoLastmod } from './infopages';
import { servedSpecGroups } from './seo-pages';
import { sitemapProperties } from './sitemap-last';

export type Page = {
  /** Ανεξάρτητο γλώσσας, όπως το `path` του Base.astro. Το prefix το βάζει το hreflangs(). */
  path?: string;
  /**
   * Για σελίδες με ΔΙΑΦΟΡΕΤΙΚΟ slug ανά γλώσσα (η λίστα και τα θέματά της).
   * Το κοινό `hreflangs(path)` κολλάει το ΙΔΙΟ string σε κάθε πρόθεμα και θα
   * παρήγε `/en/ακινητα` — δέκα URL που δίνουν 404, δηλωμένα ως εναλλακτικές
   * μεταξύ τους. Η Google απορρίπτει τότε ΟΛΟΚΛΗΡΟ το σύμπλεγμα.
   */
  pathFor?: (l: Lang) => string;
  /** B-16: only these languages (a content page with its own text in some languages only). */
  langs?: Lang[];
  lastmod: string;
  /** #160 spec rule 10: a listing page (its facet keys) is in the sitemap only when it is
   *  indexable, i.e. it has enough live listings — the same test as the page's robots tag. */
  facetKeys?: string[];
};

const PAGES: Page[] = [
  { path: '/', lastmod: BUILD_DAY },

  // ── Η ΛΙΣΤΑ ΚΑΙ ΟΙ ΘΕΜΑΤΙΚΕΣ ΣΕΛΙΔΕΣ ────────────────────────────────────
  // Μπαίνουν ΜΟΝΟ όσες είναι indexable — γυμνή λίστα, ένα θέμα, εγκεκριμένο
  // ζεύγος. Ό,τι έχει παραμέτρους (τιμή, ταξινόμηση, σελίδα >1) δηλώνει
  // `noindex` και δεν έχει θέση εδώ: το sitemap είναι πρόταση προς τη Google,
  // και δεν προτείνουμε σελίδες που της λέμε ταυτόχρονα να αγνοήσει.
  { pathFor: (l) => facetUrl(l), lastmod: BUILD_DAY },
  ...FACETS.map((f) => ({ pathFor: (l: Lang) => facetUrl(l, f.key), lastmod: BUILD_DAY, facetKeys: [f.key] })),
  ...PAIRS.map(([a, b]) => ({ pathFor: (l: Lang) => facetUrl(l, a, b), lastmod: BUILD_DAY, facetKeys: [a, b] })),

  // B-16: the content pages, each only in the languages where it has its own text (English
  // fallbacks under other prefixes carry a canonical to the original and stay out).

  // Area and category pages — English only until the translation phase (George 20/10/2026).
  ...AREA_PAGES.map((p) => ({ pathFor: () => areaPath(p.slug), langs: ['en'] as Lang[], lastmod: BUILD_DAY })),

];

/**
 * Content pages and info pages. An older content page whose English URL is now served
 * by an info page (or moved to one) keeps only its other languages here.
 */
async function contentPages(): Promise<Page[]> {
  const info = await allInfoPages();
  const keys = PAGE_KEYS.filter(pageExists);
  // contentUrl(k, 'en') already is the info page's URL where one took over (EN_URL, and the
  // same-path pages contact/sell/services): the cluster keeps its English member, and that
  // info page is not listed a second time on its own.
  // #262: the Greek info page at George's Greek URL is the Greek member of that cluster too (contentUrl(k, 'el'))
  const covered = new Set(keys.flatMap((k) => (Object.keys(TAKEN_OVER) as Lang[]).map((l) => contentUrl(k, l))));   // #265: + Russian; B4: every language with own info pages
  const old: Page[] = keys.map((k) => ({ pathFor: (l: Lang) => contentUrl(k, l), langs: pageLangs(k), lastmod: BUILD_DAY }));
  // #94: translations of one info page (same `key`) are one entry with their alternates.
  const own: Page[] = [];
  const done = new Set<string>();
  for (const p of info.filter((x) => !covered.has(x.data.path))) {
    if (p.data.key && done.has(p.data.key)) continue;
    if (p.data.key) done.add(p.data.key);
    const group = p.data.key ? info.filter((x) => x.data.key === p.data.key) : [p];
    if (group.some((x) => covered.has(x.data.path))) continue;   // its cluster is listed with the content page
    // raw paths, as every other entry: the sitemap encodes them once on output
    const at = new Map(group.map((x) => [x.data.lang as Lang, x.data.path]));
    own.push({ pathFor: (l: Lang) => at.get(l) ?? p.data.path, langs: [...at.keys()], lastmod: infoLastmod(p, BUILD_DAY) });
  }
  return [...old, ...own];
}

/** Articles and their category lists — English only for now; list page 2+ is noindex, so left out. */
async function articlePages(): Promise<Page[]> {
  const day = (iso: string) => (Date.parse(iso) ? new Date(iso).toISOString().slice(0, 10) : BUILD_DAY);
  const lists: Page[] = [];
  for (const c of CATEGORIES) {
    if ((await inCategory(c.key)).length) lists.push({ pathFor: () => categoryUrl(c.key), langs: ['en'] as Lang[], lastmod: BUILD_DAY });
  }
  const arts = (await allArticles()).map((a) => ({
    pathFor: () => articleUrl(a), langs: ['en'] as Lang[], lastmod: day(a.data.updated || a.data.published),
  }));
  return [...lists, ...arts];
}

/**
 * ΟΙ ΚΑΡΤΕΛΕΣ ΤΩΝ ΑΚΙΝΗΤΩΝ — Ο ΚΥΡΙΟΣ ΟΓΚΟΣ, ΚΑΙ ΕΛΕΙΠΕ ΟΛΟΚΛΗΡΟΣ.
 *
 * 🪤 ΓΙΑΤΙ ΟΧΙ ΤΟ `GET /site/sitemap` ΤΟΥ API, ΠΟΥ ΕΙΝΑΙ ΦΤΙΑΓΜΕΝΟ ΓΙ' ΑΥΤΟ.
 *    Μετρήθηκε: επιστρέφει **773** αναγνωριστικά ενώ δημόσια είναι **525**. Τα 248
 *    της διαφοράς δεν σερβίρονται — θα δηλώναμε στη Google 248 × 9 γλώσσες = **2.232
 *    διευθύνσεις που γυρίζουν 404**. Το ίδιο αρχείο γράφτηκε για να ΜΗΝ το κάνει αυτό.
 *    ⇒ Πηγή αλήθειας είναι ό,τι **σερβίρει** το site, δηλαδή το `allProperties`, που
 *    έχει ήδη μέσα και το φίλτρο των δοκιμαστικών (`isRealProperty`).
 *
 * 📅 ΤΟ `lastmod` ΕΙΝΑΙ ΑΛΗΘΙΝΟ, ΑΝΑ ΑΚΙΝΗΤΟ. Ίδια ημερομηνία παντού είναι ακριβώς το
 *    ελάττωμα που περιγράφει η κορυφή αυτού του αρχείου: η Google μαθαίνει να μην την
 *    εμπιστεύεται και σταματά να ξαναπερνά όταν αλλάζει κάτι στ' αλήθεια.
 */
async function propertyPages(): Promise<{ pages: Page[]; live: boolean } | null> {
  // B3 (sites#578): a failed or cold pull no longer empties this part — the last good list is used
  // (memory, then the file on the volume); with none, null, and the route answers 503.
  const got = await sitemapProperties(async () => (await allProperties()).map((it) => {
    const upd = it.updatedAt ?? it.createdAt ?? '';
    return { ref: refOf(it), lastmod: /^\d{4}-\d{2}-\d{2}/.test(upd) ? upd.slice(0, 10) : BUILD_DAY };
  }));
  if (!got) return null;
  return { pages: got.items.map((p) => ({ pathFor: (l: Lang) => propertyUrl(l, p.ref), lastmod: p.lastmod })), live: got.source === 'live' };
}

/** #152: a URL the redirect engine moves away (301) or drops (410) never goes into the sitemap. */
export function stays(page: Page): boolean {
  const first = page.pathFor ? page.pathFor((page.langs?.[0] ?? 'en') as Lang) : page.path ?? '/';
  return !redirectFor(first);
}

/** Τα URL περιέχουν ελληνικά/κυριλλικά slugs — χωρίς αυτό βγαίνει άκυρο XML. The sitemap's <loc> and /llms.txt use it. */
export const loc = (path: string): string => ORIGIN + encodeURI(path);

/** Every language version of a page: its hreflang set (x-default included, as in the sitemap). */
export function alternates(page: Page): { lang: string; href: string }[] {
  return page.pathFor ? hreflangsBy(page.pathFor, page.langs) : hreflangs(page.path ?? '/');
}

/** #160: drop the listing pages below the spec's threshold (anonymous set, no country rule, as on
 *  the page). If the CRM cannot be reached, the facet pages stay as they are. */
async function liveFacets(pages: Page[]): Promise<Page[]> {
  let items: Awaited<ReturnType<typeof allProperties>>;
  try { items = await allProperties(); } catch { return pages; }
  return pages.filter((p) => {
    if (!p.facetKeys) return true;
    const q: Query = Object.assign({}, ...p.facetKeys.map((k) => FACETS.find((f) => f.key === k)?.q ?? {}));
    return items.filter((it) => matches(it, q)).length >= minLive(p.facetKeys);
  });
}

/** The pages without the property cards: lists, content, articles (the property cards are added by allPages). */
async function basePages(): Promise<Page[]> {
  return [...(await liveFacets(PAGES)), ...(await contentPages()), ...(await articlePages())].filter(stays);
}

/**
 * The guides and own pages served from the spec data (lib/seo-pages servedSpecGroups) that no other list has.
 * SEO crawl 2026-11-11: /en/buying-property-in-greece and /en/property-in-greece are linked from every page and
 * answered 200 + index, but were not in the sitemap (34 URLs in 9 languages).
 */
function specPages(pages: Page[]): Page[] {
  const have = new Set<string>();
  for (const p of pages) for (const a of alternates(p)) have.add(decodeURI(a.href));
  const out: Page[] = [];
  for (const g of servedSpecGroups()) {
    if ([...g.at.values()].some((x) => have.has(x))) continue;
    const page: Page = { pathFor: (l: Lang) => g.at.get(l) ?? [...g.at.values()][0], langs: [...g.at.keys()], lastmod: BUILD_DAY };
    if (stays(page)) out.push(page);
  }
  return out;
}

/** Every page of the sitemap but the property cards — what /llms.txt chooses from. Never null: no CRM needed. */
export async function sitePages(): Promise<Page[]> {
  const base = await basePages();
  return [...base, ...specPages(base)];
}

/** Every page of the sitemap, in its order; null when there is no property list at all (the sitemap answers 503). */
export async function allPages(): Promise<{ pages: Page[]; live: boolean } | null> {
  const props = await propertyPages();
  if (!props) return null;
  const pages = [...(await basePages()), ...props.pages.filter(stays)];
  return { pages: [...pages, ...specPages(pages)], live: props.live };
}
