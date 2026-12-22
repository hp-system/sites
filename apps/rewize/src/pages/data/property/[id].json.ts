import type { APIRoute } from 'astro';
import { dataAnswer, toResponse } from '../../../lib/data-local';
import { country } from '../../../lib/dataroute';

// One property page in rewize.com's own page shape (what property.js reads), or Theo's demo file.
export const GET: APIRoute = async ({ params, request }) =>
  toResponse(await dataAnswer(`property/${params.id ?? ''}.json`, { country: country(request) }));
