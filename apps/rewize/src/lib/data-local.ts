// The data routes' answers as functions (plan readiness-20261218-plan-rewize-ssr §3.1, sites #575): the routes under
// src/pages/data/ and the server render's fetch (lib/ssr/shims.ts) both call dataAnswer(), so a page drawn on the
// server reads exactly what the browser would read from the same address.
//   data/listings.json, data/est.json      the visitor's set (country: 'GR' → the Greek set, catalog.ts)
//   data/property/<id>.json                one listing with its similar ones
//   data/demo-user.json                    the member's panel data (live mode, with the member's ticket); the server
//                                          render never passes a ticket, so it gets the guest answer
//   any other data/<file>.json             Theo's file (in the image these are static files; same bytes)
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { docs, listingsJson, propertyJson } from './catalog';
import type { CrmDoc } from './crm-listing';
import { LIVE, meOf, crm, itemsOf, type Me } from './live';
import { ownProperty } from './own-properties';

const THEO = resolve(process.env.THEO_DIR || 'theo');

export interface DataCtx {
  /** cf-ipcountry, upper case, or null */
  country: string | null;
  /** the member's ticket (data/demo-user.json in live mode only); the server render never has one */
  token?: string;
  /** the clock for the catalogue's `snapshot` day; default: now */
  now?: Date;
}
export interface DataAnswer { status: number; body: string | Uint8Array; headers?: Record<string, string> }

const JSON_TYPE = 'application/json; charset=utf-8';
const notFound = (): DataAnswer => ({ status: 404, body: 'Not found' });
const crmJson = (body: string): DataAnswer => ({ status: 200, body, headers: { 'content-type': JSON_TYPE, 'cache-control': 'public, max-age=0, s-maxage=60' } });

/** The answer as the routes send it (headers exactly as before the refactor). */
export function toResponse(a: DataAnswer): Response {
  return a.headers ? new Response(a.body as BodyInit, { status: a.status, headers: a.headers }) : new Response(a.body as BodyInit, { status: a.status });
}

/** Theo's own data file (data/<rel>), or 404. */
export async function demoData(rel: string): Promise<DataAnswer> {
  if (!/^[a-z0-9/_-]+\.json$/i.test(rel) || rel.includes('..')) return notFound();
  try { return { status: 200, body: await readFile(join(THEO, 'data', rel)), headers: { 'content-type': JSON_TYPE, 'cache-control': 'no-cache' } }; }
  catch { return notFound(); }
}

// listings.json and est.json are the same conversion of the whole set: made once per set and day, for both routes and
// the server render (the set is replaced, never changed in place, when the public DB changes: catalog.ts load()).
const memo = new WeakMap<CrmDoc[], { day: string; listings: string; est: string }>();
function listingBodies(ds: CrmDoc[], now: Date) {
  const day = now.toISOString().slice(0, 10);
  let m = memo.get(ds);
  if (!m || m.day !== day) {
    const { listings, est } = listingsJson(ds, now);
    m = { day, listings: JSON.stringify(listings), est: JSON.stringify(est) };
    memo.set(ds, m);
  }
  return m;
}

export async function dataAnswer(rel: string, ctx: DataCtx): Promise<DataAnswer> {
  const now = ctx.now ?? new Date();
  if (rel === 'listings.json' || rel === 'est.json') {
    const ds = await docs(ctx.country);
    if (!ds) return demoData(rel);
    const b = listingBodies(ds, now);
    return crmJson(rel === 'est.json' ? b.est : b.listings);
  }
  const pm = /^property\/([^/]*)\.json$/.exec(rel);
  if (pm) {
    const id = Number(pm[1]);
    if (!Number.isInteger(id) || id <= 0) return notFound();
    const ds = await docs(ctx.country);
    if (!ds) return demoData(`property/${id}.json`);
    const page = propertyJson(ds, id);
    return page ? crmJson(JSON.stringify(page)) : notFound();
  }
  if (rel === 'demo-user.json') return LIVE ? memberPanel(ctx.token, now) : demoData('demo-user.json');
  return demoData(rel);
}

