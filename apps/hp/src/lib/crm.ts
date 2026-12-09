// ───────────────────────────────────────────────────────────────────────────
// The CRM's address, in one place, and the site key on every call to it (sites#490, REQ-008 S1,
// D-20261207-SS-2). When SITE_KEY is set in the server's env, every server-side request whose URL
// starts with the CRM address carries `x-site-key: <SITE_KEY>`; the CRM finds the site and its
// company by that key (REQ-008 C1). Unset: nothing is added (the CRM before C1, local dev, tests).
// Rejected: adding the header in each of the 15 callers — one missed caller would fail only once
// the CRM starts to require the key; here no caller can miss it. The key never reaches a browser:
// this module runs on the server only and the header goes to the CRM, not into a page.
// ───────────────────────────────────────────────────────────────────────────
export const API: string = import.meta.env.EALIDA_API || process.env.EALIDA_API || 'http://localhost:3020/api';
const KEY = process.env.SITE_KEY || (import.meta.env as Record<string, string | undefined>).SITE_KEY || '';

const g = globalThis as typeof globalThis & { __hpSiteKey?: boolean };
if (KEY && !g.__hpSiteKey) {
  g.__hpSiteKey = true;
  const base = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(API)) return base(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('x-site-key', KEY);
    return base(input, { ...init, headers });
  }) as typeof fetch;
}
