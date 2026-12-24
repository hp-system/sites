// Server rendering of Theo's pages, behind flags (plan readiness-20261218-plan-rewize-ssr §3.1, §5 phase 2; sites #575).
//   RW_SSR=1             on (default off: every page is today's, byte for byte; scripts/test-ssr.mjs T-SSR-7)
//   RW_SSR_PAGES=…       the pages to render, by Theo's file name without .html (default: all of SSR_CAPABLE). Only
//                        public pages can be rendered: the panel pages (login, me, favorites, searches, profile,
//                        properties, stats, …) are member-only, robots-disallowed and take ~13 s p95 in a browser;
//                        member state is never drawn on the server.
//   RW_SSR_TIMEOUT_MS    a render's budget and a request's longest wait (default 2500); past it → today's page
//   RW_SSR_WORKER=0      render in the server's own thread instead of the render worker (pool.ts; default: the
//                        worker when dist/server/ssr-worker.mjs is there). RW_SSR_WORKER_HEAP_MB (192),
//                        RW_SSR_WORKER_RENDERS (300), RW_SSR_WORKER_RECYCLE_MB (140): its ceiling and replacement
//   RW_SSR_PREWARM=0     no pre-warm (default on with RW_SSR=1): when the data version or the day changes (and at
//                        start), the hubs are rendered in the background for both sets and both languages: home,
//                        list pages 1–5, areas and every area, prices, blog, and the search pages last served as
//                        indexable (plan §5 phase 4)
//   RW_SSR_TEST_FIXED_TIME  tests only: the oracle's fixed clock (scripts/lib/visible-text.mjs FIXED_TIME) and its
//                        seeded Math.random, so a server render can be compared with the baseline byte for byte
// The listing set is the visitor's (cf-ipcountry: GR → the Greek set, else all; D-20261221-SS-1 §2), and the cache
// keeps the two apart. What is cached is the same for every visitor of that set; the member's state is added per
// request (theo.ts stitch: window.RWLive) and drawn by Theo's scripts in the browser.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { stitch, template, type RouteInit } from '../theo';
import { dataAnswer } from '../data-local';
import { dataVersion, docs } from '../catalog';
import { LIVE, PROVIDERS } from '../live';
import { renderPage, RenderError, type RenderOpts, type RenderResult } from './renderer.ts';
import { RenderCache, cacheKey, QueueFull, Deadline } from './cache.ts';
import { RenderPool, workerFile } from './pool.ts';
import { exists, type Verdict } from './exists.ts';
import { idOf, type CrmDoc } from '../crm-listing';
import { CLEAN_URLS, cleanLinks, links, routesScript } from '../routes';

const idSets = new WeakMap<CrmDoc[], Set<number>>();
/** The listing ids of the visitor's set (made once per set: catalog.ts replaces a set, never changes it). */
async function listingIds(country: string | null): Promise<Set<number> | null> {
  const ds = await docs(country);
  if (!ds) return null;
  let s = idSets.get(ds);
  if (!s) { s = new Set(ds.map(idOf).filter((n): n is number => typeof n === 'number')); idSets.set(ds, s); }
  return s;
}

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

// An entry is a page to serve (with notFound: Theo's not-found state, answered 404), or a decision to serve today's
// page for that key: a not-found state that cannot run again on its own result (area.js, seo.js: answered 404 too),
// or a render that failed or ran past its budget. A failed key is not rendered again until
// its key changes (new data, new day, new THEO_COMMIT): a slow page must not cost a render on every request.
// The page is kept deflated (about a sixth of its size): the cache budget then holds the whole matrix, and the
// server stays inside its memory limit (inflating one page takes well under a millisecond).
type Entry = { html: Buffer; robots: string | null; notFound: boolean; size: number } | { html: null; why: 'not-found' | 'failed'; reason: string; size: number };
const cache = new RenderCache<Entry>();
const timing = new Map<string, number[]>();   // page → last 500 render ms
let peakRss = 0;
const sampleRss = () => { peakRss = Math.max(peakRss, process.memoryUsage().rss); };
if (SSR_ON) setInterval(sampleRss, 500).unref?.();   // the peak between renders too (the worker's heap is in it)

