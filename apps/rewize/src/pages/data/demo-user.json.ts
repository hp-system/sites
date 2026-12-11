import type { APIRoute } from 'astro';
import { demoFile } from '../../lib/dataroute';
import { LIVE, COOKIE, meOf } from '../../lib/live';

// Theo's panel pages read their user from data/demo-user.json. Live: the signed-in member's own data in that shape;
// what the CRM does not give a site yet (the member's agent, requests, chat, own listings with stats) stays empty
// (REQ-011 draft §D). Demo: his file.
export const GET: APIRoute = async ({ cookies }) => {
  if (!LIVE) return demoFile('demo-user.json');
  const token = cookies.get(COOKIE)?.value;
  const me = await meOf(token);
  const [first, ...rest] = (me?.name || '').split(/\s+/);
  const today = new Date().toISOString().slice(0, 10);
  const body = {
    today, lastVisit: today,
    user: me ? { first: first || '', vocative: first || '', last: rest.join(' '), since: '', mobile: me.mobile, phone: '', email: me.email } : null,
    agent: { name: 'ReWize', first: 'ReWize', initials: 'RW', role: '' },
    // The member's favourites and searches reach his scripts through localStorage (bridge.js writes rw-favourites.added
    // and rw-searches.added); listing them here too would count each one twice (me.html showed 2 searches for 1).
    favourites: [], searches: [],
    inquiries: [], chat: [], ownerChat: [], properties: [],
  };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } });
};
