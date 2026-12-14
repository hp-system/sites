// The member's own listings (CRM GET member/properties) in the shape Theo's panel reads (demo-user.json `properties`:
// properties.js, me.js, stats.js). The CRM gives: public id, title, status, published, createdAt, views
// {members, visitors, last30} and, when published, the public attributes. Everything else Theo shows (views per day and
// week, saves, requests, viewings, offers, countries, documents, events, the assignment's end) the CRM does not give a
// site yet (REQ-011 §D owner statistics): empty, never invented.
import { energyLetter } from './crm-listing';
import { CRM_OPTIONS } from './crm-options';

const date = (v: unknown) => String(v ?? '').slice(0, 10) || null;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

export function ownProperty(x: any, i: number, today: string) {
  const a = x?.attributes && typeof x.attributes === 'object' ? x.attributes : {};
  const listed = date(x?.createdAt) || today;
  if (x?.published === true && /^\d+$/.test(String(x?.id ?? ''))) {
    const photos = Array.isArray(a.photos) ? a.photos.length : 0;
    return {
      id: Number(x.id), status: 'active', listed, assignmentEnds: null,
      views: { total: (Number(x?.views?.members) || 0) + (Number(x?.views?.visitors) || 0), last30: Number(x?.views?.last30) || 0, weeks: [] },
      saves: null, inquiries: null, viewings: null,
      priceHistory: Array.isArray(a.public_price_history) ? a.public_price_history : [],
      quality: {
        photos, description: !!(a.description_el || a.description_en), map: a.lat != null,
        features: Array.isArray(a.extras) && a.extras.length > 0, floorplan: false, video: false,
        energy: energyLetter(CRM_OPTIONS.energy_class[String(a.energy_class ?? '')] ?? null),
      },
      docs: {}, events: [],
      stats: { start: listed, views: [], visitors: [], saves: [], requests: [], viewings: [], offers: [], countries: [] },
    };
  }
  // Not published yet: Theo's «in review» card (a submission the office has not listed). Only the title is known.
  return {
    id: `draft-${i + 1}`, status: 'review', submitted: listed,
    draft: { mode: a.sale_or_rent === 'rent' ? 'rent' : 'sale', type: String(x?.title ?? ''), sqm: num(a.sqm), bed: num(a.bedrooms), area: a.area ?? null, muni: a.municipality ?? null, pref: a.prefecture ?? null, price: num(a.public_price) },
  };
}