// ── data/demo-user.json in live mode: the signed-in member's own data in Theo's shape ──
// Theo's panel pages read their user from data/demo-user.json. REQ-013 C3–C6 fill the member's agent, chat, requests and
// owner statistics; while the CRM does not have an endpoint yet (404), that part stays empty and Theo's pages leave it
// out, never invented. «My properties» (CRM GET member/properties: only the member's own, read-only, never cached —
// George 2026-11-23).
async function ownProperties(token: string, today: string) {
  const r = await crm('GET', 'member/properties', { token, timeout: 8_000 });
  const items = Array.isArray(r.body?.items) ? r.body.items : [];
  let drafts = 0;   // Theo's drafts are draft-1, draft-2… in the order shown
  return items.map((x: any) => ownProperty(x, x?.published === true ? 0 : drafts++, today));
}

const str = (v: unknown) => (v == null ? '' : String(v));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** The member's agent (C3) in Theo's shape; the company until the CRM names one. */
function agentOf(me: Me | null) {
  const a = me?.agent;
  if (!a || !str(a.name)) return { name: 'ReWize', first: 'ReWize', initials: 'RW', role: '' };
  const name = str(a.name);
  return { name, first: str(a.first) || name.split(/\s+/)[0], initials: str(a.initials) || initials(name), role: str(a.role), photo_url: str(a.photo), phone: str(a.office_phone) };
}

/** Theo's `user` (profile.js, me.js): the CRM's profile (C7) when it sends one, else what member/me has. */
function userOf(me: Me) {
  const p = me.profile;
  const [first, ...rest] = (me.name || '').split(/\s+/);
  const f = str(p.first) || first || '';
  const n = p.notify && typeof p.notify === 'object' ? p.notify as Record<string, unknown> : null;
  return {
    first: f, vocative: str(p.vocative) || f, last: str(p.last) || rest.join(' '), since: me.since,
    mobile: me.mobile, phone: str(p.phone), email: me.email, contactBy: str(p.contactBy),
    hours: Array.isArray(p.hours) ? p.hours.map(String) : [], address: str(p.address), vat: str(p.vat), birth: str(p.birth),
    passwordChanged: str(p.passwordChanged),
    ...(n ? { notify: { channels: Array.isArray(n.channels) ? n.channels.map(String) : [], newSearches: str(n.newSearches) || 'off', favourites: !!n.favourites, ownerReport: !!n.ownerReport, news: !!n.news } } : {}),
  };
}

const chatOf = (items: any[] | null) => (items || []).map((m) => ({ from: m?.from === 'agent' ? 'agent' : 'me', at: str(m?.at), text: str(m?.text) })).filter((m) => m.text);
const requestsOf = (items: any[] | null) => (items || []).map((q) => ({
  id: Number(q?.id) || str(q?.id), kind: str(q?.kind), step: Math.max(0, Math.min(3, Number(q?.step) || 0)), date: str(q?.date), note: str(q?.note),
}));

async function memberPanel(token: string | undefined, now: Date): Promise<DataAnswer> {
  const me = await meOf(token);
  const today = now.toISOString().slice(0, 10);
  const [chat, requests, properties] = me && token
    ? await Promise.all([itemsOf(token, 'member/messages'), itemsOf(token, 'member/requests'), ownProperties(token, today)])
    : [null, null, []];
  const body = {
    today, lastVisit: today,
    user: me ? userOf(me) : null,
    agent: agentOf(me),
    // The member's favourites and searches reach his scripts through localStorage (bridge.js writes rw-favourites.added
    // and rw-searches.added); listing them here too would count each one twice (me.html showed 2 searches for 1).
    favourites: [], searches: [],
    inquiries: requestsOf(requests), chat: chatOf(chat), ownerChat: [],
    properties,
  };
  return { status: 200, body: JSON.stringify(body), headers: { 'content-type': JSON_TYPE, 'cache-control': 'private, no-store' } };
}
