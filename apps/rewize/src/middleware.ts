import { defineMiddleware } from 'astro:middleware';
import { indexable } from './lib/site';

// On every server response: never indexable unless production (lib/site.ts), and basic hardening.
export const onRequest = defineMiddleware(async (ctx, next) => {
  const res = await next();
  if (!indexable(ctx.request)) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return res;
});