const WORKER = SSR_ON && env.RW_SSR_WORKER !== '0' ? workerFile() : null;
const pool = WORKER ? new RenderPool(WORKER, {
  heapMb: Number(env.RW_SSR_WORKER_HEAP_MB) || undefined, maxRenders: Number(env.RW_SSR_WORKER_RENDERS) || undefined,
  recycleMb: Number(env.RW_SSR_WORKER_RECYCLE_MB) || undefined,
}) : null;
if (SSR_ON) console.error(`[rewize-site] ssr on: ${pool ? `render worker ${WORKER}` : "renders in the server's thread"}`);

/**
 * One render: in the worker when there is one. A new worker loads jsdom for about a second after a start or a
 * replacement: the render waits for it while that leaves enough of the budget, else runs here (each render in this
 * thread adds to the server's own heap, so only when needed). `tag` names the data the render reads (worker cache).
 */
let inThread = 0;
let renderedHere = false;   // a render ran in this thread: collect its windows (below)
async function render(o: RenderOpts, tag: string): Promise<RenderResult> {
  if (pool && (pool.ready || await pool.whenReady(o.timeoutMs - 1500))) return pool.render({ ...o, tag });
  if (pool) inThread++;
  renderedHere = true;
  return renderPage(o);
}
const served = { ssr: 0, notFound: 0, notFoundAsToday: 0, failed: 0, existsMismatch: 0 };
const mismatchSeen = new Set<string>();

