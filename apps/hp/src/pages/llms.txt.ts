// ═══════════════════════════════════════════════════════════════════════════
// /llms.txt — what AI assistants read to describe and link Halkidiki Properties (llmstxt.org).
//
// Problem: the old site has one (George's text); the new site answered 404, so an assistant that reads it after the
// switch would find nothing (Sergei 2026-12-25).
// Solution: George's text, built from the site's own data:
//   · the sentences are his, word for word; the facts in them (phone, e-mail, address, founding year, G.E.MI.,
//     languages) come from the same sources as the footer and the contact page (lib/company, brand config, i18n);
//   · the links are the pages of his old file as the new site has them: each page's URLs are the sitemap's own
//     (lib/sitemap-pages — one list for both), so a language is listed only where the page has its own text there,
//     and a list page only while the sitemap lists it (enough listings);
//   · each link title is the page's own H1 in that language (the spec page, the info page or the content page,
//     in the router's order) — nothing is translated here.
// Rejected: a static file in public/ — it would not follow the sitemap (facets come and go with the listings,
// languages are added) and could link a 404 or an English fallback page.
// On a preview host the response carries the middleware's X-Robots-Tag noindex, like every other response; the
// URLs are the production ones, as in the sitemap.
// ═══════════════════════════════════════════════════════════════════════════
import type { APIRoute } from 'astro';
import { isProd } from '../lib/seo';
import { LANGS, LANG_NAME, PUBLISHED, type Lang } from '../lib/i18n';
import { brand } from '../brand/index';
import { company } from '../lib/company';
import { specByPath } from '../lib/seo-pages';
import { findInfoPage } from '../lib/infopages';
import { PAGE_KEYS, contentUrl, pageContent } from '../lib/pages';
import { sitePages, alternates, loc } from '../lib/sitemap-pages';

export const prerender = false;

/**
 * The pages of George's old file, in his order, each named by one of its URLs on the new site (the old URL
 * 301s there; `same` puts two links on one line, as his «About us · Contact»). The tax article moved into the
 * buying guide (P19); Greek keeps its own tax page too, which the old Greek line linked.
 */
const ENTRIES: { path: string; same?: string }[] = [
  { path: '/en/properties' },
  { path: '/en/property-in-greece' },
  { path: '/en/buying-property-in-greece' },
  { path: '/φοροι-ακινητων' },
  { path: '/en/halkidiki-property-prices' },
  { path: '/en/properties/homes-for-sale' },
  { path: '/en/properties/kassandra' },
  { path: '/en/properties/sithonia' },
  { path: '/en/properties/aristotelis' },
  { path: '/en/properties/nea-propontida' },
  { path: '/en/sell' },
  { path: '/en/about-us', same: '/en/contact' },
];

/** English first, as in the old file; then the site's own language order. */
const ORDER: Lang[] = (['en', ...LANGS.filter((l) => l !== 'en')] as Lang[]).filter((l) => PUBLISHED.includes(l));

/** The H1 the page at `path` shows in `lang`: the spec page, else the info page, else the content page. */
async function h1Of(path: string, lang: Lang): Promise<string | undefined> {
  const spec = specByPath(path);
  if (spec && spec.lang === lang && spec.h1) return spec.h1;
  const info = await findInfoPage(path);
  if (info && info.data.lang === lang && info.data.h1) return info.data.h1;
  const key = PAGE_KEYS.find((k) => contentUrl(k, lang) === path);
  return key ? pageContent(key, lang)?.h1 : undefined;
}

/** Each language's URL of the sitemap page that has `path` among its language versions. */
function clusters(pages: Awaited<ReturnType<typeof sitePages>>): Map<string, Map<Lang, string>> {
  const by = new Map<string, Map<Lang, string>>();
  for (const p of pages) {
    const at = new Map<Lang, string>();
    for (const a of alternates(p)) if (a.lang !== 'x-default') at.set(a.lang as Lang, a.href);
    for (const href of at.values()) if (!by.has(href)) by.set(href, at);
  }
  return by;
}

async function body(): Promise<string> {
  const co = await company();
  const at = clusters(await sitePages());
  const link = async (path: string | undefined, lang: Lang) => {
    if (!path) return '';
    const h1 = await h1Of(path, lang);
    return h1 ? `[${h1}](${loc(path)})` : '';
  };
  const sections: string[] = [];
  for (const lang of ORDER) {
    const rows: string[] = [];
    for (const e of ENTRIES) {
      const parts = [await link(at.get(e.path)?.get(lang), lang), ...(e.same ? [await link(at.get(e.same)?.get(lang), lang)] : [])].filter(Boolean);
      if (parts.length) rows.push(`- ${parts.join(' · ')}`);
    }
    if (rows.length) sections.push(`## ${LANG_NAME[lang]}\n\n${rows.join('\n')}`);
  }
  // the office address in Latin letters, as the contact page shows it (InfoPage addrLatin)
  const a = brand.addressLatin ?? { street: brand.address.street, city: brand.address.city, country: brand.address.country };
  return `# ${brand.name}

> Real estate agency for Halkidiki (Chalkidiki), Greece, since ${co.foundedYear}: villas, houses, maisonettes, apartments, land and hotels for sale in Kassandra, Sithonia, Aristotelis (Mount Athos area) and Nea Propontida. Own photos and verified listings. Office: ${a.street} ${co.postalCode}, ${a.city}, ${a.country}. Phone ${co.phone}, ${co.email}.

Operated by GREEK PROPERTIES SINGLE MEMBER P.C. (VAT EL801541781, G.E.MI. ${co.gemi}).

Languages: ${ORDER.map((l) => LANG_NAME[l]).join(', ')}. Prices and availability change daily; the listing pages are the current source.

${sections.join('\n\n')}

## Profiles

- [Facebook](https://www.facebook.com/HalkidikiProperties) · [Instagram](https://www.instagram.com/halkidikiproperties) · [YouTube](https://www.youtube.com/c/HalkidikiPropertiesGreece) · [LinkedIn](https://www.linkedin.com/company/halkidikiproperties)
`;
}

export const GET: APIRoute = async ({ request, url }) => {
  const prod = isProd(request, url);
  return new Response(await body(), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      // As robots.txt: read often, changes with the listings at most — one hour at the edge.
      'Cache-Control': prod ? 'public, max-age=3600, s-maxage=3600' : 'no-store',
    },
  });
};
