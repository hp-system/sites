import type { APIRoute } from 'astro';
import { pageFor, render } from '../lib/theo';
import { indexable } from '../lib/site';
import { LIVE, COOKIE, meOf, sessionOf, searchesOf, itemsOf } from '../lib/live';

// Google / Apple sign-in (REQ-013 C9): the public client ids of the sites' own apps; no id → the buttons answer «not available».
const PROVIDERS = {
  google: (process.env.RW_GOOGLE_CLIENT_ID || '').trim() || undefined,
  apple: (process.env.RW_APPLE_CLIENT_ID || '').trim() || undefined,
};

// Every Theo page by its file name (/list.html?…, /property.html?id=…), and / = his home.
// Real rewize.com addresses (/akinita, /akinito/<id>) come with stage 6 through his RWRoute seam.
// Live mode: the member's state is put in the page (window.RWLive) so the bridge writes it into localStorage before
// his scripts read it; such a page is the member's own and is never cached.
export const GET: APIRoute = async ({ params, request, cookies }) => {
  const page = pageFor(params.path ?? '');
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
  return new Response(render(page, { indexable: indexable(request), live }), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': LIVE ? 'private, no-store' : 'no-cache' },
  });
};
