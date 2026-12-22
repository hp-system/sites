// The server-render cache and queue (plan readiness-20261218-plan-rewize-ssr §3.1 cache.ts, sites #575).
//   key     page | sorted query | set (gr | all, D-20261221-SS-1 §2) | data version (catalog changedAt) | the catalogue
//           day | THEO_COMMIT | mode (live/demo). The day is in the key because the catalogue is stamped with the
//           day it is served (`snapshot`, data-local.ts) and some pages print it («στιγμιότυπο …», «Ενημερώθηκε …»):
//           an entry from yesterday is never served today, even when the data did not change.
//   LRU     at most `entries` entries and `bytes` bytes (defaults 3,000 and 96 MB).
//   flight  one render per key at a time: a second request for the same key waits for the first.
//   queue   one render at a time (jsdom is synchronous while a script runs); at most `queue` waiting; a request that
//           finds the queue full, or waits longer than its deadline, gets today's page (the caller's fallback) while
//           the render, if queued, still fills the cache.
// Stale-while-revalidate and pre-warming the hubs are phase 4.

export interface CacheOpts { entries?: number; bytes?: number; queue?: number }
export interface Stats { hits: number; misses: number; renders: number; fallback: number; failed: number; queueFull: number; entries: number; bytes: number }

export class QueueFull extends Error { constructor() { super('queue full'); } }
export class Deadline extends Error { constructor() { super('deadline'); } }

export function cacheKey(p: { page: string; search: string; set: 'gr' | 'all'; version: string; day: string; theo: string; mode: string }): string {
  const q = new URLSearchParams(p.search);
  const sorted = [...q.entries()].sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0));
  return [p.page, new URLSearchParams(sorted).toString(), p.set, p.version, p.day, p.theo, p.mode].join('|');
}

export class RenderCache<V extends { size: number }> {
  private map = new Map<string, V>();
  private flights = new Map<string, Promise<V>>();
  private waiting: (() => void)[] = [];
  /** a render is running */
  busy = false;
  private used = 0;
  readonly max: Required<CacheOpts>;
  readonly stats: Stats = { hits: 0, misses: 0, renders: 0, fallback: 0, failed: 0, queueFull: 0, entries: 0, bytes: 0 };

  constructor(o: CacheOpts = {}) {
    this.max = { entries: o.entries ?? 3000, bytes: o.bytes ?? 96 * 1024 * 1024, queue: o.queue ?? 20 };
  }

  peek(key: string): V | undefined { return this.map.get(key); }

  private put(key: string, v: V) {
    const old = this.map.get(key);
    if (old) { this.used -= old.size; this.map.delete(key); }
    if (v.size > this.max.bytes) return;
    this.map.set(key, v);
    this.used += v.size;
    for (const [k, x] of this.map) {
      if (this.map.size <= this.max.entries && this.used <= this.max.bytes) break;
      this.map.delete(k); this.used -= x.size;
    }
    this.stats.entries = this.map.size; this.stats.bytes = this.used;
  }

  /** The cached value, or a render through the queue. Rejects with QueueFull, Deadline or the render's error. */
  async get(key: string, render: () => Promise<V>, deadlineMs: number): Promise<V> {
    const hit = this.map.get(key);
    if (hit) {
      this.map.delete(key); this.map.set(key, hit);   // most recent last
      this.stats.hits++;
      return hit;
    }
    this.stats.misses++;
    let f = this.flights.get(key);
    if (!f) {
      if (this.waiting.length >= this.max.queue) { this.stats.queueFull++; throw new QueueFull(); }
      f = this.run(render).then((v) => { this.put(key, v); return v; }).finally(() => this.flights.delete(key));
      f.catch(() => { this.stats.failed++; });
      this.flights.set(key, f);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Deadline()), deadlineMs); });
    try { return await Promise.race([f, late]); } finally { clearTimeout(timer); }
  }

  private async run(render: () => Promise<V>): Promise<V> {
    if (this.busy) await new Promise<void>((ok) => this.waiting.push(ok));
    this.busy = true;
    this.stats.renders++;
    try { return await render(); } finally {
      const next = this.waiting.shift();
      if (next) next(); else this.busy = false;
    }
  }
}
