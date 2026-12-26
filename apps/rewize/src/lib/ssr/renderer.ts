// One server render of one Theo page in jsdom (plan readiness-20261218-plan-rewize-ssr §4.1, sites #575).
// His own scripts draw the page, as in a browser; nothing of his is copied or edited.
//
// How a render goes:
//  1. The page's source is what a guest's browser gets (theo.ts stitch: RWLive of a guest in live mode, the bridge),
//     without the robots guard. It is parsed by the render's own window (DOMParser: no script runs there).
//  2. An empty jsdom window (no script runs by itself, nothing is fetched) gets the shims (shims.ts).
//  3. The parser is replayed: the source's nodes are appended one by one in document order, and every classic
//     script runs when the parser reaches it, so a script sees only what is above it, as in a browser.
//     `document.write` inserts after the running script (i18n.js writes its dictionary scripts so). `defer` scripts
//     run after the last node, then DOMContentLoaded, then load. Scripts a page inserts itself (auth.js, chat.js,
//     bf-window.js) run after DOMContentLoaded, in the order inserted: the oracle's order too (visible-text.mjs holds
//     auth.js until DOMContentLoaded, so i18n.js translates before auth.js reads the header).
//  4. Settle: done when no shimmed fetch is in flight and no timer ≤ 200 ms is pending over two turns; past the
//     timeout → error. An uncaught exception in his scripts → error (the server then serves today's page).
//  5. The rendered document goes to transplant.ts.
//  6. Rehearsal: the result is run once more in a second window, as the browser will run Theo's scripts on top of it.
//     An uncaught exception there → error (the browser would meet it too: e.g. a not-found branch that removed an
//     element his boot code needs). An element his scripts append again into a container that already holds an equal
//     server-drawn copy (property.js paintDemo: the demo's sample switcher) would show twice in the browser: the
//     server's copy is left out, the browser draws it. Idempotent appends (bf-window.js checks first) stay.
//  7. Both windows are closed. One render at a time (cache.ts queue).
import { JSDOM, VirtualConsole } from 'jsdom';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { installShims, type DataFn } from './shims.ts';
import { transplant, serialize, type Transplanted } from './transplant.ts';

export const ORIGIN = 'https://rewize.com';

export interface RenderOpts {
  /** Theo's file, e.g. 'property.html' */
  page: string;
  /** the query as the visitor sent it, with '?' or empty */
  search: string;
  /** the page's source: theo.ts stitch() of his template for a guest (no robots guard) */
  source: string;
  /** his template as he wrote it (transplant.ts keeps its scripts) */
  template: string;
  /** data/<rel> answers (lib/data-local.ts) */
  data: DataFn;
  timeoutMs: number;
  /** fixed clock (tests only) */
  now?: Date;
  /** the address the page is rendered at (path + query) when it is not its file name: a clean address (sites #642) */
  url?: string;
  /** scripts that are not files: path → source (/_rw/routes.js, made by src/lib/routes.ts) */
  scripts?: Record<string, string>;
}
export interface RenderResult extends Transplanted {
  ms: number; warnings: string[];
  /** Theo's not-found state (rw-seo.js RWSeo.notFound was called) */
  notFound: boolean;
  /** a not-found state that cannot run again on its own result: serve his page (html is empty) */
  asToday?: boolean;
  dropped: number;
}

const THEO = resolve(process.env.THEO_DIR || 'theo');
/** the bridge: bridge/ in the repo, dist/client/_rw/ in the image */
function bridgeFile(): string {
  const c = [process.env.RW_BRIDGE_FILE, 'bridge/bridge.js', 'dist/client/_rw/bridge.js'].filter(Boolean) as string[];
  const f = c.map((p) => resolve(p)).find((p) => existsSync(p));
  if (!f) throw new Error('bridge.js not found');
  return f;
}

