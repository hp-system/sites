// Where sign-in sends a member back to (`?next=`): a path on our own site, or nothing.
// The old test `/^\/(?!\/)/` let `/\evil.com` through: browsers read `\` as `/`, so `Location: /\evil.com`
// went to evil.com (open redirect). And a Greek or Cyrillic `next` went raw into `Location` → HTTP 500
// (a header is ASCII only). So the value is parsed the way a browser parses it, must stay on the same origin,
// and comes back as the URL's own percent-encoded path + query (no fragment).
// Rejected: a longer regex — it has to guess every way a browser reads a URL; the URL parser is that way.
export function safeNext(next: string | null | undefined, origin: string): string | null {
  if (!next || !next.startsWith('/')) return null;
  try {
    const base = new URL(origin);
    const u = new URL(next, base);
    if (u.origin !== base.origin) return null;
    return u.pathname + u.search;
  } catch {
    return null;
  }
}
