// Server rendering of Theo's pages, behind flags (plan readiness-20261218-plan-rewize-ssr §3.1, §5 phase 2; sites #575).
//   RW_SSR=1             on (default off: every page is today's, byte for byte; scripts/test-ssr.mjs T-SSR-7)
//   RW_SSR_PAGES=…       the pages to render, by Theo's file name without .html (default: all of SSR_CAPABLE). Only
//                        public pages can be rendered: the panel pages (login, me, favorites, searches, profile,
//                        properties, stats, …) are member-only, robots-disallowed and take ~13 s p95 in a browser;
//                        member state is never drawn on the server.
//   RW_SSR_TIMEOUT_MS    a render's budget and a request's longest wait (default 2500); past it → today's page
//   RW_SSR_TEST_FIXED_TIME  tests only: the oracle's fixed clock (scripts/lib/visible-text.mjs FIXED_TIME) and its
//                        seeded Math.random, so a server render can be compared with the baseline byte for byte
// The listing set is the visitor's (cf-ipcountry: GR → the Greek set, else all; D-20261221-SS-1 §2), and the cache
// keeps the two apart. What is cached is the same for every visitor of that set; the member's state is added per
// request (theo.ts stitch: window.RWLive) and drawn by Theo's scripts in the browser.
import { readFileSync } from 'node:fs';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { stitch, template } from '../theo';
import { dataAnswer } from '../data-local';
import { dataVersion, docs } from '../catalog';
import { LIVE } from '../live';
import { renderPage, RenderError } from './renderer.ts';
import { RenderCache, cacheKey, QueueFull, Deadline } from './cache.ts';

// Not black-friday: black-friday.js removes the «recent» sort <option> (data without dates) and, run again on its own
// result in the browser, throws on the option already gone (a page error; full matrix 2026-12-22). It stays today's
// page until that script checks first or a later phase handles removed template nodes.
export const SSR_CAPABLE = ['mix', 'list', 'property', 'seo', 'area', 'areas', 'article', 'blog', 'prices', 'company',
  'contact', 'sell', 'list-property'] as const;

const env = process.env;
export const SSR_ON = env.RW_SSR === '1';
const asked = (env.RW_SSR_PAGES || '').split(',').map((s) => s.trim().replace(/\.html$/, '')).filter(Boolean);
for (const p of asked) if (!(SSR_CAPABLE as readonly string[]).includes(p)) console.error(`[rewize-site] RW_SSR_PAGES: ${p} cannot be server-rendered, left out`);
export const SSR_PAGES: Set<string> = new Set(asked.length ? asked.filter((p) => (SSR_CAPABLE as readonly string[]).includes(p)) : SSR_CAPABLE);
export const SSR_TIMEOUT_MS = Math.max(1, Number(env.RW_SSR_TIMEOUT_MS) || 2500);
const FIXED = env.RW_SSR_TEST_FIXED_TIME ? new Date(env.RW_SSR_TEST_FIXED_TIME) : undefined;
if (FIXED && Number.isNaN(FIXED.getTime())) throw new Error('RW_SSR_TEST_FIXED_TIME is not a date');

let THEO_COMMIT = '';
try { THEO_COMMIT = readFileSync('THEO_COMMIT', 'utf8').trim(); } catch { /* not in every layout */ }

/** The Google / Apple client ids in a guest's RWLive (public ids; set by the page route). */
export interface Guest { providers: Record<string, string | undefined> }

// An entry is a page to serve, or a decision to serve today's page for that key: Theo's not-found state (phase 3
// gives it its own 404), or a render that failed or ran past its budget. A failed key is not rendered again until
// its key changes (new data, new day, new THEO_COMMIT): a slow page must not cost a render on every request.
// The page is kept deflated (about a sixth of its size): the cache budget then holds the whole matrix, and the
// server stays inside its memory limit (inflating one page takes well under a millisecond).
type Entry = { html: Buffer; robots: string | null; size: number } | { html: null; why: 'not-found' | 'failed'; reason: string; size: number };
const cache = new RenderCache<Entry>();
const timing = new Map<string, number[]>();   // page → last 500 render ms
let peakRss = 0;
const served = { ssr: 0, notFound: 0, failed: 0 };