// Compiled scripts, by path: compiled once, run in every window (a vm.Script is not bound to a context).
const compiled = new Map<string, vm.Script | null>();
const virtual = new Map<string, { src: string; s: vm.Script }>();
function script(path: string, extra?: Record<string, string>): vm.Script | null {
  const v = extra?.[path];
  if (v !== undefined) {
    const was = virtual.get(path);
    if (was && was.src === v) return was.s;
    const s = new vm.Script(v, { filename: path });
    virtual.set(path, { src: v, s });
    return s;
  }
  if (compiled.has(path)) return compiled.get(path)!;
  let file: string | null = null;
  if (path === '/_rw/bridge.js') file = bridgeFile();
  else if (/^\/[\w./-]+\.js$/.test(path) && !path.includes('..')) file = join(THEO, path);
  let s: vm.Script | null = null;
  if (file && existsSync(file)) s = new vm.Script(readFileSync(file, 'utf8'), { filename: path });
  compiled.set(path, s);
  return s;
}

const isClassic = (el: Element) => {
  const t = (el.getAttribute('type') || '').trim().toLowerCase();
  return !t || t === 'text/javascript' || t === 'application/javascript';
};

export class RenderError extends Error {
  reason: 'timeout' | 'error';
  constructor(reason: 'timeout' | 'error', message: string) { super(message); this.reason = reason; }
}

const MARK = 'data-rw-i';

export async function renderPage(o: RenderOpts): Promise<RenderResult> {
  const t0 = performance.now();
  const deadline = t0 + o.timeoutMs;
  const warnings: string[] = [];
  const one = await pass(o, o.source, deadline, warnings);
  let two: Pass | null = null;
  try {
    if (one.errors.length) throw new RenderError('error', one.errors.slice(0, 3).join(' | '));
    const t = transplant(o.template, one.doc, one.templateNodes);
    // the rehearsal's source: the result, each body element numbered, with the same per-request tags as o.source
    const els = [...one.doc.body.querySelectorAll('*')];
    els.forEach((el, i) => el.setAttribute(MARK, String(i)));
    const tagsAt = o.template.indexOf('>', o.template.search(/<head[^>]*>/i)) + 1;
    const tags = o.source.slice(tagsAt, tagsAt + o.source.length - o.template.length);
    const marked = serialize(o.template, one.doc);
    const at = marked.indexOf('>', marked.search(/<head[^>]*>/i)) + 1;
    two = await pass(o, marked.slice(0, at) + tags + marked.slice(at), deadline, warnings);
    // Theo's not-found branch of area.js and seo.js replaces the container his boot code listens on: on its own
    // result that code throws, so such a page is not served from the server; it stays his page, answered 404 (ssr.ts).
    if (two.errors.length && one.notFound) {
      warnings.push(`not-found state not servable from the server: ${two.errors[0]}`);
      return { ...t, html: '', notFound: true, asToday: true, dropped: 0, ms: Math.round(performance.now() - t0), warnings };
    }
    if (two.errors.length) throw new RenderError('error', `on its own result (the browser would meet it too): ${two.errors.slice(0, 3).join(' | ')}`);
    // appends that would show twice: a runtime element whose parent is a server-drawn element holding an equal copy
    const strip = (h: string) => h.replace(/ data-rw-i="\d+"/g, '');
    const twice = new Set<number>();
    for (const el of two.doc.body.querySelectorAll('*')) {
      const p = el.parentElement;
      if (!p || el.hasAttribute(MARK) || !p.hasAttribute(MARK)) continue;
      const html = el.outerHTML;
      for (const c of p.children) if (c !== el && c.hasAttribute(MARK) && strip(c.outerHTML) === html) twice.add(Number(c.getAttribute(MARK)));
    }
    // A title his scripts build from the page's starting title (list.js LIST_TITLE, blog.js TITLE + « · σελίδα N»)
    // would get its suffix twice when the browser starts from the server's title: the rehearsal shows it (its title
    // differs from the first pass's). Then a marked inline script right after <title> puts the template's title back
    // as the parser reads it, so his scripts start where they start in the client; crawlers without JS keep the full one.
    if (two.doc.title !== one.doc.title) {
      const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(o.template);
      const title = one.doc.head.querySelector('title');
      if (m && title) {
        const tmp = one.doc.createElement('textarea');
        tmp.innerHTML = m[1];
        const fix = one.doc.createElement('script');
        fix.setAttribute('data-rw-ssr', 'title');
        fix.textContent = `document.title=${JSON.stringify(tmp.value).replace(/</g, '\\u003c')}`;
        title.after(fix);
        warnings.push('title built from the starting title: restored for the browser');
      }
    }
    for (const i of twice) els[i]?.remove();
    for (const el of els) el.removeAttribute(MARK);
    if (twice.size) warnings.push(`appended again in the browser, left to it: ${twice.size}`);
    holdFirstPaint(one.doc);
    return { ...t, html: serialize(o.template, one.doc), notFound: one.notFound, dropped: twice.size, ms: Math.round(performance.now() - t0), warnings };
  } finally {
    one.close();
    two?.close();
  }
}

