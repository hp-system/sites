// The CRM's address and the site key on every call to it: the same code as apps/hp/src/lib/crm.ts (sites#490).
// SITE_KEY comes from /opt/rewize-site/site.env (mode 600); the CRM finds the ReWize site and company by it. The key
// never reaches a browser: this module runs on the server only. Without SITE_KEY the CRM treats a call as HP
// (SITE_KEY_REQUIRED=false), so live mode refuses to start without it (live.ts).
export const API: string = process.env.EALIDA_API || 'http://localhost:3020/api';
export const SITE_KEY = process.env.SITE_KEY || '';

const g = globalThis as typeof globalThis & { __rwSiteKey?: boolean };
if (SITE_KEY && !g.__rwSiteKey) {
  g.__rwSiteKey = true;
  const base = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(API)) return base(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('x-site-key', SITE_KEY);
    return base(input, { ...init, headers });
  }) as typeof fetch;
}
