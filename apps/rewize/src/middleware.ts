import { defineMiddleware } from 'astro:middleware';
import { indexable, requestHost } from './lib/site';
import { CLEAN_URLS, normalise } from './lib/routes';

// On every server response: never indexable unless production (lib/site.ts), and basic hardening.
// With RW_CLEAN_URLS=1 (sites #642): the old and odd address forms answer one 301 to the clean address first
// (lib/routes.ts normalise); /index.html and /index.php answer 404. Off: nothing changes.
export const onRequest = defineMiddleware(async (ctx, next) => {
  let res: Response;
  let n = null;
  if (CLEAN_URLS && (ctx.request.method === 'GET' || ctx.request.method === 'HEAD')) {
    const u = new URL(ctx.request.url);
    const host = requestHost(ctx.request);   // the host the visitor asked (the tunnel's), for www → rewize.com
    if (host) u.host = host;
    n = normalise(u, { production: indexable(ctx.request) });
  }
  if (n?.status === 301) res = new Response(null, { status: 301, headers: { location: n.location, 'cache-control': 'public, max-age=3600' } });
  else if (n?.status === 404) res = new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  else res = await next();
  if (!indexable(ctx.request)) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return res;
});
