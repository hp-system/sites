import type { APIRoute } from 'astro';
import { CLEAN_URLS } from '../lib/routes';
import { indexXml } from '../lib/sitemaps';

// The sitemap index (plan readiness-20261218-plan-rewize-ssr §5 phase 6, sites #643): only with RW_CLEAN_URLS=1, the
// addresses it lists; without it 404, as today.
export const prerender = false;
export const GET: APIRoute = () => (CLEAN_URLS
  ? new Response(indexXml(), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } })
  : new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } }));
