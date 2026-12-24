// What a jsdom window lacks, or must not do, for Theo's scripts to run on the server (plan
// readiness-20261218-plan-rewize-ssr §3.1 shims.ts, sites #575). Installed before his first script:
//   fetch            → in-process data (the caller's `data` function: lib/data-local.ts on the server); any URL that is
//                      not under this origin's /data/ is refused, so the renderer never reaches the network
//   storage          → empty localStorage / sessionStorage of this render only (a guest who never visited)
//   matchMedia       → a desktop of 1280×800 with a fine pointer (the client's own layout redraws the phone's)
//   observers        → IntersectionObserver / ResizeObserver that never call back (nothing is visible on a server)
//   rAF, scroll…     → requestAnimationFrame as a 0 ms timer; scrollTo/scrollBy/scrollIntoView, dialogs, canvas: no-ops
//   CSS.escape       → polyfill
//   L (Leaflet)      → a chainable no-op: maps are drawn in the browser only
//   timers           → counted, so the renderer knows when the page has settled (renderer.ts)
//   clock (tests)    → a fixed Date and the oracle's seeded Math.random (scripts/lib/visible-text.mjs), only when `now`
//                      is given
import type { DOMWindow } from 'jsdom';

export interface FetchAnswer { status: number; body: string | Uint8Array; headers?: Record<string, string> }
export type DataFn = (rel: string) => Promise<FetchAnswer>;

export interface ShimOpts {
  /** answers `data/<rel>` (rel without the `data/` prefix) */
  data: DataFn;
  /** fixed clock (tests only): Date and Math.random as in the oracle */
  now?: Date;
  /** timers longer than this do not hold the render (ms) */
  shortTimerMs?: number;
}

export interface Tracker {
  /** fetches not yet answered */
  inflight: number;
  /** pending timers of ≤ shortTimerMs */
  timers: number;
  /** URLs refused by the fetch shim */
  refused: string[];
  /** stop counting and cancel every timer the page set (before window.close) */
  stop(): void;
}

const MEDIA = { width: 1280, height: 800 };

