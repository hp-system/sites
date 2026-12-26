// The server-render cache and queue (plan readiness-20261218-plan-rewize-ssr §3.1 cache.ts, §5 phase 4; sites #575, #641).
//   key     page | sorted query | set (gr | all, D-20261221-SS-1 §2) | the catalogue day | THEO_COMMIT | mode (live/demo)
//           | data version (catalog changedAt). The day is in the key because the catalogue is stamped with the
//           day it is served (`snapshot`, data-local.ts) and some pages print it («στιγμιότυπο …», «Ενημερώθηκε …»):
//           an entry from yesterday is never served today, even when the data did not change.
//   stale   the key without its data version is the page's `base`. When the data changes, a request whose page is
//           cached for an older version gets that page at once (stale-while-revalidate) and the page is rendered
//           again in the background, once (single-flight); the new page then replaces the old one.
//   LRU     at most `entries` entries and `bytes` bytes (defaults 3,000 and 96 MB).
//   flight  one render per key at a time: a second request for the same key waits for the first.
//   queue   one render at a time (jsdom is synchronous while a script runs); at most `queue` requests waiting; a
//           request that finds the queue full, or waits longer than its deadline, gets today's page (the caller's
//           fallback) while the render, if queued, still fills the cache. Background renders (revalidation, pre-warm)
//           wait in a queue of their own (at most `background`) and run only when no request is waiting.

export interface CacheOpts { entries?: number; bytes?: number; queue?: number; background?: number }
export interface Stats {
  hits: number; stale: number; misses: number; renders: number; backgroundRenders: number; fallback: number; failed: number;
  queueFull: number; backgroundDropped: number; entries: number; bytes: number;
}

export class QueueFull extends Error { constructor() { super('queue full'); } }
export class Deadline extends Error { constructor() { super('deadline'); } }

export interface KeyParts { page: string; search: string; set: 'gr' | 'all'; version: string; day: string; theo: string; mode: string }

/** The page's key without the data version (the part a newer render of the same page shares). */
export function baseKey(p: Omit<KeyParts, 'version'>): string {
  const q = new URLSearchParams(p.search);
  const sorted = [...q.entries()].sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0));
  return [p.page, new URLSearchParams(sorted).toString(), p.set, p.day, p.theo, p.mode].join('|');
}
export function cacheKey(p: KeyParts): string { return `${baseKey(p)}|${p.version}`; }
// a key without a version (tests, ad hoc keys) is its own base
const baseOf = (key: string) => (key.includes('|') ? key.slice(0, key.lastIndexOf('|')) : key);

export class RenderCache<V extends { size: number }> {
  private map = new Map<string, V>();
  private latest = new Map<string, string>();   // base → the newest key in `map`
  private flights = new Map<string, Promise<V>>();
  private waiting: (() => void)[] = [];
  private later: (() => void)[] = [];
  /** a render is running */
  busy = false;
  private used = 0;
  readonly max: Required<CacheOpts>;
  readonly stats: Stats = { hits: 0, stale: 0, misses: 0, renders: 0, backgroundRenders: 0, fallback: 0, failed: 0, queueFull: 0, backgroundDropped: 0, entries: 0, bytes: 0 };

  constructor(o: CacheOpts = {}) {
    this.max = { entries: o.entries ?? 3000, bytes: o.bytes ?? 96 * 1024 * 1024, queue: o.queue ?? 20, background: o.background ?? 2000 };
  }

  peek(key: string): V | undefined { return this.map.get(key); }
  /** The entry of the key, else the newest entry of the same page (an older data version), without counting it. */
  peekLatest(key: string): V | undefined {
    const l = this.latest.get(baseOf(key));
    return this.map.get(key) ?? (l ? this.map.get(l) : undefined);
  }
  has(key: string): boolean { return this.map.has(key) || this.flights.has(key); }
  /** requests waiting for a render, and background renders waiting */
  get pending() { return { requests: this.waiting.length, background: this.later.length }; }

  private remove(key: string) {
    const x = this.map.get(key);
    if (!x) return;
    this.map.delete(key); this.used -= x.size;
    const b = baseOf(key);
    if (this.latest.get(b) === key) this.latest.delete(b);
  }

  private put(key: string, v: V) {
    this.remove(key);
    const b = baseOf(key);
    // the newer page of the same base replaces the older one (renders run one at a time, in order)
    const prev = this.latest.get(b);
    if (prev && prev !== key) this.remove(prev);
    if (v.size > this.max.bytes) { this.sync(); return; }
    this.map.set(key, v);
    this.latest.set(b, key);
    this.used += v.size;
    for (const k of this.map.keys()) {
      if (this.map.size <= this.max.entries && this.used <= this.max.bytes) break;
      this.remove(k);
    }
    this.sync();
  }
  private sync() { this.stats.entries = this.map.size; this.stats.bytes = this.used; }

  /**
   * The cached value, a stale one of the same page while it is rendered again (`usable(v)`: a stale value may be
   * served; failures are not), or a render through the queue. Rejects with QueueFull, Deadline or the render's error.
   */
  async get(key: string, render: () => Promise<V>, deadlineMs: number, usable: (v: V) => boolean = () => true): Promise<V> {
    const hit = this.map.get(key);
    if (hit) {
      this.map.delete(key); this.map.set(key, hit);   // most recent last
      this.stats.hits++;
      return hit;
    }
    const prev = this.latest.get(baseOf(key));
    const old = prev && this.map.get(prev);
    if (old && usable(old)) {
      this.stats.stale++;
      this.background(key, render);
      return old;
    }
    this.stats.misses++;
    let f = this.flights.get(key);
    if (!f) {
      if (this.waiting.length >= this.max.queue) { this.stats.queueFull++; throw new QueueFull(); }
      f = this.fly(key, render, false);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Deadline()), deadlineMs); });
    try { return await Promise.race([f, late]); } finally { clearTimeout(timer); }
  }

  /** A render for the cache only, when nothing else waits (revalidation, pre-warm). False when it was not queued. */
  background(key: string, render: () => Promise<V>): boolean {
    if (this.map.has(key) || this.flights.has(key)) return true;
    if (this.later.length >= this.max.background) { this.stats.backgroundDropped++; return false; }
    this.fly(key, render, true).catch(() => {});
    return true;
  }

  private fly(key: string, render: () => Promise<V>, low: boolean): Promise<V> {
    const f = this.run(render, low).then((v) => { this.put(key, v); return v; }).finally(() => this.flights.delete(key));
    f.catch(() => { this.stats.failed++; });
    this.flights.set(key, f);
    return f;
  }

  private async run(render: () => Promise<V>, low: boolean): Promise<V> {
    if (this.busy) await new Promise<void>((ok) => (low ? this.later : this.waiting).push(ok));
    this.busy = true;
    this.stats.renders++;
    if (low) this.stats.backgroundRenders++;
    try { return await render(); } finally {
      const next = this.waiting.shift() ?? this.later.shift();
      if (next) next(); else this.busy = false;
    }
  }
}
