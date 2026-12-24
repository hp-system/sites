// visible-text.mjs — what a visitor sees on one page, read in a real Chromium (local Chrome/Edge through playwright-core).
// The SSR oracle (sites #571, plan readiness-20261218-plan-rewize-ssr §5 phase 1): the baseline is today's client render,
// and phase 2 compares the server render against it. Everything that could change between two runs is pinned here,
// never in theo/: the clock, Math.random, the catalogue snapshot date, and the network (no request leaves the machine
// except Leaflet from cdnjs, which is fetched once per run and served from memory).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import pw from 'playwright-core';

/** Phone and desktop, as the plan asks. The phone is a touch device, as in Theo's audit tool. */
export const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
};
/** The fixed clock: every page sees this instant (Date, timers keep running). Its day replaces the catalogue snapshot. */
export const FIXED_TIME = '2026-12-01T10:00:00+02:00';
export const SETTLE_MS = 500;

/** CHROME_PATH, else a local Chrome or Edge from the usual install paths; null → Playwright's own Chromium (CI). */
export function findBrowser() {
  const e = process.env;
  if (e.CHROME_PATH && existsSync(e.CHROME_PATH)) return e.CHROME_PATH;
  const c = [
    e.ProgramFiles && join(e.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
    e['ProgramFiles(x86)'] && join(e['ProgramFiles(x86)'], 'Google/Chrome/Application/chrome.exe'),
    e.LOCALAPPDATA && join(e.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    e['ProgramFiles(x86)'] && join(e['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
    e.ProgramFiles && join(e.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  return c.find((p) => existsSync(p)) || null;
}

export async function launch() {
  const exe = findBrowser();
  return pw.chromium.launch(exe ? { executablePath: exe } : {});
}

// 1×1 transparent PNG: external images answer with it, so `onerror` handlers (article.js, property.js) never fire
// and the img list stays the same whatever the network does.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const CDN = new Set(['cdnjs.cloudflare.com']);
const HELD = new Set(['/auth.js']);  // scripts inserted at run time, held until DOMContentLoaded (see below)
const cdnCache = new Map();  // url → { status, headers, body }: one fetch per run

// Deterministic Math.random (mulberry32, fixed seed), installed before any page script.
const SEED_RANDOM = () => {
  let a = 0x2f6b1c3d;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Layout shifts (CLS, as Theo's audit tool measures it: shifts without recent input), from the first paint on.
const WATCH_CLS = () => {
  window.__rwCls = 0;
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__rwCls += e.value; })
      .observe({ type: 'layout-shift', buffered: true });
  } catch { /* not supported */ }
};

// Runs in the page: the facts the oracle compares.
//   textStatic: the text without what only a browser can draw: the direct children of <body> that are not in the
//   page's HTML as served (app bar, tabs, toasts, sheets: created at run time) and the inside of Leaflet maps. This is
//   what a server render can hold (scripts/test-ssr.mjs T-SSR-1 compares the no-JS server render with it). The HTML
//   is read from the address the page was opened at (`asked`): Theo's RWRoute.setParams rewrites the address bar
//   (blog.js drops ?lang=en), and that other address can answer differently (a 404 with RW_SSR=1, sites #640).
const COLLECT = async (asked) => {
  const norm = (s) => String(s ?? '').normalize('NFC');
  const clean = (t) => norm(t).split('\n')
    .map((l) => l.replace(/[\s ​]+/g, ' ').trim()).filter(Boolean).join('\n');
  const text = clean(document.body?.innerText);
  let textStatic = null;
  try {
    const served = new DOMParser().parseFromString(await (await fetch(asked || location.href, { credentials: 'same-origin' })).text(), 'text/html');
    const want = [...served.body.children].map((c) => ({ tag: c.tagName, id: c.id, cls: c.classList[0] || '' }));
    const hide = [];
    let j = 0;
    for (const c of [...document.body.children]) {
      const k = want.findIndex((w, i) => i >= j && w.tag === c.tagName && w.id === c.id && (!w.cls || c.classList.contains(w.cls)));
      if (k < 0) hide.push(c); else j = k + 1;
    }
    hide.push(...document.querySelectorAll('.leaflet-container > *'));
    const was = hide.map((el) => el.style.getPropertyValue('display'));
    hide.forEach((el) => el.style.setProperty('display', 'none', 'important'));
    textStatic = clean(document.body.innerText);
    hide.forEach((el, i) => (was[i] ? el.style.setProperty('display', was[i]) : el.style.removeProperty('display')));
  } catch { /* stays null */ }
  const all = (s) => [...document.querySelectorAll(s)];
  const attr = (s, a) => document.querySelector(s)?.getAttribute(a) ?? null;
  const metas = (sel, key) => {
    const o = {};
    for (const m of all(sel)) { const k = m.getAttribute(key); (o[k] ??= []).push(norm(m.getAttribute('content'))); }
    return o;
  };
  const sortDeep = (v) => (Array.isArray(v) ? v.map(sortDeep) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v);
  const ld = all('script[type="application/ld+json"]').map((s) => {
    try { return sortDeep(JSON.parse(s.textContent)); } catch { return { PARSE_ERROR: norm(s.textContent).slice(0, 200) }; }
  }).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0));
  const hreflang = {};
  for (const l of all('link[rel="alternate"][hreflang]')) (hreflang[l.getAttribute('hreflang')] ??= []).push(l.getAttribute('href'));
  return {
    text,
    textStatic,
    head: {
      lang: document.documentElement.getAttribute('lang'),
      title: norm(document.title),
      description: all('meta[name="description"]').map((m) => norm(m.getAttribute('content'))),
      robots: all('meta[name="robots"]').map((m) => norm(m.getAttribute('content'))),
      canonical: all('link[rel="canonical"]').map((l) => l.getAttribute('href')),
      hreflang,
      og: metas('meta[property^="og:"]', 'property'),
      twitter: metas('meta[name^="twitter:"]', 'name'),
      jsonld: ld,
    },
    links: all('a[href]').map((a) => a.getAttribute('href')),
    images: all('img').map((i) => [i.getAttribute('src'), i.getAttribute('alt')]),
    cls: typeof window.__rwCls === 'number' ? Math.round(window.__rwCls * 10000) / 10000 : null,
  };
};

/**
 * Open `base + path` in a fresh context (no storage carried between pages) and return the visible facts.
 * opts: viewport ('phone' | 'desktop'), headers (e.g. { 'cf-ipcountry': 'GR' }), timeoutMs,
 * js: false → JavaScript off (the server render as a crawler without scripts reads it, scripts/test-ssr.mjs T-SSR-1).
 */
export async function visibleText(browser, base, path, { viewport = 'desktop', headers = {}, timeoutMs = 30000, js = true } = {}) {
  const origin = new URL(base).origin;
  const ctx = await browser.newContext({
    ...VIEWPORTS[viewport], deviceScaleFactor: 1, locale: 'el-GR', timezoneId: 'Europe/Athens',
    extraHTTPHeaders: headers, serviceWorkers: 'block', javaScriptEnabled: js,
  });
  const errors = [];
  const strip = (s) => String(s).split(origin).join('').slice(0, 300);
  try {
    await ctx.clock.setFixedTime(new Date(FIXED_TIME));
    await ctx.addInitScript(SEED_RANDOM);
    await ctx.addInitScript(WATCH_CLS);
    const day = FIXED_TIME.slice(0, 10);
    let domReady;
    const dcl = new Promise((r) => { domReady = r; });
    // route.fetch through the local server can meet a reset socket under load (seen on Windows with 12 workers):
    // retried, and a request that still fails is aborted and reported as `harness:` (the page is then run again).
    const fetchRetry = async (route, o) => {
      for (let i = 0; ; i++) {
        try { return await route.fetch(o); } catch (e) { if (i >= 2) throw e; await new Promise((ok) => setTimeout(ok, 200 * (i + 1))); }
      }
    };
    await ctx.route((u) => u.origin !== origin || HELD.has(u.pathname) || u.pathname === '/data/listings.json', async (route) => {
      try { await handle(route); } catch (e) {
        errors.push('harness: ' + strip(String(e.message).split('\n')[0]) + ' ' + strip(route.request().url()));
        await route.abort('failed').catch(() => {});
      }
    });
    const handle = async (route) => {
      const req = route.request();
      const u = new URL(req.url());
      if (HELD.has(u.pathname)) {
        // A race in Theo's pages: rw-header.js inserts auth.js, which renames the header's «Σύνδεση» link to
        // login.html, but only if i18n.js (at DOMContentLoaded) has not yet translated that text on an English page.
        // The oracle holds auth.js until DOMContentLoaded, so the order is always: translate, then auth.js.
        const r = await fetchRetry(route);
        await Promise.race([dcl, new Promise((ok) => setTimeout(ok, 10000))]);
        return route.fulfill({ response: r });
      }
      if (u.origin === origin) {
        // The server stamps the catalogue with today's date (catalog.ts `snapshot`); pin it to the fixed clock's day.
        const r = await fetchRetry(route, { headers: { ...req.headers(), ...headers } });
        const body = await r.json();
        if (body && typeof body === 'object' && 'snapshot' in body) body.snapshot = day;
        return route.fulfill({ response: r, json: body });
      }
      if (CDN.has(u.hostname)) {
        let c = cdnCache.get(u.href);
        if (!c) {
          const r = await fetchRetry(route);
          c = { status: r.status(), headers: r.headers(), body: await r.body() };
          if (c.status === 200) cdnCache.set(u.href, c);
        }
        return route.fulfill(c);
      }
      if (req.resourceType() === 'image') return route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL });
      return route.abort('blockedbyclient');
    };
    const page = await ctx.newPage();
    page.once('domcontentloaded', () => domReady());
    page.on('pageerror', (e) => errors.push('pageerror: ' + strip(e.message)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + strip(m.text())); });
    // A request to the local server that fails below HTTP (Windows runs out of sockets under load: ERR_NO_BUFFER_SPACE,
    // ERR_ADDRESS_IN_USE) is the machine's fault, not the page's: reported as `harness:`, so the page is run again.
    page.on('requestfailed', (r) => {
      // net::ERR_ABORTED is the page itself cancelling a request (a new src, a navigation): not a harness failure.
      const why = r.failure()?.errorText || '';
      if (new URL(r.url()).origin === origin && why !== 'net::ERR_ABORTED') errors.push(`harness: ${why} ${strip(r.url())}`);
    });
    let status = null;
    try {
      const r = await page.goto(base + path, { waitUntil: 'networkidle', timeout: timeoutMs });
      status = r?.status() ?? null;
    } catch (e) { errors.push('goto: ' + strip(e.message.split('\n')[0])); }
    await page.waitForTimeout(SETTLE_MS);
    const facts = await page.evaluate(COLLECT, base + path);
    return { status, ...facts, errors };
  } finally {
    await ctx.close();
  }
}
