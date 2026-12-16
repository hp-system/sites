// Which public listings match a saved search (REQ-013 §5, sites #525). The member's saved search is Theo's list query
// string (`q` = RWSearch.toParams, list.js searchQuery); only the site knows that vocabulary, so the CRM's saved-search
// e-mail asks here instead of re-implementing the filters.
//   GET /api/match?q=<the saved q>&since=YYYY-MM-DD
//   → { ok: true, count, items: [{ ref, added, title, price, link }] }, newest first, at most `limit` (default 50, at most 2000:
//     the CRM asks for all and keeps the refs it already mailed, because `added` is the CRM row's creation day, not the
//     day a listing went public — an old listing published today is new to the member but not «added» recently)
// Guest data only (the guest feed, no visitor country): what any visitor of the list page sees, so the answer is public.
import type { APIRoute } from 'astro';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { docs, listingsJson } from '../../lib/catalog';
import { matchAll } from '../../lib/search-match';
import { ORIGIN } from '../../lib/live';

export const prerender = false;

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
let demo: any[] | null = null;
const demoListings = () => (demo ??= JSON.parse(readFileSync(join(resolve(process.env.THEO_DIR || 'theo'), 'data/listings.json'), 'utf8')).listings);

export const GET: APIRoute = async ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').slice(0, 2000);
  const since = url.searchParams.get('since') ?? '';
  if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) return json({ ok: false, error: 'bad since' }, 400);
  const lim = Number(url.searchParams.get('limit') ?? 50);
  const limit = Number.isInteger(lim) && lim > 0 ? Math.min(lim, 2000) : 50;
  try {
    const ds = await docs(null);
    const listings = ds ? listingsJson(ds).listings.listings : demoListings();
    const hit = matchAll(listings, q).filter((l) => !since || (l.added && String(l.added) >= since));
    const items = hit.slice(0, limit).map((l) => ({
      ref: String(l.id), added: l.added ?? null,
      title: [l.type, l.area && l.area !== l.muni ? l.area : null, l.muni].filter(Boolean).join(' · '),
      price: l.ask ? null : Number(l.price) || null,
      link: `${ORIGIN}/property.html?id=${l.id}`,
    }));
    return json({ ok: true, count: hit.length, items });
  } catch (e) {
    console.error(`[match] ${(e as Error).message}`);
    return json({ ok: false, error: 'unavailable' }, 503);
  }
};
