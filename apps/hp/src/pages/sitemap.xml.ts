// ═══════════════════════════════════════════════════════════════════════════
// sitemap.xml
//
// Τι κάνει διαφορετικά από το σημερινό (3.827 URL, φτιαγμένο από desktop
// εργαλείο τρίτου — xml-sitemaps.com):
//   · **hreflang alternates σε ΚΑΘΕ url**. Το σημερινό δηλώνει το namespace
//     `xmlns:xhtml` και μετά δεν το χρησιμοποιεί πουθενά — δηλαδή έξι γλώσσες
//     που η Google δεν ξέρει ότι είναι η ίδια σελίδα.
//   · **αληθινό lastmod**. Στο σημερινό είναι όλα ίδια (ή λείπουν), που είναι
//     χειρότερο από το τίποτα: μαθαίνει τον crawler να το αγνοεί.
//   · **χωρίς priority/changefreq**. Η Google τα αγνοεί ρητά από το 2015· στο
//     σημερινό είναι όλα «1.0/daily», δηλαδή μηδέν πληροφορία σε 3.827 μπλοκ.
//   · **παράγεται από τον κώδικα που σερβίρει τις σελίδες** — άρα δεν μπορεί να
//     ξεμείνει πίσω όπως ένα αρχείο που κάποιος ανεβάζει με το χέρι.
//
// 🔴 Ο ΚΑΝΟΝΑΣ: στο `PAGES` μπαίνει σελίδα ΜΟΝΟ όταν σερβίρει 200 σε ΟΛΕΣ τις
//    `PUBLISHED` γλώσσες. Σήμερα υπάρχει μόνο η αρχική — οι εσωτερικοί σύνδεσμοι
//    δίνουν ακόμα 404, και ένα sitemap που δηλώνει 404 είναι ενεργή ζημιά.
//    Επαλήθευση πριν από κάθε προσθήκη: `node scripts/verify-sitemap.mjs`.
//    → B-20: that script never existed; the check is `node scripts/verify-seo.mjs <base> --mode=production`
//      (every <loc> answers 200, canonical = loc, index).
// ═══════════════════════════════════════════════════════════════════════════
import type { APIRoute } from 'astro';
import { isProd } from '../lib/seo';
import { allPages, alternates, loc, type Page } from '../lib/sitemap-pages';

export const prerender = false;

// The page list (PAGES, content, articles, property cards, spec guides) lives in lib/sitemap-pages.ts,
// shared with /llms.txt.

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function urlBlock(page: Page): string {
  const alts = alternates(page);
  // Κάθε γλωσσική εκδοχή είναι δικό της <url> και παραθέτει ΟΛΟΚΛΗΡΟ το σύνολο
  // των εναλλακτικών, τον εαυτό της συμπεριλαμβανομένου — έτσι το απαιτεί το
  // πρότυπο· μισό σύμπλεγμα = απορρίπτεται ολόκληρο.
  const links = alts
    .map((a) => `    <xhtml:link rel="alternate" hreflang="${esc(a.lang)}" href="${esc(loc(a.href))}" />`)
    .join('\n');

  return alts
    .filter((a) => a.lang !== 'x-default') // το x-default είναι δείκτης, όχι σελίδα
    .map(
      (a) => `  <url>
    <loc>${esc(loc(a.href))}</loc>
    <lastmod>${page.lastmod}</lastmod>
${links}
  </url>`,
    )
    .join('\n');
}

export const GET: APIRoute = async ({ request, url }) => {
  // Σε προεπισκόπηση δεν υπάρχει sitemap — όχι κρυμμένο, ανύπαρκτο.
  if (!isProd(request, url)) return new Response(null, { status: 404 });

  const all = await allPages();
  // B3: no property list at all (CRM down since start, no last good copy) — never a 200 with 0 properties,
  // and never cacheable (Cloudflare would keep it); a crawler retries after Retry-After.
  if (!all) {
    return new Response('The sitemap is temporarily unavailable.\n', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '120' },
    });
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${all.pages.map(urlBlock).join('\n')}
</urlset>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      // the last good copy (CRM down) is kept at the edge 5 min only, so the live list returns soon after the CRM
      'Cache-Control': all.live ? 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' : 'public, max-age=0, s-maxage=300',
    },
  });
};