// A first paint before the parser has reached the end of <main> can show a block half-built, then move it as the
// parser fills it: the blocks at the top of Theo's pages are laid out from their end or their centre (styles.css
// `section.hero` and company.css `.co-hero`: centred; prices.css `.pr-head`: align-items end; area.css
// `.ar-hero__copy`: anchored to the bottom), so each node the parser adds moves what is already drawn. On a busy
// machine that paint lands mid-block (sites #652: home 0.06 in CI; #656: company 0.036, prices 0.013), on an idle
// one after it. `<link rel="expect" blocking="render">` holds the first paint until the element it names is parsed;
// Chrome lets go at that element's start tag, so it names the last element with an id in <main> (or the element
// right after <main>, when that has one): the first frame has the whole main block but what follows that element.
// Never past an external script in <main> (the paint would wait for its download). The pages are 25–60 kB (under
// 12 kB gzipped), so the hold costs the parse of the rest of <main>, measured in milliseconds.
// Other browsers ignore the tag. Theo's client page has the same race.
export function paintHoldTarget(doc: Document): string | null {
  const main = doc.body?.querySelector('main');
  if (!main) return null;
  const seen = new Map<string, number>();
  for (const el of doc.querySelectorAll('[id]')) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
  const usable = (el: Element | null) => !!el && /^[A-Za-z][\w-]*$/.test(el.id) && seen.get(el.id) === 1;
  const blocking = [...main.querySelectorAll('script[src]')].find((s) => !s.hasAttribute('async') && !s.hasAttribute('defer') && s.getAttribute('type') !== 'module');
  const next = main.nextElementSibling;
  if (!blocking && next && next.tagName !== 'SCRIPT' && usable(next)) return next.id;
  const inside = [...main.querySelectorAll('[id]')].filter((el) => usable(el) && (!blocking || el.compareDocumentPosition(blocking) & 4));
  return inside.at(-1)?.id ?? null;
}

function holdFirstPaint(doc: Document): void {
  const id = paintHoldTarget(doc);
  if (!id) return;
  const link = doc.createElement('link');
  link.setAttribute('rel', 'expect');
  link.setAttribute('href', `#${id}`);
  link.setAttribute('blocking', 'render');
  doc.head.append(link);
}

interface Pass { doc: Document; templateNodes: WeakSet<Node>; errors: string[]; notFound: boolean; close(): void }

