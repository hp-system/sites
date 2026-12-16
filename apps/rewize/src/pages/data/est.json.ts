import type { APIRoute } from 'astro';
import { docs, listingsJson } from '../../lib/catalog';
import { json, demoFile, country } from '../../lib/dataroute';

// Theo's map estimates ([lat, lng, radius m, kind]) for the same listings as data/listings.json.
export const GET: APIRoute = async ({ request }) => {
  const ds = await docs(country(request));
  return ds ? json(listingsJson(ds).est, true) : demoFile('est.json');
};
