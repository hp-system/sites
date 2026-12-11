import type { APIRoute } from 'astro';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { indexable } from '../lib/site';

// Theo's robots.txt only on the indexable production host; everywhere else everything is closed.
export const GET: APIRoute = ({ request }) => {
  const body = indexable(request)
    ? readFileSync(resolve(process.env.THEO_DIR || 'theo', 'robots.txt'), 'utf8')
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
