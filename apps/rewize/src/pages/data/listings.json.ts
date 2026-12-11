import type { APIRoute } from 'astro';
import { docs, listingsJson } from '../../lib/catalog';
import { json, demoFile, country } from '../../lib/dataroute';

// Theo's list data (list, home, areas, prices, panel cards): the CRM listings in his shape, or his demo file.
export const GET: APIRoute = async ({ request }) => {
  const ds = await docs(country(request));
  return ds ? json(listingsJson(ds).listings, true) : demoFile('listings.json');
};
