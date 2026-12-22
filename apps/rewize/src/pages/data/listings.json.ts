import type { APIRoute } from 'astro';
import { dataAnswer, toResponse } from '../../lib/data-local';
import { country } from '../../lib/dataroute';

// Theo's list data (list, home, areas, prices, panel cards): the CRM listings in his shape, or his demo file.
// The same function feeds the server render (lib/data-local.ts).
export const GET: APIRoute = async ({ request }) => toResponse(await dataAnswer('listings.json', { country: country(request) }));
