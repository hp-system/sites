import type { APIRoute } from 'astro';
import { dataAnswer, toResponse } from '../../lib/data-local';
import { country } from '../../lib/dataroute';
import { COOKIE } from '../../lib/live';

// Theo's panel pages read their user from data/demo-user.json. Live: the signed-in member's own data in that shape
// (lib/data-local.ts memberPanel); demo: his file. Never cached (private, no-store).
export const GET: APIRoute = async ({ cookies, request }) =>
  toResponse(await dataAnswer('demo-user.json', { country: country(request), token: cookies.get(COOKIE)?.value }));
