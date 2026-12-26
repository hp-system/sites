// The render worker's main side (sites #641): one worker thread (worker.ts, bundled to dist/server/ssr-worker.mjs),
// one render at a time (cache.ts already queues them). What it adds over a render in the server's own thread:
//   - the event loop stays free while Theo's scripts run (a render takes 150–700 ms), so cached pages, data routes
//     and /healthz answer at once under load;
//   - the renders' memory has its own ceiling (resourceLimits): a render that runs out of it ends the worker, not
//     the server, and that request gets today's page;
//   - the worker is replaced after `maxRenders` renders or when its heap stays above `recycleMb` after a render, so
//     what jsdom leaves behind is given back to the system instead of raising the process's peak;
//   - a script that never returns is stopped: past the render's budget + 1 s the worker is terminated.
// RW_SSR_WORKER=0, or no bundled worker (astro dev, the unit tests): renders run in the server's thread (renderer.ts).
import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { RenderError, type RenderOpts, type RenderResult } from './renderer.ts';

export interface PoolOpts {
  /** the worker's old-generation ceiling, MB */
  heapMb?: number;
  /** the worker's young-generation size, MB */
  youngMb?: number;
  /** replace the worker after this many renders */
  maxRenders?: number;
  /** replace the worker when its heap after a render is above this, MB */
  recycleMb?: number;
}

/** The bundled worker (RW_SSR_WORKER_FILE, else dist/server/ssr-worker.mjs from the working directory), or null. */
export function workerFile(): string | null {
  const f = resolve(process.env.RW_SSR_WORKER_FILE || 'dist/server/ssr-worker.mjs');
  return existsSync(f) ? f : null;
}

export class RenderPool {
  private w: Worker | null = null;
  private renders = 0;
  private seq = 0;
  private busy: { id: number; ok: (r: RenderResult) => void; no: (e: Error) => void; data: RenderOpts['data']; timer: ReturnType<typeof setTimeout> } | null = null;
  readonly o: Required<PoolOpts>;
  readonly stats = { started: 0, recycled: 0, crashed: 0, killed: 0, lastHeapMb: 0 };

  private file: string;
  constructor(file: string, o: PoolOpts = {}) {
    this.file = file;
    this.o = { heapMb: o.heapMb ?? 192, youngMb: o.youngMb ?? 16, maxRenders: o.maxRenders ?? 300, recycleMb: o.recycleMb ?? 140 };
    // started at once, and replaced at once (drop): loading jsdom in a new worker takes about a second, which must not
    // fall on the next request's budget
    this.w = this.start();
  }

  /** The worker has loaded jsdom (about a second after a start): until then ssr.ts renders in its own thread. */
  ready = false;
  private waiters: ((ok: boolean) => void)[] = [];
  /** True once the worker is ready, false when `ms` pass first. */
  whenReady(ms: number): Promise<boolean> {
    if (this.ready) return Promise.resolve(true);
    if (ms <= 0) return Promise.resolve(false);
    return new Promise((ok) => {
      const f = (v: boolean) => { clearTimeout(t); ok(v); };
      const t = setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== f); ok(false); }, ms);
      this.waiters.push(f);
    });
  }

  private start(): Worker {
    this.ready = false;
    const w = new Worker(this.file, { resourceLimits: { maxOldGenerationSizeMb: this.o.heapMb, maxYoungGenerationSizeMb: this.o.youngMb } });
    this.stats.started++;
    this.renders = 0;
    w.unref();
    w.on('message', (m: any) => {
      if (m?.t === 'ready') { if (this.w === w) { this.ready = true; for (const f of this.waiters.splice(0)) f(true); } return; }
      const b = this.busy;
      if (!b || m?.id === undefined) return;
      if (m.t === 'data') {
        b.data(m.rel).then((a) => w.postMessage({ t: 'data', id: m.id, a }),
          (e) => w.postMessage({ t: 'data', id: m.id, a: { status: 500, body: String((e as Error)?.message ?? e) } }));
        return;
      }
      if (m.id !== b.id) return;
      this.stats.lastHeapMb = m.heapMb ?? 0;
      this.finish();
      if (m.t === 'done') b.ok(m.r as RenderResult);
      else b.no(new RenderError(m.reason === 'timeout' ? 'timeout' : 'error', m.message));
      if (++this.renders >= this.o.maxRenders || (m.heapMb ?? 0) > this.o.recycleMb) this.drop('recycled');
    });
    w.on('error', (e) => {
      // ERR_WORKER_OUT_OF_MEMORY and anything thrown outside a render: the worker is gone
      this.stats.crashed++;
      const b = this.busy;
      this.finish();
      this.w = null;
      this.ready = false;
      b?.no(new RenderError('error', `render worker: ${(e as Error)?.message ?? e}`));
    });
    w.on('exit', () => {
      if (this.w === w) { this.w = null; this.ready = false; }
      const b = this.busy;
      if (b) { this.finish(); b.no(new RenderError('error', 'render worker exited')); }
    });
    return w;
  }

  private finish() { if (this.busy) clearTimeout(this.busy.timer); this.busy = null; }

  private drop(why: 'recycled' | 'killed') {
    const w = this.w;
    this.w = null;
    this.ready = false;
    if (!w) return;
    this.stats[why]++;
    w.removeAllListeners('exit');
    w.on('exit', () => {});
    void w.terminate();
    if (!this.closed) this.w = this.start();
  }
  private closed = false;

  /** One render in the worker. Rejects with RenderError (timeout, error, a crashed or stopped worker). */
  render(o: RenderOpts & { tag: string }): Promise<RenderResult> {
    if (this.busy) return Promise.reject(new RenderError('error', 'render worker busy'));
    const w = this.w ?? (this.w = this.start());
    const id = ++this.seq;
    const { data, now, ...rest } = o;
    return new Promise<RenderResult>((ok, no) => {
      const timer = setTimeout(() => {
        // a script that never returns: the worker cannot answer, so it is stopped
        const b = this.busy;
        this.finish();
        this.drop('killed');
        b?.no(new RenderError('timeout', `render worker stopped after ${o.timeoutMs + 1000} ms`));
      }, o.timeoutMs + 1000);
      timer.unref?.();
      this.busy = { id, ok, no, data, timer };
      w.postMessage({ t: 'render', id, o: { ...rest, now: now?.getTime() } });
    });
  }

  /** Stops the worker (tests). */
  async close() { this.closed = true; const w = this.w; this.w = null; if (w) { w.removeAllListeners('exit'); await w.terminate(); } }
}
