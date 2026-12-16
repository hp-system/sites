// Theo's own filter (theo/search-core.js `RWSearch.matches` / `fromParams`) run on the server, unchanged, for the saved-
// search match endpoint (src/pages/api/match.ts). His file is a browser script that sets window.RWSearch; here it runs
// once in a small sandbox whose `window` is a plain object. Nothing of his is copied or edited (check-theo.mjs).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const THEO = resolve(process.env.THEO_DIR || 'theo');
let core: any = null;
function rw(): any {
  if (core) return core;
  const sandbox: any = { window: {}, URLSearchParams, Date, Math, Number, String, Array, Object, JSON, Set, Map, RegExp };
  vm.runInNewContext(readFileSync(join(THEO, 'search-core.js'), 'utf8'), sandbox, { filename: 'search-core.js', timeout: 2000 });
  core = sandbox.window.RWSearch;
  if (!core?.matches || !core?.fromParams) throw new Error('search-core.js has no RWSearch.matches/fromParams');
  return core;
}

/** A `p` value of Theo's list URL back to a place test. His list.js builds the same tests from its place index
 *  (buildPlaces / guidePlace); the key holds everything the test needs, so no index is required here. */
function placeFromKey(key: string) {
  const [kind, a, b, c] = String(key).split('|');
  const norm = rw().norm as (s: string) => string;
  if (kind === 'pref' && a) return { key, test: (x: any) => x.pref === a };
  if (kind === 'muni' && a) return { key, test: (x: any) => x.muni === a && x.pref === b };
  if (kind === 'area' && a) return { key, test: (x: any) => x.area === a && x.muni === b && x.pref === c };
  if (kind === 'guide' && a) { const q = norm(a); return { key, test: (x: any) => x.pref === b && norm(`${x.muni} ${x.area}`).includes(q) }; }
  return null;
}

/** The listings (Theo's list shape) a saved search `q` matches, newest `added` first. */
export function matchAll(listings: any[], q: string): any[] {
  const R = rw();
  const f = R.fromParams(new URLSearchParams(q), placeFromKey);
  return listings.filter((l) => { try { return R.matches(l, f); } catch { return false; } })
    .sort((a, b) => String(b.added ?? '').localeCompare(String(a.added ?? '')) || (b.id - a.id));
}