export function ssrStats() {
  const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
  return {
    on: SSR_ON, pages: [...SSR_PAGES], timeoutMs: SSR_TIMEOUT_MS,
    // fallback: requests answered with today's page because the render failed, timed out, waited too long or found the
    // queue full; notFoundAsToday: Theo's not-found pages, served as today's page in phase 2
    ok: served.ssr, fallback: cache.stats.fallback, notFoundAsToday: served.notFound, cacheHits: cache.stats.hits,
    renders: cache.stats.renders, failedRenders: served.failed, queueFull: cache.stats.queueFull, entries: cache.stats.entries, bytes: cache.stats.bytes,
    ms: Object.fromEntries([...timing].map(([k, xs]) => [k, { n: xs.length, p50: pct(xs, 0.5), p95: pct(xs, 0.95) }])),
    peakRssMb: Math.round(peakRss / 1048576), rssMb: Math.round(process.memoryUsage().rss / 1048576), heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1048576),
  };
}

const athensDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const fallback = (page: string, search: string, reason: string) => {
  cache.stats.fallback++;
  console.error(`[rewize-site] ssr fallback ${page}${search} ${reason.slice(0, 300)}`);
  return null;
};

/**
 * The server-rendered page, stitched for this request, or null → the caller serves today's page.
 * `page` is Theo's file ('property.html'); `country` the cf-ipcountry value.
 */
export async function ssrHtml(page: string, url: URL, opts: { country: string | null; indexable: boolean; live?: unknown; guest: Guest }): Promise<string | null> {
  const name = page.replace(/\.html$/, '');
  if (!SSR_ON || !SSR_PAGES.has(name)) return null;
  const set = opts.country === 'GR' ? 'gr' : 'all';
  const country = set === 'gr' ? 'GR' : null;
  const now = FIXED ?? new Date();
  let entry: Entry;
  try {
    await docs(country);   // loads the catalogue first, so its version is known
    const key = cacheKey({
      page: name, search: url.search, set, version: dataVersion(), day: `${now.toISOString().slice(0, 10)}/${athensDay(now)}`,
      theo: THEO_COMMIT, mode: LIVE ? 'live' : 'demo',
    });
    const guestLive = LIVE ? { on: true, session: null, providers: opts.guest.providers } : undefined;
    entry = await cache.get(key, async (): Promise<Entry> => {
      try {
        const r = await renderPage({
          page, search: url.search, template: template(page), source: stitch(template(page), { indexable: true, live: guestLive }),
          data: (rel) => dataAnswer(rel, { country, now }), timeoutMs: SSR_TIMEOUT_MS, now: FIXED,
        });
        const xs = timing.get(name) ?? [];
        xs.push(r.ms); if (xs.length > 500) xs.shift();
        timing.set(name, xs);
        if (r.warnings.length && env.RW_SSR_DEBUG === '1') console.error(`[rewize-site] ssr warnings ${page}${url.search}: ${r.warnings.slice(0, 5).join(' | ')}`);
        if (r.notFound) return { html: null, why: 'not-found', reason: '', size: 64 };
        const z = deflateRawSync(r.html);
        return { html: z, robots: r.robots, size: z.length + 256 };
      } catch (e) {
        served.failed++;
        const reason = e instanceof RenderError ? `${e.reason}: ${e.message}` : `error: ${(e as Error)?.message ?? e}`;
        return { html: null, why: 'failed', reason, size: 64 + reason.length * 2 };
      } finally {
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
        // a render leaves two closed jsdom windows behind: with --expose-gc (Dockerfile NODE_OPTIONS) they are
        // collected right away, once the queue is idle, instead of whenever V8 decides
        if (typeof (globalThis as any).gc === 'function') setImmediate(() => { if (!cache.busy) (globalThis as any).gc(); });
      }
    }, SSR_TIMEOUT_MS);
  } catch (e) {
    return fallback(page, url.search, e instanceof QueueFull ? 'queue-full' : e instanceof Deadline ? 'deadline' : `error: ${(e as Error)?.message ?? e}`);
  }
  if (entry.html === null) {
    if (entry.why === 'not-found') { served.notFound++; return null; }   // Theo's not-found state: today's page (phase 3: 404)
    return fallback(page, url.search, entry.reason);
  }
  served.ssr++;
  return stitch(inflateRawSync(entry.html).toString('utf8'), { indexable: opts.indexable, live: opts.live, robots: entry.robots ?? undefined });
}