export function ssrStats() {
  const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
  return {
    on: SSR_ON, pages: [...SSR_PAGES], timeoutMs: SSR_TIMEOUT_MS,
    // fallback: requests answered with today's page because the render failed, timed out, waited too long or found the
    // queue full; notFound: 404 answers (server-rendered, or notFoundAsToday: his page where his not-found state cannot
    // be served from the server); existsMismatch: exists.ts and his RWSeo.notFound disagreed (logged once per page+query)
    ok: served.ssr, fallback: cache.stats.fallback, notFound: served.notFound, notFoundAsToday: served.notFoundAsToday,
    existsMismatch: served.existsMismatch, cacheHits: cache.stats.hits,
    renders: cache.stats.renders, failedRenders: served.failed, queueFull: cache.stats.queueFull, entries: cache.stats.entries, bytes: cache.stats.bytes,
    stale: cache.stats.stale, backgroundRenders: cache.stats.backgroundRenders, backgroundDropped: cache.stats.backgroundDropped,
    pending: cache.pending, busy: cache.busy, prewarm: { ...warm }, worker: pool ? { ...pool.stats, heapLimitMb: pool.o.heapMb, inThread } : null,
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

/** The robots tag of a 404 answer on an indexable host when his scripts wrote none (an unknown blog category). */
export const NOINDEX = '<meta name="robots" content="noindex, follow">';

export interface Served { html: string; status: number }

/**
 * A page at its clean address (RW_CLEAN_URLS, sites #642): the address it was asked at (`path`, path + query) and what
 * the bridge needs there (theo.ts RouteInit). The render runs at that address with /_rw/routes.js, so his scripts read
 * the same parameters as in the browser and every link of the result is already its clean address.
 */
export interface Routed { path: string; route: RouteInit; design: URL }
const ROUTES = '/_rw/routes.js';

/**
 * The answer with RW_SSR=1: the server-rendered page, stitched for this request, with its status (404 when the page's
 * subject is not there: exists.ts, or Theo's own not-found state); or null → the caller serves today's page, 200.
 * `page` is Theo's file ('property.html'); `country` the cf-ipcountry value. With RW_SSR=0 always null.
 * A page not in RW_SSR_PAGES is not rendered, but a subject exists.ts knows is missing still answers 404 (his page).
 */
export async function ssrPage(page: string, url: URL, opts: { country: string | null; indexable: boolean; live?: unknown; guest: Guest; routed?: Routed }): Promise<Served | null> {
  const name = page.replace(/\.html$/, '');
  if (!SSR_ON || !(SSR_CAPABLE as readonly string[]).includes(name)) return null;
  const set = opts.country === 'GR' ? 'gr' : 'all';
  const country = set === 'gr' ? 'GR' : null;
  let verdict: Verdict = 'unknown';
  try { verdict = await exists(name, url.searchParams, country, listingIds); } catch (e) { console.error(`[rewize-site] ssr exists ${page}${url.search}: ${(e as Error)?.message ?? e}`); }
  const todays404 = (): Served => {
    served.notFoundAsToday++;
    return { html: stitch(template(page), { indexable: opts.indexable, live: opts.live, robots: NOINDEX, route: opts.routed?.route }), status: 404 };
  };
  if (!SSR_PAGES.has(name)) return verdict === 'no' ? todays404() : null;
  const entry = await renderEntry(page, url, set, country, opts.guest, false, opts.routed);
  const mismatch = (theirs: boolean) => {
    // the blog has no not-found state of its own (an unknown category shows every article): not a disagreement
    if (name === 'blog' || verdict === 'unknown' || (verdict === 'no') === theirs) return;
    served.existsMismatch++;
    const k = `${name}${url.search}`;
    if (!mismatchSeen.has(k) && mismatchSeen.size < 1000) { mismatchSeen.add(k); console.error(`[rewize-site] ssr exists says ${verdict}, the page says ${theirs ? 'not found' : 'found'}: ${k}`); }
  };
  if (entry === null) return verdict === 'no' ? todays404() : null;   // a fallback (counted and logged)
  if (entry.html === null) {   // his not-found state, not servable from the server
    mismatch(true);
    return todays404();
  }
  mismatch(entry.notFound);
  const notFound = entry.notFound || verdict === 'no';
  if (name === 'seo' && !notFound && entry.robots === null && indexableSeo.size < 1000) indexableSeo.add(page + url.search);
  if (notFound) served.notFound++; else served.ssr++;
  const robots = entry.robots ?? (notFound ? NOINDEX : undefined);
  return { html: stitch(inflateRawSync(entry.html).toString('utf8'), { indexable: opts.indexable, live: opts.live, robots, route: opts.routed?.route }), status: notFound ? 404 : 200 };
}

/** The cached entry, or a render; null when the render failed or could not be waited for (a fallback, logged). */
async function renderEntry(page: string, url: URL, set: 'gr' | 'all', country: 'GR' | null, guest: Guest, background = false, routed?: Routed, probeOnly = false): Promise<Entry | null> {
  const name = page.replace(/\.html$/, '');
  const now = FIXED ?? new Date();
  let entry: Entry;
  try {
    await docs(country);   // loads the catalogue first, so its version is known
    const version = dataVersion(), day = dayOf(now);
    const key = cacheKey({ page: name, search: url.search, set, version, day, theo: THEO_COMMIT, mode: (LIVE ? 'live' : 'demo') + (routed ? '+clean' : '') + (probeOnly ? '+probe' : '') });
    if (!background) maybeWarm(version, day);
    const guestLive = LIVE ? { on: true, session: null, providers: guest.providers } : undefined;
    const job = async (): Promise<Entry> => {
      try {
        const r = await render({
          page, search: url.search, template: template(page), source: stitch(template(page), { indexable: true, live: guestLive, route: routed?.route }),
          data: (rel) => dataAnswer(rel, { country, now }), timeoutMs: probeOnly ? PROBE_TIMEOUT_MS : SSR_TIMEOUT_MS, now: FIXED,
          ...(routed ? { url: routed.path, scripts: { [ROUTES]: routesScript() } } : {}),
        }, `${set}|${version}|${day}`);
        const xs = timing.get(name) ?? [];
        xs.push(r.ms); if (xs.length > 500) xs.shift();
        timing.set(name, xs);
        if (r.warnings.length && env.RW_SSR_DEBUG === '1') console.error(`[rewize-site] ssr warnings ${page}${url.search}: ${r.warnings.slice(0, 5).join(' | ')}`);
        if (r.asToday) return { html: null, why: 'not-found', reason: '', size: 64 };
        // at a clean address: its links at their clean addresses in the HTML (crawlers), his own kept for his scripts
        const html = routed ? cleanLinks(r.html, { page: routed.route.init.page, params: new URLSearchParams(routed.route.init.params), lang: routed.route.init.lang, path: new URL(routed.path, 'https://rewize.com').pathname, search: new URL(routed.path, 'https://rewize.com').search }) : r.html;
        const z = deflateRawSync(html);
        return { html: z, robots: r.robots, notFound: r.notFound, size: z.length + 256 };
      } catch (e) {
        served.failed++;
        const reason = e instanceof RenderError ? `${e.reason}: ${e.message}` : `error: ${(e as Error)?.message ?? e}`;
        return { html: null, why: 'failed', reason, size: 64 + reason.length * 2 };
      } finally {
        sampleRss();
        // a render in this thread leaves two closed jsdom windows behind: with --expose-gc (Dockerfile NODE_OPTIONS)
        // they are collected right away, once the queue is idle (the worker collects its own)
        if (renderedHere && typeof (globalThis as any).gc === 'function') { renderedHere = false; setImmediate(() => { if (!cache.busy) (globalThis as any).gc(); }); }
      }
    };
    if (background) { cache.background(key, job); return null; }
    entry = await cache.get(key, job, SSR_TIMEOUT_MS, (v) => v.html !== null || v.why === 'not-found');
  } catch (e) {
    return fallback(page, url.search, e instanceof QueueFull ? 'queue-full' : e instanceof Deadline ? 'deadline' : `error: ${(e as Error)?.message ?? e}`);
  }
  if (entry.html === null && entry.why === 'failed') return fallback(page, url.search, entry.reason);
  return entry;
}

// ── pre-warm (plan §5 phase 4) ──
const dayOf = (now: Date) => `${now.toISOString().slice(0, 10)}/${athensDay(now)}`;
const PREWARM = SSR_ON && env.RW_SSR_PREWARM !== '0';
const warm = { runs: 0, queued: 0, lastTag: '', done: 0 };   // done: runs whose renders have all run
let warmedTag = '';
/** The search pages last served as indexable (200, no robots tag of his): pre-warmed with the hubs. */
const indexableSeo = new Set<string>();

function theoList(rel: string): any[] {
  try { return JSON.parse(readFileSync(`${THEO_DIR}/data/${rel}`, 'utf8')); } catch { return []; }
}
const THEO_DIR = env.THEO_DIR || 'theo';

/** The hubs, as Theo's file-name URLs (Greek and English). */
export function hubs(): string[] {
  const out: string[] = [];
  for (const lang of ['el', 'en'] as const) {
    const q = (s: string) => (lang === 'en' ? (s ? `${s}&lang=en` : '?lang=en') : s);
    out.push(`mix.html${q('')}`);
    for (let n = 1; n <= 5; n++) out.push(`list.html${q(n === 1 ? '' : `?page=${n}`)}`);
    out.push(`areas.html${q('')}`);
    for (const a of theoList(lang === 'en' ? 'en/areas.json' : 'areas.json')) if (a?.slug) out.push(`area.html${q(`?a=${encodeURIComponent(a.slug)}`)}`);
    out.push(`prices.html${q('')}`, `blog.html${q('')}`);
  }
  return out;
}

// at start and every 30 s: the catalogue is read (catalog.ts checks the public DB), and a new version or day warms
if (PREWARM) {
  const tick = async () => {
    try { await docs(null); await docs('GR'); maybeWarm(dataVersion(), dayOf(FIXED ?? new Date())); }
    catch (e) { console.error(`[rewize-site] ssr pre-warm: ${(e as Error)?.message ?? e}`); }
  };
  setTimeout(tick, 1000).unref?.();
  setInterval(tick, 30_000).unref?.();
}

/** A design address (list.html?page=2&lang=en) as served at its clean address: what the page route passes. */
export function routedOf(page: string, url: URL): Routed | null {
  const name = page.replace(/\.html$/, '');
  const q = new URLSearchParams(url.search);
  const lang = q.get('lang') === 'en' ? 'en' : 'el';
  q.delete('lang');
  const path = links().clean(name, q, lang);
  if (!path) return null;
  const u = new URL(path, 'https://rewize.com');
  const r = links().route(u.pathname, u.search);
  return r ? routedFrom(path, r) : null;
}
/** A routed request: its clean address (path + query) and the page links.js route() found for it. */
export function routedFrom(path: string, r: { page: string; params: URLSearchParams; lang: 'el' | 'en' }): Routed {
  // the design address the cache and exists.ts read: the page's file and every parameter his scripts see (lang too)
  return { path, route: routeInit(r), design: new URL(`https://rewize.com/${r.page}.html?${r.params}`) };
}
let ROUTES_V = '';
/** RWRouteInit and the version of /_rw/routes.js for a routed request. */
export function routeInit(r: { page: string; params: URLSearchParams; lang: 'el' | 'en' }): RouteInit {
  if (!ROUTES_V) ROUTES_V = createHash('sha256').update(routesScript()).digest('hex').slice(0, 12);
  return { init: { page: r.page, params: r.params.toString(), lang: r.lang }, v: ROUTES_V };
}

/**
 * What the full set's render of a page says about it, for the sitemaps (sitemaps.ts): its status and the robots tag his
 * scripts wrote; null while it is not rendered yet (a background render is queued: the page enters the sitemap once it
 * is) or when it cannot be (RW_SSR=0, a failed render). Any page of his can be probed, also one not served from the
 * server (guide): only its head is read.
 */
export async function probe(page: string, q: URLSearchParams): Promise<{ status: number; robots: string | null } | null> {
  if (!SSR_ON) return null;
  const url = new URL(`https://rewize.com/${page}.html${q.toString() ? `?${q}` : ''}`);
  const routed = CLEAN_URLS ? routedOf(`${page}.html`, url) ?? undefined : undefined;
  const design = routed?.design ?? url;
  await docs(null);
  const now = FIXED ?? new Date();
  const key = cacheKey({ page, search: design.search, set: 'all', version: dataVersion(), day: dayOf(now), theo: THEO_COMMIT, mode: (LIVE ? 'live' : 'demo') + (routed ? '+clean' : '') });
  const v = cache.peekLatest(key);
  if (!v || cache.peek(key) === undefined) void renderEntry(`${page}.html`, design, 'all', null, { providers: PROVIDERS }, true, routed);
  if (!v) return null;
  let e: Entry = v;
  if (e.html === null && e.why === 'failed') {
    // a page whose render runs past the request budget (the largest search pages) is served as today's page, but its
    // head still says whether it is indexable: rendered once more, for this only, with a longer budget (not served)
    const p = cache.peekLatest(probeKey(key));
    if (!p || cache.peek(probeKey(key)) === undefined) void renderEntry(`${page}.html`, design, 'all', null, { providers: PROVIDERS }, true, routed, true);
    if (!p) return null;
    e = p;
  }
  if (e.html === null) return e.why === 'not-found' ? { status: 404, robots: NOINDEX } : null;
  let verdict: Verdict = 'unknown';
  try { verdict = await exists(page, design.searchParams, null, listingIds); } catch { /* the render decides */ }
  return { status: e.notFound || verdict === 'no' ? 404 : 200, robots: e.robots };
}
// the English search pages of all Greece take 8–11 s to render on the server (2026-12-24, his seo.js): 30 s, once per data change
const PROBE_TIMEOUT_MS = Math.max(30_000, 4 * SSR_TIMEOUT_MS);
/** The key of a page's probe-only render (renderEntry probeOnly): its mode ends in +probe. */
const probeKey = (key: string) => { const i = key.lastIndexOf('|'); return `${key.slice(0, i)}+probe${key.slice(i)}`; };

function maybeWarm(version: string, day: string) {
  const tag = `${version}|${day}`;
  if (!PREWARM || tag === warmedTag || version === 'none') return;
  warmedTag = tag;
  warm.runs++; warm.lastTag = tag;
  const urls = [...hubs(), ...[...indexableSeo].slice(0, 200)];
  setImmediate(async () => {
    for (const set of ['all', 'gr'] as const) {
      for (const u of urls) {
        const url = new URL('https://rewize.com/' + u);
        const page = url.pathname.slice(1);
        if (!SSR_PAGES.has(page.replace(/\.html$/, ''))) continue;
        warm.queued++;
        const routed = CLEAN_URLS ? routedOf(page, url) ?? undefined : undefined;
        await renderEntry(page, routed?.design ?? url, set, set === 'gr' ? 'GR' : null, { providers: PROVIDERS }, true, routed);
      }
    }
    // then, with the clean addresses on, the pages whose indexability the sitemaps read (sitemaps.ts), for the full set
    if (CLEAN_URLS) {
      try {
        const { warmPages } = await import('../sitemaps');
        const pages = await warmPages();
        for (const [p, q] of pages) { warm.queued++; await probe(p, q); }
        // once those are rendered, the pages past the request budget get their probe-only render (probe above)
        for (let i = 0; i < 1800 && (cache.pending.background > 0 || cache.busy); i++) await new Promise((ok) => setTimeout(ok, 1000));
        for (const [p, q] of pages) await probe(p, q);
      }
      catch (e) { console.error(`[rewize-site] ssr pre-warm sitemaps: ${(e as Error)?.message ?? e}`); }
    }
    for (let i = 0; i < 1800 && (cache.pending.background > 0 || cache.busy); i++) await new Promise((ok) => setTimeout(ok, 1000));
    warm.done++;
  });
}
