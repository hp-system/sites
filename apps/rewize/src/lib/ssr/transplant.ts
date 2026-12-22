// The rendered document → the HTML the server sends (plan readiness-20261218-plan-rewize-ssr §4.3, sites #575).
// What the browser gets must let Theo's scripts run again on top of it exactly as on his bare template:
//   head  his template's head as rendered, plus the head tags his scripts write for search engines (title,
//         description, canonical, hreflang, og:*, twitter:*, JSON-LD); every other added node (styles, the i18n
//         anti-flash style, auth.css/chat.css, provider scripts) is left out, his scripts add them again.
//         The robots tag his rw-seo.js writes is taken out and kept apart: the per-request stitch puts it in on an
//         indexable host, else the stricter guard (theo.ts stitch). A JSON-LD block his scripts added is marked
//         data-rw-ssr, so the bridge can drop it when his script appends the same block again (bridge.js).
//   body  as rendered, minus every direct child that is not his template's (app bar, tabs, toasts, sheets,
//         dialogs created at run time) and every script that is not his template's. The script tags and their
//         order stay exactly his template's (a test checks it).
//   html  attributes as rendered (lang="en" on English pages), plus data-rw-ssr for the bridge.
// The per-request tags of the source (window.RWLive, the bridge) are not part of the result: theo.ts stitch() adds
// them for each request, so a cached render never carries one visitor's state to another.

export interface Transplanted {
  /** the page, without the per-request tags */
  html: string;
  /** the robots tag his scripts wrote (outerHTML), or null */
  robots: string | null;
}

const SEO = [
  'title', 'meta[name="description"]', 'link[rel="canonical"]', 'link[rel="alternate"][hreflang]',
  'meta[property^="og:"]', 'meta[name^="twitter:"]', 'script[type="application/ld+json"]',
].join(',');

const isStitch = (n: Node) => n.nodeName === 'SCRIPT' &&
  ((n as Element).getAttribute('src') === '/_rw/bridge.js' || /^\s*window\.RWLive=/.test(n.textContent || ''));

/** Removes `n` and the whitespace text right before it (the line it stood on). */
function drop(n: Node) {
  const p = n.previousSibling;
  if (p && p.nodeType === 3 && !/\S/.test(p.textContent || '')) p.parentNode!.removeChild(p);
  n.parentNode?.removeChild(n);
}

export function transplant(template: string, doc: Document, templateNodes: WeakSet<Node>): Transplanted {
  const head = doc.head, body = doc.body;
  let robots: string | null = null;
  const added: Element[] = [];
  for (const n of [...head.childNodes]) {
    if (isStitch(n)) { drop(n); continue; }
    if (n.nodeType !== 1) { if (!templateNodes.has(n)) drop(n); continue; }
    const el = n as Element;
    if (el.matches('meta[name="robots"]')) { robots = el.outerHTML; drop(el); continue; }
    if (templateNodes.has(el)) continue;
    if (el.matches(SEO)) { if (el.matches('script[type="application/ld+json"]')) el.setAttribute('data-rw-ssr', ''); added.push(el); }
    drop(el);
  }
  // The added head tags go before his first script, right after <meta charset>: when rw-seo.js runs again in the
  // browser, the parser has already read them, so it updates them instead of adding a second copy.
  const charset = head.querySelector(':scope > meta[charset]');
  let at: Node | null = charset ? charset.nextSibling : head.firstChild;
  for (const el of added) {
    head.insertBefore(doc.createTextNode('\n  '), at);
    head.insertBefore(el, at);
  }
  for (const n of [...body.childNodes]) if (!templateNodes.has(n)) drop(n);
  doc.documentElement.setAttribute('data-rw-ssr', '');   // tells the bridge this page came from the server
  return { html: serialize(template, doc), robots };
}

/** The document as HTML, with the template's own doctype line. */
export function serialize(template: string, doc: Document): string {
  const lead = template.slice(0, Math.max(0, template.search(/<html[\s>]/i)));
  return (lead || '<!DOCTYPE html>\n') + doc.documentElement.outerHTML + '\n';
}

/** The executable script tags of an HTML text in order (src, or `inline` for inline code): the unit test's check. */
export function scriptOrder(html: string): string[] {
  return [...html.matchAll(/<script\b([^>]*)>/gi)]
    .map((m) => m[1])
    .filter((a) => !/type\s*=\s*["']?application\/ld\+json/i.test(a))
    .map((a) => /src\s*=\s*["']([^"']+)["']/i.exec(a)?.[1] ?? 'inline');
}
