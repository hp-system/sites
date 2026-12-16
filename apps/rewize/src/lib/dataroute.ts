// Shared by the data routes: Theo's demo file when no public DB is configured, else the CRM data in his shape.
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const THEO = resolve(process.env.THEO_DIR || 'theo');
export const json = (body: unknown, live: boolean) =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': live ? 'public, max-age=0, s-maxage=60' : 'no-cache' },
  });
export async function demoFile(rel: string): Promise<Response> {
  if (!/^[a-z0-9/_-]+\.json$/i.test(rel) || rel.includes('..')) return new Response('Not found', { status: 404 });
  try { return new Response(await readFile(join(THEO, 'data', rel)), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' } }); }
  catch { return new Response('Not found', { status: 404 }); }
}
export const country = (r: Request) => (r.headers.get('cf-ipcountry') || '').toUpperCase() || null;
