import type { APIRoute } from 'astro';
import { demoFile } from '../../lib/dataroute';
import { LIVE, COOKIE, meOf, crm, itemsOf, type Me } from '../../lib/live';
import { ownProperty } from '../../lib/own-properties';

// Theo's panel pages read their user from data/demo-user.json. Live: the signed-in member's own data in that shape.
// REQ-013 C3–C6 fill the member's agent, chat, requests and owner statistics; while the CRM does not have an endpoint
// yet (404), that part stays empty and Theo's pages leave it out, never invented. Demo: his file.
// «My properties» (CRM GET member/properties: only the member's own, read-only, never cached — George 2026-11-23).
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

export const GET: APIRoute = async ({ cookies }) => {
  if (!LIVE) return demoFile('demo-user.json');
  const token = cookies.get(COOKIE)?.value;
  const me = await meOf(token);
  const today = new Date().toISOString().slice(0, 10);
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
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } });
};
