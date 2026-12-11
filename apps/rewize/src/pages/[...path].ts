import type { APIRoute } from 'astro';
import { pageFor, render } from '../lib/theo';
import { indexable } from '../lib/site';

// Every Theo page by its file name (/list.html?…, /property.html?id=…), and / = his home.
// Real rewize.com addresses (/akinita, /akinito/<id>) come with stage 6: Theo's scripts read the page from the
// file name and the listing from ?id=, so they need a small seam in his repo first (plan-rewize-site-on-ealida).
export const GET: APIRoute = ({ params, request }) => {
  const page = pageFor(params.path ?? '');
  if (!page) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(render(page, { indexable: indexable(request) }), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' },
  });
};
