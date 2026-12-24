// The ReWize listings in memory, in Theo's shapes. Source: the public DB (publicdb.ts), checked every 30 s and
// reloaded only when it changed; when the DB fails, the last sets in memory, then the last sets on disk (like HP,
// D-20261207-SS-2 point 4). Off (null) when no public DB is configured: the server then serves Theo's demo files.
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { publicDbOn, publicChangedAt, publicSets } from './publicdb';
import { idOf, toListItem, toPropertyPage, type CrmDoc } from './crm-listing';
import { CRM_OPTIONS } from './crm-options';

const THEO = resolve(process.env.THEO_DIR || 'theo');
const LAST_FILE = process.env.LAST_DATA_FILE || '/tmp/rewize-public-sets.json';

// The area points measured from his snapshot of rewize.com (2026-10-29):
// a listing without coordinates is shown at its area's point with a wide circle, as rewize.com does.
const demo = JSON.parse(readFileSync(join(THEO, 'data/listings.json'), 'utf8')) as { features: Record<string, string>; listings: any[] };
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const AREA_PT = new Map<string, [number, number]>();
{
  const acc = new Map<string, [number, number, number]>();
  for (const l of demo.listings) {
    if (l.lat == null) continue;
    for (const k of [`${norm(l.muni)}|${norm(l.area)}`, `${norm(l.muni)}|`]) {
      const a = acc.get(k) ?? [0, 0, 0]; a[0] += l.lat; a[1] += l.lng; a[2]++; acc.set(k, a);
    }
  }
  for (const [k, [la, ln, n]] of acc) AREA_PT.set(k, [Math.round((la / n) * 1000) / 1000, Math.round((ln / n) * 1000) / 1000]);
}
export const AREA_RADIUS_M = 900;

export interface Catalog {
  at: number; changedAt: string | null;
  sets: { all: CrmDoc[]; gr: CrmDoc[] };
}
let cat: Catalog | null = null;
let started = false;

let lastSeq = 0;
async function keepLast(c: Catalog) {
  try {
    await mkdir(dirname(LAST_FILE), { recursive: true });
    const tmp = `${LAST_FILE}.${process.pid}.${++lastSeq}.tmp`;   // two loads at start must not share a tmp name (sites #532)
    await writeFile(tmp, JSON.stringify(c), { mode: 0o600 });
    await rename(tmp, LAST_FILE);
  } catch (e) { console.error(`[rewize-site] last data not kept: ${(e as Error).message}`); }
}

async function load(): Promise<void> {
  try {
    const { all, gr, changedAt } = await publicSets<CrmDoc>();
    if (!all.length) throw new Error('public DB has no listings yet');
    cat = { at: Date.now(), changedAt, sets: { all, gr } };
    void keepLast(cat);
  } catch (e) {
    if (cat) { console.error(`[rewize-site] public DB read failed, serving the last sets in memory: ${(e as Error).message}`); return; }
    try {
      cat = JSON.parse(await readFile(LAST_FILE, 'utf8')) as Catalog;
      console.error(`[rewize-site] public DB read failed, serving the last sets from disk: ${(e as Error).message}`);
    } catch { console.error(`[rewize-site] public DB read failed and no last sets: ${(e as Error).message}`); }
  }
}

function start() {
  if (started || !publicDbOn) return;
  started = true;
  void load();
  setInterval(() => {
    void publicChangedAt().then((at) => (at !== cat?.changedAt ? load() : undefined))
      .catch((e) => console.error(`[rewize-site] public DB check failed: ${(e as Error).message}`));
  }, 30_000).unref?.();
  setInterval(() => { void load(); }, 20 * 60_000).unref?.();
}

/** The docs a visitor may see (Greek visitors: the energy-certificate set). Null = no public DB (demo data). */
// Local preview on CRM-shaped data (scripts/make-fixture.mjs) — only when no public DB is configured.
// A doc with `_gr_visible: false` (test only: make-fixture.mjs --gr) is left out of the Greek set, as the public DB's
// gr_visible column does; the flag itself never reaches a page.
const FIXTURE = (() => {
  if (publicDbOn || !process.env.FIXTURE_DOCS) return null;
  const raw = JSON.parse(readFileSync(process.env.FIXTURE_DOCS, 'utf8')) as (CrmDoc & { _gr_visible?: boolean })[];
  const all = raw.map(({ _gr_visible, ...d }) => d as CrmDoc);
  return { all, gr: all.filter((_, i) => raw[i]._gr_visible !== false) };
})();

export async function docs(country?: string | null): Promise<CrmDoc[] | null> {
  if (FIXTURE) return country === 'GR' ? FIXTURE.gr : FIXTURE.all;
  if (!publicDbOn) return null;
  start();
  if (!cat) await load();
  if (!cat) return [];
  return country === 'GR' ? cat.sets.gr : cat.sets.all;
}

/**
 * The version of the data a page is drawn from, for the server-render cache (lib/ssr/cache.ts): the public DB's
 * `changedAt` (its load time when it has none), else the fixture or Theo's demo files, which never change while running.
 */
/** When the public DB's listings last changed (its `changedAt`), or null (fixture, demo data, not loaded yet). */
export function changedAt(): string | null { return FIXTURE || !publicDbOn ? null : cat?.changedAt ?? null; }

export function dataVersion(): string {
  if (FIXTURE) return 'fixture';
  if (!publicDbOn) return 'demo';
  return cat ? (cat.changedAt ?? `at-${cat.at}`) : 'none';
}

/** `data/listings.json` in Theo's shape, plus `data/est.json` (his map estimates: [lat, lng, radius m, kind]).
 *  `now`: the day stamped as `snapshot` (the server render passes its own clock, lib/data-local.ts). */
export function listingsJson(ds: CrmDoc[], now: Date = new Date()) {
  const listings: any[] = [];
  const est: Record<string, [number, number, number, string]> = {};
  for (const d of ds) {
    const l = toListItem(d);
    if (!l) continue;
    if (l.lat == null) {
      const p = AREA_PT.get(`${norm(l.muni)}|${norm(l.area)}`) ?? AREA_PT.get(`${norm(l.muni)}|`);
      if (p) { l.lat = p[0]; l.lng = p[1]; est[l.id] = [p[0], p[1], AREA_RADIUS_M, 'a']; }
    } else {
      est[l.id] = [l.lat, l.lng, (d.attributes as any)?.location_precision === 'exact' ? 100 : 700, 'p'];
    }
    listings.push(l);
  }
  // Theo's feature names, plus the CRM's label for an id he does not have (crm-options.ts `extras`)
  const features: Record<string, string> = { ...CRM_OPTIONS.extras, ...demo.features };
  return { listings: { snapshot: now.toISOString().slice(0, 10), count: listings.length, listings, features }, est };
}

/** `data/property/<id>.json`: the doc, with up to 6 similar listings (same kind of deal and type, nearest price). */
export function propertyJson(ds: CrmDoc[], id: number) {
  const d = ds.find((x) => idOf(x) === id);
  if (!d) return null;
  const a = d.attributes || {};
  const price = Number(a.public_price) || 0;
  const similar = ds.filter((x) => x !== d && x.attributes?.sale_or_rent === a.sale_or_rent && x.attributes?.subcategory === a.subcategory)
    .sort((x, y) => Math.abs((Number(x.attributes?.public_price) || 0) - price) - Math.abs((Number(y.attributes?.public_price) || 0) - price))
    .slice(0, 6);
  return toPropertyPage({ ...d, similar }, demo.features);
}
