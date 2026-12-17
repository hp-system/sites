// The cache headers of every HTML page (moved here from layouts/Base.astro, sites #539).
// Astro sets response headers only at the page level: since Astro 6/7 a header set inside a component (the
// layout) is too late, because the response has already started streaming (docs: on-demand rendering →
// «Features that modify the Response headers are only available at the page level»). In Astro 5 Base.astro's
// headers happened to arrive in time. So each page (index.astro, [...path].astro) calls this in its frontmatter.
import type { AstroCookies } from 'astro';

export function setPageCacheHeaders(headers: Headers, cookies: AstroCookies): void {
  // Ανώνυμος επισκέπτης → η σελίδα αποθηκεύεται στο edge. Μέλος → ποτέ.
  // ΑΥΤΟ μόνο του ξεκλειδώνει το caching: σήμερα μπαίνει session cookie σε ΚΑΘΕ
  // ανώνυμο αίτημα και γι' αυτό τίποτα δεν αποθηκεύεται πουθενά.
  const isMember = !!cookies.get('member_token')?.value;
  headers.set('Cache-Control', isMember ? 'private, no-store' : 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
  // #18: list pages differ by the visitor's country (energy-certificate rule for Greece). Cloudflare
  // ignores Vary for HTML (traps T-K07), so before any HTML edge-cache rule the cache key must add
  // the country, or GR must bypass — see ssot traps T-K20.
  headers.set('Vary', 'Cookie, Accept-Encoding, CF-IPCountry');
}