/** Evaluates a media query for the server's desktop. Unknown features are false. */
export function mediaMatches(query: string): boolean {
  return query.split(',').some((part) => {
    let q = part.trim().toLowerCase();
    let not = false;
    if (q.startsWith('not ')) { not = true; q = q.slice(4); }
    q = q.replace(/^only\s+/, '');
    const terms = q.split(/\s+and\s+/).map((t) => t.trim()).filter(Boolean);
    const ok = terms.every((t) => {
      if (t === 'all' || t === 'screen') return true;
      if (t === 'print') return false;
      const m = /^\(\s*([a-z-]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(t);
      if (!m) return false;
      const [, f, v = ''] = m;
      const px = (s: string) => { const n = parseFloat(s); return /em$/.test(s) ? n * 16 : n; };
      switch (f) {
        case 'min-width': return MEDIA.width >= px(v);
        case 'max-width': return MEDIA.width <= px(v);
        case 'min-height': return MEDIA.height >= px(v);
        case 'max-height': return MEDIA.height <= px(v);
        case 'orientation': return v === 'landscape';
        case 'hover': case 'any-hover': return v === 'hover';
        case 'pointer': case 'any-pointer': return v === 'fine';
        case 'prefers-reduced-motion': return v === 'no-preference';
        case 'prefers-color-scheme': return v === 'light';
        case 'display-mode': return v === 'browser';
        default: return false;
      }
    });
    return not ? !ok : ok;
  });
}

// The oracle's seeded Math.random (mulberry32), the same seed as scripts/lib/visible-text.mjs SEED_RANDOM.
const SEED_SRC = `(() => { let a = 0x2f6b1c3d; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
const clockSrc = (ms: number) => `(() => { const R = Date; const T = ${ms};
  function D(...a) { if (!new.target) return new R(T).toString(); return a.length ? new R(...a) : new R(T); }
  D.prototype = R.prototype; Object.defineProperty(R.prototype, 'constructor', { value: D, writable: true, configurable: true });
  D.now = () => T; D.parse = R.parse; D.UTC = R.UTC; Date = D; window.Date = D; })();`;

class MemoryStorage {
  #m = new Map<string, string>();
  get length() { return this.#m.size; }
  key(i: number) { return [...this.#m.keys()][i] ?? null; }
  getItem(k: string) { return this.#m.has(String(k)) ? this.#m.get(String(k))! : null; }
  setItem(k: string, v: unknown) { this.#m.set(String(k), String(v)); }
  removeItem(k: string) { this.#m.delete(String(k)); }
  clear() { this.#m.clear(); }
}

/** A callable, constructible, chainable nothing: every property and call answers itself; never a thenable. */
function noopProxy(): unknown {
  const fn = function () { /* nothing */ };
  let p: any;
  const handler: ProxyHandler<any> = {
    get: (_t, k) => {
      if (k === 'then') return undefined;
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () { /* empty */ };
      if (k === 'toString' || k === 'valueOf') return () => '';
      if (k === 'length') return 0;
      return p;
    },
    apply: () => p,
    construct: () => p,
    set: () => true,
    has: () => true,
  };
  p = new Proxy(fn, handler);
  return p;
}

export function installShims(window: DOMWindow, opts: ShimOpts): Tracker {
  const w = window as any;
  const short = opts.shortTimerMs ?? 200;
  const tracker: Tracker = { inflight: 0, timers: 0, refused: [], stop: () => {} };
  let stopped = false;

  if (opts.now) { w.eval(clockSrc(opts.now.getTime())); w.eval(SEED_SRC); }

  // ── timers: counted while pending; all cancelled at the end of the render ──
  const live = new Map<number, boolean>();   // id → short (holds the render)
  const st = w.setTimeout.bind(w), ct = w.clearTimeout.bind(w), si = w.setInterval.bind(w), ci = w.clearInterval.bind(w);
  w.setTimeout = (cb: unknown, ms?: number, ...args: unknown[]) => {
    if (stopped) return 0;
    const isShort = !(Number(ms) > short);
    const id: number = st(() => {
      if (live.get(id)) tracker.timers--;
      live.delete(id);
      if (typeof cb === 'function') cb(...args); else if (typeof cb === 'string') w.eval(cb);
    }, ms);
    live.set(id, isShort);
    if (isShort) tracker.timers++;
    return id;
  };
  w.clearTimeout = (id: number) => { if (live.has(id)) { if (live.get(id)) tracker.timers--; live.delete(id); } ct(id); };
  const intervals = new Set<number>();
  w.setInterval = (cb: unknown, ms?: number, ...args: unknown[]) => { if (stopped) return 0; const id = si(cb, ms, ...args); intervals.add(id); return id; };
  w.clearInterval = (id: number) => { intervals.delete(id); ci(id); };
  w.requestAnimationFrame = (cb: (t: number) => void) => w.setTimeout(() => cb(w.performance.now()), 0);
  w.cancelAnimationFrame = (id: number) => w.clearTimeout(id);
  w.requestIdleCallback = (cb: (d: unknown) => void) => w.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 0 }), 0);
  w.cancelIdleCallback = (id: number) => w.clearTimeout(id);
  tracker.stop = () => {
    stopped = true;
    for (const id of live.keys()) ct(id);
    for (const id of intervals) ci(id);
    live.clear(); intervals.clear(); tracker.timers = 0;
  };

  // ── storage: this render only ──
  for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(w, k, { value: new MemoryStorage(), configurable: true });

  // ── layout and device ──
  w.matchMedia = (q: string) => ({
    matches: mediaMatches(String(q)), media: String(q), onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  });
  Object.defineProperty(w, 'innerWidth', { value: MEDIA.width, configurable: true });
  Object.defineProperty(w, 'innerHeight', { value: MEDIA.height, configurable: true });
  class NoObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  w.IntersectionObserver = NoObserver;
  w.ResizeObserver = NoObserver;
  w.scrollTo = w.scroll = w.scrollBy = () => {};
  const EP = w.Element.prototype;
  EP.scrollIntoView = function () {};
  EP.scrollTo = EP.scroll = EP.scrollBy = function () {};
  if (!EP.animate) EP.animate = function () { return { finished: Promise.resolve(), cancel() {}, finish() {}, play() {}, pause() {}, onfinish: null, addEventListener() {} }; };
  const DP = w.HTMLDialogElement?.prototype;
  if (DP) {
    if (!DP.showModal) DP.showModal = function (this: any) { this.setAttribute('open', ''); };
    if (!DP.show) DP.show = function (this: any) { this.setAttribute('open', ''); };
    if (!DP.close) DP.close = function (this: any) { this.removeAttribute('open'); };
  }
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.HTMLMediaElement.prototype.play = () => Promise.resolve();
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLMediaElement.prototype.load = () => {};
  w.alert = () => {}; w.confirm = () => false; w.prompt = () => null; w.print = () => {};
  w.open = () => null;
  if (!w.CSS) w.CSS = {};
  if (!w.CSS.escape) {
    w.CSS.escape = (v: unknown) => String(v).replace(/[\0-\x1f\x7f]|^-?\d|^-$|[^\w-]/g, (c, i) =>
      (c === '\0' ? '�' : /[\0-\x1f\x7f]/.test(c) || (/\d/.test(c) && (i === 0 || i === 1)) ? `\\${c.charCodeAt(0).toString(16)} ` : `\\${c}`));
  }
  if (!w.CSS.supports) w.CSS.supports = () => false;
  w.L = noopProxy();

  // ── fetch: in-process data only ──
  const origin = w.location.origin;
  w.fetch = (input: unknown, init?: { method?: string }) => {
    const raw = typeof input === 'string' ? input : (input as any)?.url ?? String(input);
    let u: URL;
    // against the document's base: <base href="/"> under a clean address (/akinito/<id>), sites #642
    try { u = new URL(raw, w.document.baseURI); } catch { return w.Promise.reject(new w.TypeError('Failed to fetch')); }
    const method = String(init?.method || 'GET').toUpperCase();
    if (u.origin !== origin || !u.pathname.startsWith('/data/') || method !== 'GET' || stopped) {
      tracker.refused.push(u.origin === origin ? u.pathname : u.href);
      return w.Promise.reject(new w.TypeError('Failed to fetch'));
    }
    tracker.inflight++;
    return new w.Promise((ok: (r: unknown) => void, no: (e: unknown) => void) => {
      opts.data(decodeURIComponent(u.pathname.slice('/data/'.length))).then((a) => {
        // answered on a later task, as a network answer is: never inside the script that asked
        setImmediate(() => { tracker.inflight--; if (!stopped) ok(response(w, u.href, a)); });
      }, (e) => { setImmediate(() => { tracker.inflight--; no(new w.TypeError(`Failed to fetch: ${(e as Error)?.message ?? e}`)); }); });
    });
  };
  return tracker;
}

function response(w: any, url: string, a: FetchAnswer) {
  const text = typeof a.body === 'string' ? a.body : Buffer.from(a.body).toString('utf8');
  const headers = new Map(Object.entries(a.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: a.status >= 200 && a.status < 300, status: a.status, statusText: a.status === 200 ? 'OK' : a.status === 404 ? 'Not Found' : '',
    url, redirected: false, type: 'basic',
    headers: { get: (k: string) => headers.get(String(k).toLowerCase()) ?? null, has: (k: string) => headers.has(String(k).toLowerCase()) },
    text: () => w.Promise.resolve(text),
    json: () => new w.Promise((ok: (v: unknown) => void, no: (e: unknown) => void) => { try { ok(w.JSON.parse(text)); } catch (e) { no(new w.SyntaxError(String((e as Error).message))); } }),
    clone() { return response(w, url, a); },
  };
}
