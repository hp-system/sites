// The live side of Theo's RWData seam (bridge/bridge.js calls these; plan stage 3, D-20261211-SS-2).
// Every call goes to the CRM's /site/* with the ReWize site key (lib/crm.ts); the member's ticket stays in an
// HttpOnly cookie. Answers use Theo's own words (rw-data.js header): { ok, session?, needs?, error? }.
// What the CRM cannot take yet answers { ok: false, error: 'unavailable' }: the page says «not sent», never «sent»
// (D-20261211-SS-1). REQ-013 C3–C10 endpoints are called first; while the CRM answers 404 (not released yet) each one
// keeps today's behaviour (an inquiry for the office, or «unavailable»), so this file can ship before the CRM.

/** A data URL from the browser (`data:image/jpeg;base64,…`) → { type, data } for the CRM, or null. */
function dataUrl(v: unknown, maxBytes: number): { type: string; data: string } | null {
  const m = typeof v === 'string' ? /^data:([a-z0-9.+/-]{3,80});base64,([A-Za-z0-9+/=]+)$/i.exec(v) : null;
  if (!m || m[2].length * 0.75 > maxBytes) return null;
  return { type: m[1].toLowerCase(), data: m[2] };
}
import type { APIRoute } from 'astro';
import { LIVE, COOKIE, MAX_AGE, ORIGIN, crm, meOf, forget, sessionOf, searchesOf, missing, itemsOf, type CrmAnswer } from '../../lib/live';
import { clientIpOf, forwardIp } from '../../lib/clientip';
import { putLead } from '../../lib/lead-inbox';

/** A phone-only lead: the CRM's own «no e-mail» address, as HP sends it (apps/hp/src/lib/callback.ts phoneLeadEmail;
 *  the CRM treats `@lead.local` as no e-mail in its office mail). */
const phoneLeadEmail = (e164: string) => `p${e164.replace(/\D/g, '')}@lead.local`;

export const prerender = false;

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' },
});
const s = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).trim().slice(0, max));

/** E.164 like HP (apps/hp/src/pages/api/auth/request.ts): `00` → `+`, a bare Greek mobile gets +30. */
function e164(raw: string): string {
  const d = raw.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return '+' + d.slice(1).replace(/\D/g, '');
  if (d.startsWith('00')) return '+' + d.slice(2);
  const bare = d.replace(/\D/g, '');
  if (/^0?69\d{8}$/.test(bare)) return '+30' + bare.replace(/^0+/, '');
  return bare ? '+' + bare : '';
}
const ident = (v: unknown) => { const x = s(v, 120); return x.includes('@') ? x.toLowerCase() : e164(x); };

/** A CRM refusal in Theo's words. */
function err(r: CrmAnswer): { ok: false; error: string } {
  if (r.status === 0) return { ok: false, error: 'offline' };
  if (r.status === 429) return { ok: false, error: 'too_many' };
  const m = String(r.body?.message ?? '');
  if (/δεν ισχύει πια|ληγμένος|έληξε/i.test(m)) return { ok: false, error: 'expired' };
  return { ok: false, error: 'wrong_code' };
}

const sameSite = (request: Request) => {
  const o = request.headers.get('origin');
  if (!o) return true;
  try {
    const h = new URL(o).host;
    return h === request.headers.get('host') || h === request.headers.get('x-forwarded-host') || (!!ORIGIN && h === new URL(ORIGIN).host);
  } catch { return false; }
};

