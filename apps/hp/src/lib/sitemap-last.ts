// The sitemap's property list never shrinks because the CRM pull failed (readiness audit B3, sites#578, #154).
//
// Problem: `propertyPages()` returned [] when the pull failed or was still cold after a restart (the anonymous set
// is waited for 2 s, the pull takes up to ~48 s), and that sitemap of 0 properties went out with s-maxage=3600.
// Solution: the last good list (public id + lastmod only, nothing else) is kept in memory and in a file on the
// writable volume (/data/last, the same volume as the guest sets). Order: a live pull → memory → the file → none,
// and with none the route answers 503 + Retry-After + no-store, so neither a crawler nor Cloudflare keeps an
// empty sitemap.
// Rejected: re-using the guest-sets file of lib/api.ts — it exists only when the public DB is on, so the CRM API
// path (today's production) would still lose everything at a restart.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export type SitemapProperty = { ref: string; lastmod: string };
export type SitemapSource = 'live' | 'memory' | 'disk';

/** Next to the guest sets when LAST_DATA_FILE is set (the docker-compose volume), else the temp folder. */
export const SITEMAP_LAST_FILE = process.env.SITEMAP_LAST_FILE
  || join(process.env.LAST_DATA_FILE ? dirname(process.env.LAST_DATA_FILE) : tmpdir(), 'hp-sitemap-properties.json');

let mem: { at: number; items: SitemapProperty[]; json: string } | null = null;
let seq = 0;

async function keep(items: SitemapProperty[], json: string): Promise<void> {
  const at = Date.now();
  mem = { at, items, json };
  try {
    await mkdir(dirname(SITEMAP_LAST_FILE), { recursive: true });
    const tmp = `${SITEMAP_LAST_FILE}.${process.pid}.${++seq}.tmp`;
    await writeFile(tmp, JSON.stringify({ at, items }), { mode: 0o600 });
    await rename(tmp, SITEMAP_LAST_FILE);
  } catch (e) { console.error(`[hp-site] sitemap: last good property list not kept on disk: ${(e as Error).message}`); }
}

async function fromDisk(): Promise<{ at: number; items: SitemapProperty[] } | null> {
  try {
    const d = JSON.parse(await readFile(SITEMAP_LAST_FILE, 'utf8')) as { at: number; items: SitemapProperty[] };
    return Array.isArray(d?.items) && d.items.length ? d : null;
  } catch { return null; }
}

/**
 * The property list for the sitemap. `pull` is the live read; a failure or an EMPTY answer counts as no answer
 * (a real catalogue never has 0 properties, and an empty sitemap is the damage this guards against).
 * Returns null only when there is no live answer and no last good copy: the caller answers 503.
 */
export async function sitemapProperties(pull: () => Promise<SitemapProperty[]>): Promise<{ items: SitemapProperty[]; source: SitemapSource } | null> {
  let why = '';
  try {
    const items = await pull();
    if (items.length) {
      const json = JSON.stringify(items);
      if (json !== mem?.json) await keep(items, json);
      else mem.at = Date.now();
      return { items, source: 'live' };
    }
    why = 'the CRM answered 0 properties';
  } catch (e) { why = (e as Error).message; }
  if (mem) {
    console.error(`[hp-site] sitemap: property pull failed (${why}); serving the last good list from memory (${mem.items.length}, ${new Date(mem.at).toISOString()})`);
    return { items: mem.items, source: 'memory' };
  }
  const disk = await fromDisk();
  if (disk) {
    mem = { at: disk.at, items: disk.items, json: JSON.stringify(disk.items) };
    console.error(`[hp-site] sitemap: property pull failed (${why}); serving the last good list from disk (${disk.items.length}, ${new Date(disk.at).toISOString()})`);
    return { items: disk.items, source: 'disk' };
  }
  console.error(`[hp-site] sitemap: property pull failed (${why}) and no last good list: answering 503`);
  return null;
}
