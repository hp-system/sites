// Live mode: Theo's pages talk to the CRM through our server (plan stage 3, D-20261211-SS-2).
// On only with RW_LIVE=1 AND a SITE_KEY: without the key the CRM would treat ReWize's calls as HP's (REQ-010 S3).
// Off: his demo (rw-data.js) answers everything, as in his repo.
//
// The member's ticket is an HttpOnly cookie that only this server reads; the browser keeps what Theo's scripts keep
// (rw-session, rw-favourites, rw-searches), written by the bridge from what this server inlines in the page.
import { API, SITE_KEY } from './crm';
import { forwardIp } from './clientip';

export const LIVE = process.env.RW_LIVE === '1' && !!SITE_KEY;
if (process.env.RW_LIVE === '1' && !SITE_KEY) console.error('[rewize-site] RW_LIVE=1 without SITE_KEY: live mode stays off (the CRM would answer as HP)');

export const COOKIE = 'rw_member';
// Google / Apple sign-in (REQ-013 C9): the public client ids of the sites' own apps; no id → the buttons answer «not available».
// In every page's RWLive (the page route), and in the guest's RWLive of a server render (lib/ssr/ssr.ts pre-warm).
export const PROVIDERS = {
  google: (process.env.RW_GOOGLE_CLIENT_ID || '').trim() || undefined,
  apple: (process.env.RW_APPLE_CLIENT_ID || '').trim() || undefined,
};
export const MAX_AGE = 60 * 60 * 24 * 30;   // the CRM ticket's own life

export type CrmAnswer = { status: number; body: any };

/** One CRM call. `status` 0 = the CRM could not be reached. */
export async function crm(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, opts: {
  token?: string; body?: unknown; request?: Request; ip?: string; origin?: string; timeout?: number;
} = {}): Promise<CrmAnswer> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.token) headers['x-member-token'] = opts.token;
  if (opts.origin) headers.origin = opts.origin;
  if (opts.request) Object.assign(headers, forwardIp(opts.request, opts.ip));
  try {
    const r = await fetch(`${API}/site/${path}`, {
      method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(opts.timeout ?? 12_000),
    });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  } catch {
    return { status: 0, body: {} };
  }
}

/** The origin the CRM's sign-up gate checks (signup_open_origins of the ReWize row). Never a made-up one:
 *  no PUBLIC_ORIGIN → no header → the CRM treats sign-up as closed (HP's rule, apps/hp/src/lib/origin.ts). */
export const ORIGIN = (process.env.PUBLIC_ORIGIN || '').trim().replace(/\/$/, '');

export interface Me {
  name: string; email: string; mobile: string; favorites: string[]; level: string;
  /** REQ-013 C3: the member's own agent (name, first, initials, role, photo, office_phone), or null until the CRM sends it */
  agent: Record<string, unknown> | null;
  /** REQ-013 C7: the profile the CRM keeps (first, last, contactBy, hours, address, vat, birth, notify…); {} until then */
  profile: Record<string, unknown>;
  since: string;
}
const cache = new Map<string, { at: number; me: Me | null }>();

/** Who holds this ticket (GET member/me), 30 s in memory like HP. 401/403 = signed out; CRM down = last answer. */
export async function meOf(token: string | undefined, fresh = false): Promise<Me | null> {
  if (!token) return null;
  const hit = cache.get(token);
  if (!fresh && hit && Date.now() - hit.at < 30_000) return hit.me;
  const r = await crm('GET', 'member/me', { token, timeout: 5_000 });
  if (r.status === 401 || r.status === 403) { cache.set(token, { at: Date.now(), me: null }); return null; }
  if (r.status !== 200) return hit?.me ?? null;
  const b = r.body || {};
  const me: Me = {
    name: String(b.name ?? ''), email: String(b.email ?? ''), mobile: String(b.phone ?? ''),
    favorites: Array.isArray(b.favorites) ? b.favorites.map(String) : [], level: String(b.level ?? 'member'),
    agent: b.agent && typeof b.agent === 'object' ? b.agent : null,
    profile: b.profile && typeof b.profile === 'object' ? b.profile : {},
    since: String(b.createdAt ?? b.since ?? '').slice(0, 10),
  };
  cache.set(token, { at: Date.now(), me });
  if (cache.size > 500) { const k = cache.keys().next().value; if (k !== undefined) cache.delete(k); }
  return me;
}
export const forget = (token?: string) => { if (token) cache.delete(token); };

/** Theo's session object (rw-data.js header): { name, email, mobile, fresh }. */
export const sessionOf = (me: Me, fresh = false) => ({ name: me.name, email: me.email, mobile: me.mobile, fresh });

/** The member's saved searches as Theo keeps them (rw-searches.added). CRM Search: { id, q, label, createdAt }. */
export async function searchesOf(token: string) {
  const r = await crm('GET', 'member/searches', { token, timeout: 5_000 });
  const items = Array.isArray(r.body?.items) ? r.body.items : Array.isArray(r.body) ? r.body : [];
  return items.map((s: any) => ({
    key: String(s.id), name: String(s.label ?? ''), query: String(s.q ?? ''),
    created: String(s.createdAt ?? '').slice(0, 10), freq: 'daily',
  }));
}

/** A CRM endpoint this CRM does not have yet (REQ-013 not released): the caller keeps today's behaviour. */
export const missing = (r: { status: number }) => r.status === 404 || r.status === 405 || r.status === 501;

/** A list endpoint of the member (GET member/messages, member/requests, member/alerts): the items, or null if missing. */
export async function itemsOf(token: string, path: string): Promise<any[] | null> {
  const r = await crm('GET', path, { token, timeout: 5_000 });
  if (r.status !== 200) return null;
  return Array.isArray(r.body?.items) ? r.body.items : Array.isArray(r.body) ? r.body : null;
}
