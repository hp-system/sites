import type { APIRoute } from 'astro';
import { pageFor, render } from '../lib/theo';
import { indexable } from '../lib/site';
import { LIVE, COOKIE, PROVIDERS, meOf, sessionOf, searchesOf, itemsOf } from '../lib/live';
import { country } from '../lib/dataroute';
import { ssrPage, routedFrom, type Routed } from '../lib/ssr/ssr';
import { CLEAN_URLS, links, routesScript } from '../lib/routes';

// Every Theo page by its file name (/list.html?…, /property.html?id=…), and / = his home.
// With RW_CLEAN_URLS=1 (sites #642) rewize.com's own addresses (/akinita, /akinito/<id>, /en/property/<id> …) show his
// pages through his RWRoute seam (bridge.js, /_rw/routes.js); the file-name forms answer a 301 first (middleware.ts).
// A path that is neither answers 404; /_rw/routes.js is served from here (Astro skips folders named with _).
// Live mode: the member's state is put in the page (window.RWLive) so the bridge writes it into localStorage before
// his scripts read it; such a page is the member's own and is never cached.
// Server rendering (RW_SSR=1, lib/ssr/ssr.ts): the page as Theo's scripts draw it for a guest of the visitor's listing
// set, with the same per-request tags; on any failure, or for a page not in RW_SSR_PAGES, today's page. With RW_SSR=1 a
// listing, area, article or blog category that is not there answers HTTP 404 with noindex (lib/ssr/exists.ts, sites #640).
export const GET: APIRoute = async ({ params, request, cookies }) => {
  const url = new URL(request.url);
  let page = pageFor(params.path ?? '');
  let routed: Routed | undefined;
  if (CLEAN_URLS) {
    if (url.pathname === '/_rw/routes.js') {
      return new Response(routesScript(), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' } });
    }
    const r = links().route(url.pathname, url.search);
    if (r) { page = `${r.page}.html`; routed = routedFrom(url.pathname + url.search, r); }
  }
  if (!page) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  let live: unknown;
  if (LIVE) {
    const token = cookies.get(COOKIE)?.value;
    const me = await meOf(token);
    if (me && token) {
      const [searches, alerts] = await Promise.all([searchesOf(token), itemsOf(token, 'member/alerts')]);
      // alerts: only when the CRM has them (REQ-013 C8); undefined → the browser keeps its own list
      live = { on: true, session: sessionOf(me), favourites: me.favorites, searches, alerts: alerts ? alerts.map((x: any) => String(x?.ref ?? x)) : undefined, providers: PROVIDERS };
    } else live = { on: true, session: null, providers: PROVIDERS };
  }
  const out = await ssrPage(page, routed?.design ?? url, { country: country(request), indexable: indexable(request), live, guest: { providers: PROVIDERS }, routed })
    ?? { html: render(page, { indexable: indexable(request), live, route: routed?.route }), status: 200 };
  return new Response(out.html, {
    status: out.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': LIVE ? 'private, no-store' : 'no-cache' },
  });
};
