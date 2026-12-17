// The 404 for a request no route answers by its method (sites #539). Astro 5 sent these to the catch-all
// [...path].ts: a GET answered «Not found» as plain text, any other method an empty 404. Astro 7 shows its own
// built-in HTML 404 page instead; this keeps the answers as they were. A GET of an unknown page still goes to
// [...path].ts as before.
import type { APIRoute } from 'astro';

export const prerender = false;

export const ALL: APIRoute = ({ request }) => (request.method === 'GET' || request.method === 'HEAD'
  ? new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  : new Response(null, { status: 404 }));