export const POST: APIRoute = async ({ params, request, cookies, clientAddress }) => {
  if (!LIVE) return json({ ok: false, error: 'not_live' }, 404);
  if (!sameSite(request)) return json({ ok: false, error: 'origin' }, 403);
  let b: any = {};
  try { b = await request.json(); } catch { /* empty */ }
  const token = cookies.get(COOKIE)?.value;
  const ip = clientIpOf(request, clientAddress);
  const ctx = { request, ip, origin: ORIGIN || undefined };
  const inboxHeaders = () => ({ ...forwardIp(request, ip), ...(ORIGIN ? { origin: ORIGIN } : {}) });
  const https = (ORIGIN || request.headers.get('x-forwarded-proto') || new URL(request.url).protocol).startsWith('https');
  const keep = (t: string) => cookies.set(COOKIE, t, { path: '/', httpOnly: true, sameSite: 'lax', secure: https, maxAge: MAX_AGE });
  const signedIn = async (t: string, fresh: boolean) => {
    const me = await meOf(t, true);
    return me ? json({ ok: true, session: sessionOf(me, fresh), favourites: me.favorites, searches: await searchesOf(t) }) : json({ ok: false, error: 'offline' });
  };

  switch (params.op) {
    // ── sign-in (Theo: auth.requestCode → verifyCode → [completeStart → completeVerify]) ──
    case 'request-code': {
      const identifier = ident(b.identifier);
      if (!identifier) return json({ ok: false, error: 'bad_identifier' });
      const r = await crm('POST', 'member/request-code', { ...ctx, body: { identifier, name: s(b.name, 80) || undefined } });
      if (r.status === 200 && r.body?.ok === false) return json({ ok: false, reason: String(r.body.reason ?? '') });
      if (r.status !== 200 && r.status !== 201) return json(err(r));
      return json({ ok: true, channel: r.body?.channel ?? 'email', hint: r.body?.hint ?? identifier });
    }
    case 'verify-code': {
      const r = await crm('POST', 'member/verify-code', { ...ctx, body: { identifier: ident(b.identifier), code: s(b.code, 6) } });
      if (Array.isArray(r.body?.choose) && r.body.choose.length) return json({ ok: false, error: 'choose_account' });
      if (!r.body?.token) return json(err(r));
      keep(String(r.body.token));
      const needs = (Array.isArray(r.body.needs) ? r.body.needs : []).map((n: string) => (n === 'phone' ? 'mobile' : n));
      if (needs.includes('name') || needs.includes('mobile')) return json({ ok: true, needs });
      return signedIn(String(r.body.token), false);
    }
    case 'complete-start': {
      if (!token) return json({ ok: false, error: 'expired' });
      const [first, ...rest] = s(b.name, 120).split(/\s+/);
      const r = await crm('POST', 'member/complete', { ...ctx, token, body: { name: first, surname: rest.join(' '), phone: e164(s(b.mobile, 40)) } });
      if (r.status !== 200 && r.status !== 201) return json(err(r));
      return json({ ok: true, channel: 'sms', hint: r.body?.hint ?? s(b.mobile, 40) });
    }
    case 'complete-verify': {
      if (!token) return json({ ok: false, error: 'expired' });
      const r = await crm('POST', 'member/complete-verify', { ...ctx, token, body: { code: s(b.code, 6) } });
      if (r.status !== 200 && r.status !== 201) return json(err(r));
      if (r.body?.token) keep(String(r.body.token));
      return signedIn(String(r.body?.token || token), true);
    }
    case 'password': {
      const r = await crm('POST', 'member-login', { ...ctx, body: { email: s(b.email, 200).toLowerCase(), password: typeof b.password === 'string' ? b.password.slice(0, 200) : '' } });
      if (!r.body?.token) return json({ ok: false, error: r.status === 429 ? 'too_many' : 'wrong_password' });
      keep(String(r.body.token));
      return signedIn(String(r.body.token), false);
    }
    case 'sign-out': {
      if (token) { await crm('POST', 'member/logout', { token }); forget(token); }
      cookies.delete(COOKIE, { path: '/' });
      return json({ ok: true });
    }

    // ── the member's lists (Theo: changed('rw-favourites' | 'rw-searches', value)) ──
    case 'favourites': {
      if (!token) return json({ ok: false, error: 'signed_out' }, 401);
      const want = new Set<string>((Array.isArray(b.ids) ? b.ids : []).map((x: unknown) => s(x, 40)).filter(Boolean));
      const me = await meOf(token, true);
      if (!me) return json({ ok: false, error: 'signed_out' }, 401);
      const have = new Set(me.favorites);
      // the CRM toggles one listing per call; ask only for the differences
      for (const id of [...want].filter((x) => !have.has(x)).concat([...have].filter((x) => !want.has(x))).slice(0, 50)) {
        await crm('POST', 'member/favorite', { token, body: { ref: id } });
      }
      forget(token);
      return json({ ok: true, favourites: (await meOf(token, true))?.favorites ?? [] });
    }
    case 'searches': {
      if (!token) return json({ ok: false, error: 'signed_out' }, 401);
      const want: Array<{ name: string; query: string }> = (Array.isArray(b.searches) ? b.searches : []).slice(0, 50)
        .map((x: any) => ({ name: s(x?.name, 120), query: s(x?.query, 1000) })).filter((x: any) => x.query);
      const have = await searchesOf(token);
      for (const h of have) if (!want.some((w) => w.query === h.query)) await crm('DELETE', `member/searches/${encodeURIComponent(h.key)}`, { token });
      for (const w of want) if (!have.some((h) => h.query === w.query)) await crm('POST', 'member/searches', { token, body: { q: w.query, label: w.name } });
      return json({ ok: true, searches: await searchesOf(token) });
    }

    // ── price alerts (Theo: changed('rw-alerts', ids)), REQ-013 C8 ──
    case 'alerts': {
      if (!token) return json({ ok: false, error: 'signed_out' }, 401);
      const want = new Set<string>((Array.isArray(b.ids) ? b.ids : []).map((x: unknown) => s(x, 40)).filter(Boolean));
      const have = await itemsOf(token, 'member/alerts');
      if (have === null) return json({ ok: false, error: 'unavailable' });   // kept in the browser until the CRM has it
      const haveIds = new Set(have.map((x: any) => s(x?.ref ?? x, 40)));
      for (const id of [...want].filter((x) => !haveIds.has(x)).slice(0, 50)) await crm('POST', 'member/alerts', { token, body: { ref: id } });
      for (const id of [...haveIds].filter((x) => !want.has(x)).slice(0, 50)) await crm('DELETE', `member/alerts/${encodeURIComponent(id)}`, { token });
      const now = await itemsOf(token, 'member/alerts');
      return json({ ok: true, alerts: (now || []).map((x: any) => s(x?.ref ?? x, 40)) });
    }

    // ── Google / Apple (Theo: auth.provider), REQ-013 C9: the browser got an id token from the provider ──
    case 'provider': {
      const provider = s(b.provider, 10);
      const idToken = s(b.id_token, 4000);
      if (!/^(google|apple)$/.test(provider) || !idToken) return json({ ok: false, error: 'unavailable' });
      const r = await crm('POST', 'member/provider', { ...ctx, body: { provider, id_token: idToken } });
      if (missing(r)) return json({ ok: false, error: 'unavailable' });
      if (!r.body?.token) return json(err(r));
      keep(String(r.body.token));
      const needs = (Array.isArray(r.body.needs) ? r.body.needs : []).map((n: string) => (n === 'phone' ? 'mobile' : n));
      if (needs.length) return json({ ok: true, needs, profile: { email: s(r.body.profile?.email, 200), name: s(r.body.profile?.name, 120) } });
      return signedIn(String(r.body.token), false);
    }

    // ── forms (Theo: send(kind, payload)) ──
    case 'send': {
      const kind = s(b.kind, 40);
      const p = b.payload && typeof b.payload === 'object' ? b.payload : {};
      const me = token ? await meOf(token) : null;
      const lang = s(b.lang, 2) === 'en' ? 'en' : 'el';
      const inquiry = async (f: { name: string; email: string; phone: string; message: string; propertyId?: string; topic?: string }) => {
        if (!f.email && f.phone) f = { ...f, email: phoneLeadEmail(e164(f.phone)) };
        if (!f.name || !f.email) return json({ ok: false, error: 'email_required' });
        // D-20261216-SS-1: the lead inbox first when it is on (the body carries the person's contact, as HP's); else the API
        if (await putLead('inquiry', inboxHeaders(), { ...f, lang })) return json({ ok: true });
        const r = await crm('POST', 'inquiry', { ...ctx, token, body: { ...f, lang } });
        return json(r.status === 200 || r.status === 201 ? { ok: true } : err(r));
      };
      switch (kind) {
        case 'property_request':
          return inquiry({
            name: s(p.name, 120) || me?.name || '', email: s(p.email, 200) || me?.email || '', phone: s(p.mobile, 40) || me?.mobile || '',
            message: [p.intent === 'financing' ? 'Financing request.' : '', s(p.message, 2000)].filter(Boolean).join('\n'), propertyId: s(p.property_id, 40),
            // REQ-012 R6: the CRM's own topic. Until its release the CRM does not know it and takes a plain inquiry
            // (parseTopic: unknown → none), so sending it now changes nothing; the text line stays for the office.
            ...(p.intent === 'financing' ? { topic: 'financing' } : {}),
          });
        case 'contact':
          return inquiry({
            name: [s(p.name, 60), s(p.surname, 60)].filter(Boolean).join(' '), email: s(p.email, 200), phone: s(p.phone, 40),
            message: [p.role ? `[${s(p.role, 20)}]` : '', s(p.message, 2000)].filter(Boolean).join(' '),
          });
        case 'message':          // to the member's agent: REQ-013 C4 chat; until then an inquiry the office sees
        case 'price_proposal': { // on own listing: REQ-013 C10; until then the same, as text
          if (!me || !token) return json({ ok: false, error: 'signed_out' }, 401);
          const pid = s(p.property_id, 40);
          const r = kind === 'message'
            ? await crm('POST', 'member/messages', { ...ctx, token, body: { text: s(p.text, 2000) } })
            : /^\d+$/.test(pid) ? await crm('POST', `member/properties/${pid}/price-proposal`, { ...ctx, token, body: { price: Number(p.price) || 0 } }) : { status: 404, body: null };
          if (!missing(r)) return json(r.status === 200 || r.status === 201 ? { ok: true } : err(r));
          const text = kind === 'message' ? s(p.text, 2000) : `Price proposal for #${pid}: ${s(p.price, 20)}`;
          return inquiry({ name: me.name, email: me.email, phone: me.mobile, message: text, propertyId: kind === 'price_proposal' ? pid : undefined });
        }
        case 'profile': {        // REQ-013 C7: a section of profile.js (contact, deal, notify)
          if (!token) return json({ ok: false, error: 'signed_out' }, 401);
          const sec = s(p.section, 20);
          // The mobile and the e-mail do not change here (REQ-013 C7: the e-mail is the sign-in, the mobile changes only
          // through the SMS check). Theo's contact form sends both; a changed one would look saved while it is not.
          if (sec === 'contact' && me && ((s(p.mobile, 40) && e164(s(p.mobile, 40)) !== me.mobile) || (s(p.email, 200) && s(p.email, 200).toLowerCase() !== me.email.toLowerCase()))) {
            return json({ ok: false, error: 'unavailable' });
          }
          const r = sec === 'notify'
            ? await crm('PATCH', 'member/preferences', { ...ctx, token, body: { notify: p.notify && typeof p.notify === 'object' ? p.notify : {} } })
            : sec === 'contact'
              ? await crm('PATCH', 'member/profile', { ...ctx, token, body: { first: s(p.first, 60), last: s(p.last, 60), phone: s(p.phone, 40), contactBy: s(p.contactBy, 20), hours: (Array.isArray(p.hours) ? p.hours : []).map((h: unknown) => s(h, 20)).slice(0, 10) } })
              : sec === 'deal'
                ? await crm('PATCH', 'member/profile', { ...ctx, token, body: { address: s(p.address, 160), vat: s(p.vat, 20), birth: s(p.birth, 10) } })
                : { status: 404, body: null };
          // Today's CRM takes PATCH member/preferences but ignores `notify` (answers 200 without it): not saved → «unavailable»
          if (missing(r) || (sec === 'notify' && r.status === 200 && !(r.body && typeof r.body === 'object' && 'notify' in r.body))) return json({ ok: false, error: 'unavailable' });
          if (r.status === 200 || r.status === 201) { forget(token); return json({ ok: true }); }
          return json(err(r));
        }
        case 'password_change': {   // REQ-013 C7
          if (!token) return json({ ok: false, error: 'signed_out' }, 401);
          const r = await crm('POST', 'member/password', { ...ctx, token, body: { current: s(p.current, 200), password: s(p.password, 200) } });
          if (missing(r)) return json({ ok: false, error: 'unavailable' });
          if (r.status === 200 || r.status === 201) return json({ ok: true });
          return json({ ok: false, error: r.status === 401 || r.status === 403 ? 'wrong_password' : r.status === 400 ? 'weak_password' : err(r).error });
        }
        case 'profile_photo': {     // REQ-013 C7: the 240 px JPEG data URL profile.js keeps, or null on removal
          if (!token) return json({ ok: false, error: 'signed_out' }, 401);
          const img = p.photo == null ? null : dataUrl(p.photo, 2_000_000);
          if (p.photo != null && !img) return json({ ok: false, error: 'bad_file' });
          const r = img ? await crm('POST', 'member/photo', { ...ctx, token, body: img }) : await crm('DELETE', 'member/photo', { ...ctx, token });
          if (missing(r)) return json({ ok: false, error: 'unavailable' });
          return json(r.status === 200 || r.status === 201 ? { ok: true } : err(r));
        }
        case 'document': {          // REQ-013 C10: a document of an own published listing (bridge.js turns the File into a data URL)
          if (!token) return json({ ok: false, error: 'signed_out' }, 401);
          const pid = s(p.property_id, 40), doc = s(p.doc, 40);
          if (!/^\d+$/.test(pid) || !/^[a-z0-9_-]{2,40}$/i.test(doc)) return json({ ok: false, error: 'unavailable' });   // drafts: later
          const f = p.file && typeof p.file === 'object' ? p.file : null;
          const file = f ? dataUrl(f.data, 10_000_000) : null;
          if (f && !file) return json({ ok: false, error: 'bad_file' });
          const r = file
            ? await crm('POST', `member/properties/${pid}/documents`, { ...ctx, token, body: { doc, name: s(f!.name, 120), ...file }, timeout: 30_000 })
            : await crm('DELETE', `member/properties/${pid}/documents/${encodeURIComponent(doc)}`, { ...ctx, token });
          if (missing(r)) return json({ ok: false, error: 'unavailable' });
          return json(r.status === 200 || r.status === 201 ? { ok: true } : err(r));
        }
        case 'list_property': {
          const phone = s(p.phone, 40) || me?.mobile || '';
          // Theo asks name + mobile; no e-mail → the CRM's own phone-lead address (as HP)
          const email = s(p.email, 200) || me?.email || (phone ? phoneLeadEmail(e164(phone)) : '');
          if (!email) return json({ ok: false, error: 'email_required' });
          // The address goes in its own field, which the CRM keeps private (submissionExtras → `address`, full access only).
          // Never in the description: that one is public once the listing is published.
          const desc = ['mode', 'type', 'bed', 'floor', 'lift', 'energy', 'link', 'when']
            .map((k) => (p[k] ? `${k}: ${s(p[k], 300)}` : '')).filter(Boolean).join('\n');
          const sub = {
            name: s(p.name, 120) || me?.name || '', email, phone, address: s(p.address, 160) || undefined,
            category: p.cat === 'land' ? 'land' : p.cat === 'pro' ? 'professional' : 'residency',
            area: s(p.place, 120), sqm: Number(p.sqm) || undefined, price: p.noprice ? undefined : Number(p.price) || undefined,
            description: desc, lang,
          };
          if (await putLead('property-submission', inboxHeaders(), sub)) return json({ ok: true });
          const r = await crm('POST', 'property-submission', { ...ctx, token, body: sub });
          return json(r.status === 200 || r.status === 201 ? { ok: true } : err(r));
        }
        case 'account_delete': {
          if (!token) return json({ ok: false, error: 'signed_out' }, 401);
          const r = await crm('POST', 'member/delete-request', { ...ctx, token });
          return json(r.status === 200 || r.status === 201 ? { ok: true } : err(r));
        }
        default:
          return json({ ok: false, error: 'unavailable' });
      }
    }
  }
  return json({ ok: false, error: 'unknown' }, 404);
};
