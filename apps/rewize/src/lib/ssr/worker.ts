// The render worker (sites #641, plan readiness-20261218-plan-rewize-ssr §5 phase 4): renderer.ts in a worker thread,
// so a render never blocks the server's event loop, and its memory is its own heap with its own ceiling. pool.ts
// starts it, sends one render at a time and answers its data requests; the worker never reads the catalogue itself.
// Bundled to dist/server/ssr-worker.mjs by scripts/build-worker.mjs (jsdom stays a package).
//
//   main → worker   { t: 'render', id, o }                       o: RenderOpts without `data`, plus `tag`
//   worker → main   { t: 'data', id, rel }                       one data/<rel> request of Theo's scripts
//   main → worker   { t: 'data', id, a }                         its answer (data-local.ts)
//   worker → main   { t: 'done', id, r, heapMb } | { t: 'fail', id, reason, message, heapMb }
//   worker → main   { t: 'ready' }                               once, when jsdom is loaded (pool.ts ready)
//
// The data a page set shares (listings.json, est.json, Theo's own files) is kept here per `tag` (set | data version |
// day): the second page of the same set reads it from memory instead of a copy from the main thread. A listing's
// own file (property/<id>.json) and the member file are asked for every time.
import { parentPort } from 'node:worker_threads';
import { renderPage, RenderError, type RenderOpts } from './renderer.ts';
import type { FetchAnswer } from './shims.ts';

if (!parentPort) throw new Error('ssr-worker: not in a worker thread');
const port = parentPort;

let seq = 0;
const asked = new Map<number, (a: FetchAnswer) => void>();
const kept = new Map<string, Map<string, FetchAnswer>>();   // tag → rel → answer (the last 3 tags)
const shared = (rel: string) => !rel.startsWith('property/') && rel !== 'demo-user.json';

function data(tag: string) {
  return (rel: string): Promise<FetchAnswer> => {
    const mine = kept.get(tag);
    const hit = shared(rel) ? mine?.get(rel) : undefined;
    if (hit) return Promise.resolve(hit);
    const id = ++seq;
    return new Promise<FetchAnswer>((ok) => {
      asked.set(id, (a) => {
        if (shared(rel) && a.status === 200) {
          let m = kept.get(tag);
          if (!m) {
            m = new Map();
            kept.set(tag, m);
            while (kept.size > 3) kept.delete(kept.keys().next().value as string);
          }
          m.set(rel, a);
        }
        ok(a);
      });
      port.postMessage({ t: 'data', id, rel });
    });
  };
}

const heapMb = () => Math.round(process.memoryUsage().heapUsed / 1048576);
const gc = (globalThis as any).gc as (() => void) | undefined;

port.on('message', async (m: any) => {
  if (m?.t === 'data') { const f = asked.get(m.id); asked.delete(m.id); f?.(m.a); return; }
  if (m?.t !== 'render') return;
  const o = m.o as Omit<RenderOpts, 'data' | 'now'> & { now?: number; tag: string };
  try {
    const r = await renderPage({ ...o, now: o.now === undefined ? undefined : new Date(o.now), data: data(o.tag) });
    port.postMessage({ t: 'done', id: m.id, r, heapMb: heapMb() });
  } catch (e) {
    const reason = e instanceof RenderError ? e.reason : 'error';
    port.postMessage({ t: 'fail', id: m.id, reason, message: String((e as Error)?.message ?? e), heapMb: heapMb() });
  }
  // the two closed jsdom windows of this render: collected now (--expose-gc), between renders
  if (gc) setImmediate(gc);
});
port.postMessage({ t: 'ready' });
