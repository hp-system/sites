import type { APIRoute } from 'astro';
import { docs, propertyJson } from '../../../lib/catalog';
import { json, demoFile, country } from '../../../lib/dataroute';

// One property page in rewize.com's own page shape (what property.js reads), or Theo's demo file.
export const GET: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found', { status: 404 });
  const ds = await docs(country(request));
  if (!ds) return demoFile(`property/${id}.json`);
  const page = propertyJson(ds, id);
  return page ? json(page, true) : new Response('Not found', { status: 404 });
};
