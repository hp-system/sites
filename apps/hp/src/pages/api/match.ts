// Which public listings match a saved search (REQ-013 §5, sites #525). The CRM keeps each member's saved search as the
// site's own list query string (`q`, built by ListingPage `saveQ` = paramsOf(query)); only the site knows that
// vocabulary, so the CRM's saved-search e-mail asks here instead of re-implementing the filters.
//   GET /api/match?q=<the saved q>&since=YYYY-MM-DD&lang=en
//   → { ok: true, count, items: [{ ref, added, title, price, link }] }, newest first, at most `limit` (default 50, at most 2000:
//     the CRM asks for all and keeps the refs it already mailed, because `added` is the CRM row's creation day, not the
//     day a listing went public — an old listing published today is new to the member but not «added» recently)
// Guest data only (no member ticket, no visitor country): the same listings a guest sees on the list page, so the
// answer is public and holds nothing a list page does not show. `count` is all matches since `since`; `items` the first 50.
import type { APIRoute } from 'astro';
import { allProperties, refOf, priceOf, priceVisible } from '../../lib/api';
import { matches, queryFromParams, type Query } from '../../lib/listing';
import { LANGS, propertyUrl, type Lang } from '../../lib/i18n';
import { ORIGIN } from '../../lib/seo';
import { subName } from '../../lib/property';
import { municipalityOf } from '../../lib/gate';

export const prerender = false;

// The links point at the host this server runs as (PUBLIC_ORIGIN, e.g. https://hp.rewize.app in preview), not the
// canonical production origin of the SEO layer: a member must land on the site they saved the search on.
const SELF = (process.env.PUBLIC_ORIGIN || '').trim().replace(/\/$/, '') || ORIGIN;

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export const GET: APIRoute = async ({ url }) => {
  const raw = (url.searchParams.get('q') ?? '').slice(0, 1000);
  const since = url.searchParams.get('since') ?? '';
  if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) return json({ ok: false, error: 'bad since' }, 400);
  const lim = Number(url.searchParams.get('limit') ?? 50);
  const limit = Number.isInteger(lim) && lim > 0 ? Math.min(lim, 2000) : 50;
  const l = url.searchParams.get('lang') ?? 'en';
  const lang: Lang = (LANGS as readonly string[]).includes(l) ? (l as Lang) : 'en';
  const q = queryFromParams(new URLSearchParams(raw)) as Query;
  try {
    const all = await allProperties(undefined, undefined);
    const hit = all
      .filter((p) => !p.locked && matches(p, q))
      .map((p) => ({ p, added: String(p.createdAt ?? '').slice(0, 10) }))
      .filter((x) => !since || (x.added && x.added >= since))
      .sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0));
    const items = hit.slice(0, limit).map(({ p, added }) => {
      const a = p.attributes ?? {};
      return {
        ref: refOf(p), added,
        // the card's own words: kind · municipality (PropertyCard), never the area (guest rule)
        title: [subName(a, lang), municipalityOf(a, lang)].filter(Boolean).join(' · '),
        price: priceVisible(a) ? priceOf(a) : null,
        link: `${SELF}${propertyUrl(lang, refOf(p))}`,
      };
    });
    return json({ ok: true, count: hit.length, items });
  } catch (e) {
    console.error(`[match] ${(e as Error).message}`);
    return json({ ok: false, error: 'unavailable' }, 503);
  }
};
