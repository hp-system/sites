import type { APIRoute } from 'astro';
import { dataAnswer, toResponse } from '../../lib/data-local';
import { country } from '../../lib/dataroute';

// Theo's map estimates ([lat, lng, radius m, kind]) for the same listings as data/listings.json.
export const GET: APIRoute = async ({ request }) => toResponse(await dataAnswer('est.json', { country: country(request) }));
