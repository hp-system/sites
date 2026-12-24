import type { APIRoute } from 'astro';
import { CLEAN_URLS } from '../lib/routes';
import { NAMES, sitemapXml, type Name } from '../lib/sitemaps';

// /sitemap-pages.xml, -listings, -areas, -search, -blog, and -categories (the name in Theo's robots.txt: the same
// addresses as -search). Only with RW_CLEAN_URLS=1 (lib/sitemaps.ts); otherwise 404, as today.
export const prerender = false;
export const GET: APIRoute = async ({ params }) => {
  const name = params.name as Name;
  if (!CLEAN_URLS || !([...NAMES, 'categories'] as string[]).includes(name)) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return new Response(await sitemapXml(name), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
};
