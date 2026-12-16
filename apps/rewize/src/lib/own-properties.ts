// The member's own listings (CRM GET member/properties) in the shape Theo's panel reads (demo-user.json `properties`:
// properties.js, me.js, stats.js). The CRM gives: public id, title, status, published, createdAt, views
// {members, visitors, last30} and, when published, the public attributes. REQ-013 C6 adds the owner statistics
// (listed, assignmentEnds, views.weeks, saves, inquiries, viewings, priceHistory, events, stats); whatever the CRM does
// not send stays null or empty, never invented (Theo's pages then show «—» or leave the part out).
import { energyLetter } from './crm-listing';
import { CRM_OPTIONS } from './crm-options';

const date = (v: unknown) => String(v ?? '').slice(0, 10) || null;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
/** A count the CRM sent (0 is a real zero), or null when it did not. */
const count = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : null);
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const nums = (v: unknown) => arr(v).map((x) => Math.max(0, Number(x) || 0));
const dates = (v: unknown) => arr(v).map((x) => String(x).slice(0, 10)).filter(Boolean);

export function ownProperty(x: any, i: number, today: string) {
  const a = x?.attributes && typeof x.attributes === 'object' ? x.attributes : {};
  const listed = date(x?.createdAt) || today;
  if (x?.published === true && /^\d+$/.test(String(x?.id ?? ''))) {
    const photos = Array.isArray(a.photos) ? a.photos.length : 0;
    const v = x?.views || {};
    const st = x?.stats && typeof x.stats === 'object' ? x.stats : {};
    const ph = arr(x?.priceHistory).length ? arr(x.priceHistory) : arr(a.public_price_history);
    return {
      id: Number(x.id), status: 'active', listed: date(x?.listed) || listed, assignmentEnds: date(x?.assignmentEnds),
      views: { total: count(v.total) ?? (Number(v.members) || 0) + (Number(v.visitors) || 0), last30: Number(v.last30) || 0, weeks: nums(v.weeks) },
      saves: count(x?.saves), inquiries: count(x?.inquiries), viewings: count(x?.viewings),
      priceHistory: ph.map((p: any) => ({ date: String(p?.date ?? '').slice(0, 10), price: Number(p?.price) || 0 })).filter((p: any) => p.date && p.price > 0),
      quality: {
        photos, description: !!(a.description_el || a.description_en), map: a.lat != null,
        features: Array.isArray(a.extras) && a.extras.length > 0, floorplan: false, video: false,
        energy: energyLetter(CRM_OPTIONS.energy_class[String(a.energy_class ?? '')] ?? null),
      },
      docs: x?.docs && typeof x.docs === 'object' ? x.docs : {},
      events: arr(x?.events).map((e: any) => ({ date: String(e?.date ?? '').slice(0, 10), kind: String(e?.kind ?? ''), ...(e?.at ? { at: String(e.at) } : {}), text: String(e?.text ?? '') })).filter((e: any) => e.date && e.text),
      stats: {
        start: date(st.start) || listed, views: nums(st.views), visitors: nums(st.visitors),
        saves: dates(st.saves), requests: dates(st.requests), viewings: dates(st.viewings), offers: dates(st.offers),
        countries: arr(st.countries).filter((c: any) => Array.isArray(c) && c.length === 2).map((c: any) => [String(c[0]), Math.max(0, Number(c[1]) || 0)]),
      },
    };
  }
  // Not published yet: Theo's «in review» card (a submission the office has not listed). Only the title is known.
  return {
    id: `draft-${i + 1}`, status: 'review', submitted: listed,
    draft: { mode: a.sale_or_rent === 'rent' ? 'rent' : 'sale', type: String(x?.title ?? ''), sqm: num(a.sqm), bed: num(a.bedrooms), area: a.area ?? null, muni: a.municipality ?? null, pref: a.prefecture ?? null, price: num(a.public_price) },
  };
}
