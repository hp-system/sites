// ═══════════════════════════════════════════════════════════════════════════
// «ΤΟ ΔΟΚΙΜΑΣΤΙΚΟ ΔΕΝ ΠΡΕΠΕΙ ΝΑ ΦΑΙΝΕΤΑΙ ΣΤΗ GOOGLE» — εντολή George 7/8/2026.
//
// 🔴 ΓΙΑΤΙ ΤΟ `Disallow: /` ΔΕΝ ΑΡΚΟΥΣΕ — ΚΑΙ ΜΑΛΙΣΤΑ ΑΚΥΡΩΝΕ ΤΟ `noindex`.
//
// Στο `hp.rewize.app` το robots.txt έλεγε «μην μπεις» ΚΑΙ η σελίδα είχε
// `<meta name="robots" content="noindex">`. Ακούγεται διπλή προστασία· είναι το
// αντίθετο: αν η μηχανή **δεν επιτρέπεται να μπει**, δεν διαβάζει ποτέ το `noindex`.
// Και τότε, αν κάποιος τρίτος βάλει σύνδεσμο — και ο σύνδεσμος έχει σταλεί σε κόσμο —
// η διεύθυνση μπορεί να καταχωρηθεί **σκέτη, χωρίς περιεχόμενο**.
//
// Δεν είναι θεωρία: το `rewize.app`, που είναι πίσω από Cloudflare Access και δεν δίνει
// ούτε μία λέξη περιεχομένου, **εμφανίζεται ήδη ως διεύθυνση** σε αναζήτηση.
//
// ⇒ Η σωστή σειρά είναι η αντίστροφη απ' ό,τι φαίνεται:
//      ΑΦΗΣΕ τη να μπει  →  ΠΕΣ ΤΗΣ ΡΗΤΑ «μη με δείξεις»
//
// ── ΓΙΑΤΙ ΚΕΦΑΛΙΔΑ ΚΑΙ ΟΧΙ ΜΟΝΟ META ─────────────────────────────────────────
// Το `<meta>` υπάρχει μόνο μέσα σε HTML. Η κεφαλίδα ισχύει για **κάθε** απάντηση:
// JSON, εικόνες, sitemap, ό,τι σερβίρεται. Και τη διαβάζουν και όσοι σαρωτές αγνοούν
// το robots.txt — που είναι οι περισσότεροι από αυτούς που μας ενοχλούν.
//
// ⚠️ ΙΣΧΥΕΙ ΜΟΝΟ ΕΚΤΟΣ ΠΑΡΑΓΩΓΗΣ. Η ίδια κεφαλίδα στο halkidikiproperties.com θα
// **έσβηνε το site από τη Google** — γι' αυτό κρέμεται από το ίδιο `isProd()` που
// ορίζει και το robots.txt: μία πηγή αλήθειας για το «πού είμαστε».
// ═══════════════════════════════════════════════════════════════════════════
import type { MiddlewareHandler } from 'astro';
import { isProd } from './lib/seo';
import { originHeader } from './lib/origin';
import { redirectFor } from './lib/redirects';
import { skeletonOn, findByPath } from './lib/skeleton';
import { brand } from './brand/index';
import { splitHeadingColons } from './lib/heading-colon';

const GONE_LINK = brand.name.replace(/[<&"]/g, '');

// ── Same-origin check for form posts (B-24) ──────────────────────────────────
// Astro's built-in check is switched off in astro.config.mjs (it compared against
// `https://localhost` behind the tunnel). Same rule, right reference: a non-GET request with a
// form-like body (or no content-type) must carry an Origin equal to the site's public origin
// (PUBLIC_ORIGIN, else the forwarded host), to the request URL's own origin, or to the Host the
// browser addressed (a victim's browser always sends the target's Host, so this cannot admit a
// foreign Origin; it keeps local dev on 127.0.0.1:4331 working). JSON requests are left to the
// browser's CORS preflight, exactly as Astro did.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];

function crossSiteForm(request: Request, url: URL): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const type = request.headers.get('content-type');
  const formLike = type === null || FORM_TYPES.some((t) => type.toLowerCase().includes(t));
  if (!formLike) return false;
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  const allowed = new Set([url.origin, originHeader(request, url).origin, host && `${url.protocol}//${host}`].filter(Boolean));
  return !origin || !allowed.has(origin);
}

// ── Security headers, set by the site itself (readiness audit B8, sites#582) ─────────────────────────────
// Problem: until now they came from the rewize.app Cloudflare zone, so the halkidikiproperties.com zone would have
// sent none. Solution: every response that passes the middleware carries them, whatever the zone does.
//   · HSTS one year with includeSubDomains, no preload: the old site already sends includeSubDomains (6 months),
//     so browsers expect HTTPS on every subdomain anyway; preload is a one-way list, a decision for later.
//   · frame-ancestors 'self' (+ X-Frame-Options for old browsers): only our own pages frame us (the sign-in popup).
//     A page that sets its own CSP (viewing order, e-indication: frame-ancestors 'none') keeps it.
//   · Permissions-Policy: the powerful features the site never uses are off for it and for every frame.
// Rejected: a script-src CSP — GTM and Consent Mode load scripts from several hosts and inline; a wrong list
// silently breaks analytics and consent. Static files (/_astro/*, /public) are served by the node adapter
// before the middleware and get these from the zone if at all; the HTML documents are what browsers act on.
const SECURITY_HEADERS: [string, string][] = [
  ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), midi=(), serial=(), hid=(), bluetooth=(), display-capture=()'],
  ['X-Frame-Options', 'SAMEORIGIN'],
];