async function pass(o: RenderOpts, source: string, deadline: number, warnings: string[]): Promise<Pass> {
  const errors: string[] = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e: any) => {
    const msg = String(e?.message || e).split('\n')[0];
    if (e?.type === 'not-implemented' || /^Not implemented/.test(msg)) warnings.push(msg);
    else if (/Could not parse CSS stylesheet/.test(msg)) warnings.push(msg);
    else errors.push(`${msg}${e?.cause?.stack ? ' ' + String(e.cause.stack).split('\n').slice(0, 2).join(' ') : ''}`);
  });
  vc.on('error', (...a: unknown[]) => warnings.push('console.error: ' + a.map(String).join(' ').slice(0, 200)));

  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
    url: ORIGIN + (o.url ?? '/' + o.page + o.search), runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  });
  const w = dom.window as any;
  const doc = w.document as Document;
  let tracker: ReturnType<typeof installShims> | null = null;
  // A promise of his that rejects unhandled (a throw inside a .then) is a page error in the browser too (Chrome's
  // pageerror), so it fails the render like a thrown error. Only this window's promises are taken; any other
  // rejection keeps Node's default (uncaught), as if the listener were not there.
  const onRejection = (reason: any, promise: Promise<unknown>) => {
    if (promise instanceof w.Promise) { errors.push(`unhandled rejection: ${String(reason?.message || reason).split('\n')[0]}`); return; }
    if (process.listenerCount('unhandledRejection') === 1) process.nextTick(() => { throw reason; });
  };
  process.on('unhandledRejection', onRejection);
  const close = () => { process.off('unhandledRejection', onRejection); tracker?.stop(); w.close(); };
  try {
    // jsdom's own load events for the empty document come first, so they never reach Theo's listeners
    if (doc.readyState !== 'complete') await new Promise((ok) => w.addEventListener('load', ok, { once: true }));
    tracker = installShims(dom.window, { data: o.data, now: o.now });
    const tr = tracker;
    const ctx = dom.getInternalVMContext();
    let state: DocumentReadyState = 'loading';
    Object.defineProperty(doc, 'readyState', { configurable: true, get: () => state });

    const templateNodes = new WeakSet<Node>();
    // Theo's own not-found signal (rw-seo.js RWSeo.notFound): the page is served with HTTP 404 (ssr.ts, phase 3).
    let notFound = false;
    const watchNotFound = () => {
      const seo = w.RWSeo;
      if (!seo || typeof seo.notFound !== 'function' || seo.notFound.__rw) return;
      const orig = seo.notFound;
      seo.notFound = Object.assign(function (this: unknown, ...a: unknown[]) { notFound = true; return orig.apply(this, a); }, { __rw: true });
    };
    const run = (el: HTMLScriptElement | null, s: vm.Script | null, label: string) => {
      if (!s) { errors.push(`script not found: ${label}`); return; }
      Object.defineProperty(doc, 'currentScript', { configurable: true, get: () => el });
      try { s.runInContext(ctx); } catch (e) { errors.push(`${label}: ${(e as Error)?.message ?? e}`); }
      watchNotFound();
      Object.defineProperty(doc, 'currentScript', { configurable: true, get: () => null });
    };
    const runInline = (el: HTMLScriptElement, label: string) => {
      let s: vm.Script | null = null;
      try { s = new vm.Script(el.textContent || '', { filename: label }); } catch (e) { errors.push(`${label}: ${(e as Error).message}`); return; }
      run(el, s, label);
    };
    const srcPath = (el: Element) => {
      const u = new URL(el.getAttribute('src') || '', doc.baseURI);   // <base href="/"> on a clean address
      return u.origin === ORIGIN ? u.pathname : null;   // other hosts (Leaflet on cdnjs): not run, `L` is the shim
    };

    // Scripts the page inserts itself: held, run after DOMContentLoaded in the order inserted.
    const dynamic: HTMLScriptElement[] = [];
    const seen = new WeakSet<Node>();
    // (observed from the first node on: rw-header.js inserts auth.js while the body is parsed)
    const mo = new w.MutationObserver((list: MutationRecord[]) => {
      for (const m of list) for (const n of m.addedNodes) {
        if (n.nodeName !== 'SCRIPT' || templateNodes.has(n) || seen.has(n)) continue;
        seen.add(n);
        const el = n as HTMLScriptElement;
        if (isClassic(el) && el.hasAttribute('src')) dynamic.push(el);
      }
    });
    mo.observe(doc, { childList: true, subtree: true });

    // document.write while a script runs: parsed and inserted right after that script; written scripts run next.
    let writes: string[] | null = null;
    doc.write = (...h: string[]) => { if (writes) writes.push(h.join('')); else warnings.push('document.write after load ignored'); };
    doc.writeln = (...h: string[]) => doc.write(h.join('') + '\n');

    const deferred: Element[] = [];
    const execute = (el: HTMLScriptElement) => {
      if (!isClassic(el)) return;
      if (el.hasAttribute('src')) {
        if (el.hasAttribute('defer') || el.hasAttribute('async')) { deferred.push(el); return; }
        const p = srcPath(el);
        if (p) runWritten(el, () => run(el, script(p, o.scripts), p));
      } else runWritten(el, () => runInline(el, `${o.page} inline script`));
    };
    const runWritten = (el: Element, fn: () => void) => {
      const outer = writes;
      writes = [];
      fn();
      const mine = writes;
      writes = outer;
      if (!mine.length) return;
      const tpl = doc.createElement('template');
      tpl.innerHTML = mine.join('');
      let at: Node = el;
      for (const n of [...tpl.content.childNodes]) {
        const c = doc.importNode(n, true);
        seen.add(c);   // run here, in order; not a script the page inserts later
        at.parentNode!.insertBefore(c, at.nextSibling);
        at = c;
        if (c.nodeName === 'SCRIPT') execute(c as HTMLScriptElement);
      }
    };

    // The parser, replayed: each node appended to its parent's copy, each script run when reached.
    const src = new w.DOMParser().parseFromString(source, 'text/html') as Document;
    const html = doc.documentElement;
    for (const a of [...src.documentElement.attributes]) html.setAttribute(a.name, a.value);
    while (html.firstChild) html.removeChild(html.firstChild);
    const replay = (from: Node, to: Node) => {
      for (const n of [...from.childNodes]) {
        const deep = n.nodeName === 'SCRIPT' || n.nodeName === 'TEMPLATE' || n.nodeName === 'STYLE' || n.nodeName === 'NOSCRIPT';
        const c = doc.importNode(n, deep);
        templateNodes.add(c);
        to.appendChild(c);
        if (c.nodeName === 'SCRIPT') execute(c as HTMLScriptElement);
        else if (!deep && n.childNodes.length) replay(n, c);
      }
    };
    for (const part of [...src.documentElement.childNodes]) {
      const c = doc.importNode(part, false);
      html.appendChild(c);
      if (part.nodeName === 'HEAD' || part.nodeName === 'BODY') replay(part, c);
    }

    state = 'interactive';
    for (const el of deferred) { const p = srcPath(el); if (p) run(el as HTMLScriptElement, script(p, o.scripts), p); }
    doc.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));

    const turn = () => new Promise<void>((ok) => setImmediate(ok));
    const pump = async () => {
      await turn();
      for (let el = dynamic.shift(); el; el = dynamic.shift()) {
        const p = srcPath(el);
        if (!p) continue;
        run(el, script(p, o.scripts), p);
        el.dispatchEvent(new w.Event('load'));
        await turn();
      }
    };
    await pump();
    state = 'complete';
    w.dispatchEvent(new w.Event('load'));

    // settle: no fetch in flight and no short timer pending, twice in a row
    let quiet = 0;
    while (quiet < 2) {
      if (performance.now() > deadline) throw new RenderError('timeout', `timeout after ${o.timeoutMs} ms (fetches ${tr.inflight}, timers ${tr.timers})`);
      await pump();
      await new Promise((ok) => setTimeout(ok, tr.timers ? 1 : 0));
      quiet = tr.inflight === 0 && tr.timers === 0 && dynamic.length === 0 ? quiet + 1 : 0;
    }
    mo.disconnect();
    tr.stop();
    if (tr.refused.length) warnings.push(`fetch refused: ${[...new Set(tr.refused)].join(', ')}`);
    return { doc, templateNodes, errors, notFound, close };
  } catch (e) {
    close();
    throw e;
  }
}
