import type { APIRoute } from 'astro';
import { readFileSync } from 'node:fs';
import { PAGES } from '../lib/theo';

let theo = '';
try { theo = readFileSync('THEO_COMMIT', 'utf8').trim(); } catch { /* not in every layout */ }

// For deploy checks: the server is up, Theo's pages are there, and which commit of his they are.
export const GET: APIRoute = () =>
  new Response(JSON.stringify({ ok: PAGES.size > 0, pages: PAGES.size, theo }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