function secured(res: Response): Response {
  let h = res.headers;
  try { h.set('X-Content-Type-Options', 'nosniff'); }
  catch { res = new Response(res.body, { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) }); h = res.headers; }
  for (const [k, v] of SECURITY_HEADERS) if (!h.has(k)) h.set(k, v);
  const csp = h.get('Content-Security-Policy');
  if (!csp) h.set('Content-Security-Policy', "frame-ancestors 'self'");
  return res;
}

export const onRequest: MiddlewareHandler = async (ctx, next) => secured(await handle(ctx, next));

async function handle(ctx: Parameters<MiddlewareHandler>[0], next: Parameters<MiddlewareHandler>[1]): Promise<Response> {
  if (crossSiteForm(ctx.request, ctx.url)) {
    return new Response(`Cross-site ${ctx.request.method} form submissions are forbidden`, { status: 403 });
  }
  // Local skeleton (#157): with SKELETON=1 outside production, a registry URL shows its wireframe.
  if (skeletonOn() && !isProd(ctx.request, ctx.url) && (ctx.request.method === 'GET' || ctx.request.method === 'HEAD')
    && !ctx.url.pathname.startsWith('/skeleton') && findByPath(ctx.url.pathname)) {
    return ctx.rewrite('/skeleton' + (ctx.url.pathname === '/' ? '/~' : ctx.url.pathname)); // «/~» = the root page
  }
  // Old site URLs → their new page (#56). Only GET/HEAD; the target is encoded once here
  // (raw Greek letters in a Location header give HTTP 500, see [...path].astro).
  if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') {
    const r = redirectFor(ctx.url.pathname);
    if (r?.status === 410) {
      // Gone for good (D7: files, the broken row, /currency/*). A plain page: no layout, nothing to index.
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>410 Gone</title><p>This page has been removed. <a href="/en">${GONE_LINK}</a></p>`,
        { status: 410, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if (r) {
      const [path, hash] = r.to.split('#');
      const loc = encodeURI(path) + ctx.url.search + (hash ? `#${encodeURIComponent(hash)}` : '');
      return new Response(null, { status: r.status, headers: { location: loc, 'cache-control': r.status === 301 ? 'public, max-age=3600' : 'no-store' } });
    }
  }
  // One URL per page (D-20261221-SS-1 §5.3): a trailing slash 301s to the form without it.
  if ((ctx.request.method === 'GET' || ctx.request.method === 'HEAD') && ctx.url.pathname.length > 1 && ctx.url.pathname.endsWith('/')) {
    const to = ctx.url.pathname.replace(/\/+$/, '') || '/';
    return new Response(null, { status: 301, headers: { location: to + ctx.url.search, 'cache-control': 'public, max-age=3600' } });
  }
  let res = await next();
  // A URL typed with Latin capitals (/EN/properties) that answers 404 301s to its lower-case form. Only Latin letters
  // change: Cyrillic and Greek slugs keep their case (bg «Имоти» is a real slug), so a 404 makes at most one extra hop.
  if (res.status === 404 && (ctx.request.method === 'GET' || ctx.request.method === 'HEAD')) {
    // The path as the URL keeps it (already percent-encoded, ASCII): only letters outside a %XX escape change, and nothing
    // is encoded again — decodeURI + encodeURI turned `/x%3F` into `/x%253f` (an escape that decodeURI keeps, encoded twice).
    const raw = ctx.url.pathname;
    const low = raw.replace(/%[0-9A-Fa-f]{2}|[A-Z]/g, (m) => (m.length === 3 ? m : m.toLowerCase()));
    if (low !== raw) return new Response(null, { status: 301, headers: { location: low + ctx.url.search, 'cache-control': 'public, max-age=3600' } });
  }
  // Headings show no colon: the part after it starts a new line, the colon stays for search engines (lib/heading-colon.ts).
  if (ctx.request.method === 'GET' && res.status === 200 && (res.headers.get('content-type') ?? '').startsWith('text/html')) {
    const html = await res.text();
    res = new Response(splitHeadingColons(html), { status: res.status, statusText: res.statusText, headers: res.headers });
  }
  // The login page opens inside our own sign-in popup (q05); no other site may frame it (clickjacking).
  if (/(^|\/)login\/?$/.test(ctx.url.pathname)) res.headers.set('Content-Security-Policy', "frame-ancestors 'self'");
  if (!isProd(ctx.request, ctx.url)) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  }
  return res;
}
