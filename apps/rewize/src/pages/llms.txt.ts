import type { APIRoute } from 'astro';
import { CLEAN_URLS } from '../lib/routes';
import { llmsTxt, theoLlms } from '../lib/llms';

// /llms.txt (REDIRECTS.md §6): with RW_CLEAN_URLS=1 generated from the catalogue (lib/llms.ts); without it Theo's
// static file, byte for byte, as today. Served here, not from public/ (scripts/prepare.mjs leaves it out).
export const prerender = false;
export const GET: APIRoute = async () => new Response(CLEAN_URLS ? await llmsTxt() : theoLlms(), {
  headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=600' },
});
