import type { APIRoute } from 'astro';
import { readFileSync } from 'node:fs';
import { PAGES } from '../lib/theo';
import { SSR_ON, ssrStats } from '../lib/ssr/ssr';

let theo = '';
try { theo = readFileSync('THEO_COMMIT', 'utf8').trim(); } catch { /* not in every layout */ }

// For deploy checks: the server is up, Theo's pages are there, and which commit of his they are.
// With RW_SSR=1 also the server render's counters (renders, cache hits, fallbacks, ms per page, peak RSS).
export const GET: APIRoute = () =>
  new Response(JSON.stringify({ ok: PAGES.size > 0, pages: PAGES.size, theo, ...(SSR_ON ? { ssr: ssrStats() } : {}) }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
