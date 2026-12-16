// CRM guest property → the shapes Theo's pages read, so his scripts run unchanged (D-20261211-SS-1):
//   toListItem(doc)          → one item of `data/listings.json` (list, home, areas, prices, panel cards)
//   toPropertyPage(doc, sim) → `data/property/<id>.json` (property.js reads rewize.com's own page data)
// The doc is the CRM guest feed item `{ id, reference, title, createdAt, attributes }` (ealida publicdb.service.ts
// feedItem / GET /site/property/:id). Only the attributes named in crm-contract.ts are read.
import { CRM_OPTIONS } from './crm-options.ts';
// A missing field gives Theo's own «no value» (null/0/absent), never an invented one.

export interface CrmDoc {
  id: string;
  reference?: string | null;
  title?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  attributes?: Record<string, any> | null;
  similar?: CrmDoc[];
}
export type I18n = { el?: string | null; en?: string | null } | null | undefined;

// Control's English subtypes (W8 typeKey: lower case) → rewize.com's Greek ones (Theo's list.js CATEGORY).
// Used only when the CRM gives no subcategory_i18n (REQ-011 asks for it).
export const SUBCATEGORY_EL: Record<string, string> = {
  apartment: 'Διαμέρισμα', maisonette: 'Μεζονέτα', 'detached house': 'Μονοκατοικία', 'single family home': 'Μονοκατοικία',
  'detached house in complex': 'Μονοκατοικία σε συγκρότημα', studio: 'Στούντιο', loft: 'Λοφτ',
  store: 'Κατάστημα', shop: 'Κατάστημα', office: 'Γραφείο', building: 'Κτήριο', 'industrial building': 'Βιομηχανικό Κτίριο',
  hotel: 'Ξενοδοχείο', warehouse: 'Αποθήκη', storage: 'Αποθήκη', parking: 'Πάρκινγκ',
  plot: 'Οικόπεδο', 'land plot': 'Οικόπεδο', 'agricultural land': 'Αγροτεμάχιο', field: 'Αγροτεμάχιο',
};
const CATEGORY_EL: Record<string, [string, string]> = {
  residency: ['Κατοικία', 'Residency'], professional: ['Επαγγελματικό', 'Professional'], business: ['Επαγγελματικό', 'Professional'],
  land: ['Γη', 'Land'],
};

const str = (v: unknown): string | null => { const s = v == null ? '' : String(v).trim(); return s || null; };
const num = (v: unknown): number | null => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? n : null; };
/** A yes/no the CRM keeps as bool, 0/1 or a count (parking, storage, garage are counts): any count above 0 is yes. */
const yes = (v: unknown): 0 | 1 => (v === true || v === 'yes' || (Number(v) > 0) ? 1 : 0);
const el = (v: I18n) => str(v?.el);
const en = (v: I18n) => str(v?.en);
/** A select field as the CRM keeps it: its option code ('4'), turned into the CRM's Greek label (crm-options.ts).
 *  A label pair `{ el, en }` or a plain Greek label is read as it is. An unknown code → nothing. */
const lbl = (field: string, v: unknown): I18n => {
  if (v && typeof v === 'object') return v as I18n;
  const k = v == null ? '' : String(v).trim();
  if (!k) return null;
  const opts = CRM_OPTIONS[field];
  if (opts && k in opts) return { el: opts[k], en: null };
  return /^\d+$/.test(k) ? null : { el: k, en: null };
};
const prefOf = (a: Record<string, any>): I18n => (str(a.prefecture) || str(a.prefecture_en) ? { el: str(a.prefecture), en: str(a.prefecture_en) } : null);

/** The listing's public number: the CRM reference (shared counter), as a number like Theo's ids. */
export const idOf = (d: CrmDoc): number | null => num(str(d.reference)?.replace(/^\D+/, ''));

/** «B+ Κλάση» / «B+» / «Α+» → Theo's Greek letters (search-core.js ENERGY: Α+ Α Β+ Β Γ Δ Ε Ζ Η). */
export function energyLetter(label: string | null): string | null {
  const m = /^\s*([A-HΑ-Η])\s*(\+{0,3})/u.exec(label || '');
  if (!m) return null;
  const L: Record<string, string> = { A: 'Α', B: 'Β', C: 'Γ', D: 'Δ', E: 'Ε', F: 'Ζ', G: 'Η', H: 'Η' };
  return (L[m[1]] || m[1]) + (m[2] ? '+' : '');   // A++ / A+++ → Α+, Theo's best class
}

const typeEl = (a: Record<string, any>): string | null =>
  el(a.subcategory_i18n) || SUBCATEGORY_EL[String(a.subcategory || '').toLowerCase()] || null;

const photos = (a: Record<string, any>): Array<{ url: string; alt?: { el?: string; en?: string }; category?: string }> =>
  (Array.isArray(a.photos) ? a.photos : [])
    .filter((p: any) => typeof p?.url === 'string' && /^https:\/\//.test(p.url))
    .sort((x: any, y: any) => (y.cover ? 1 : 0) - (x.cover ? 1 : 0) || (num(x.sort) ?? 0) - (num(y.sort) ?? 0));

const isRent = (a: Record<string, any>) => String(a.sale_or_rent || '').toLowerCase() === 'rent';
const ask = (a: Record<string, any>) => yes(a.upon_request) === 1 || !(num(a.public_price) && num(a.public_price)! > 0);

/** Features: the CRM's multiselect `extras` holds Control's feature ids, the same ids as Theo's `features` map. */
const extrasOf = (a: Record<string, any>): number[] =>
  (Array.isArray(a.extras) ? a.extras : []).map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0);
/** `current_furnished` is a select (yes / semi / no): furnished or half-furnished is yes for Theo's filter. */
const furnished = (v: unknown): 0 | 1 => (v === 'yes' || v === 'semi' || v === true || Number(v) > 0 ? 1 : 0);

export function toListItem(d: CrmDoc) {
  const a = d.attributes || {};
  const id = idOf(d);
  if (id == null) return null;
  const ph = photos(a);
  const lat = num(a.lat), lng = num(a.lng);
  const item: Record<string, any> = {
    id,
    mode: isRent(a) ? 'rent' : 'sale',
    price: ask(a) ? null : num(a.public_price),
    ask: ask(a),
    type: typeEl(a),
    pref: el(prefOf(a)),
    muni: str(a.municipality),
    area: str(a.area),
    sqm: num(a.sqm),
    bed: num(a.bedrooms),
    bath: num(a.bathrooms),
    lux: a.lux_prop === true || yes(a.lux_prop) === 1,
    img: ph[0]?.url ?? null,
    added: str(d.createdAt)?.slice(0, 10) ?? null,
  };
  if (lat != null && lng != null) { item.lat = Math.round(lat * 1000) / 1000; item.lng = Math.round(lng * 1000) / 1000; }
  const opt: Record<string, any> = {
    fl: num(a.floor), yr: num(a.construction_year), en: energyLetter(el(lbl('energy_class', a.energy_class))),
    heat: el(lbl('heating_facility', a.heating_facility)), fuel: el(lbl('heating_source', a.heating_source)), cond: el(lbl('condition', a.condition)),
  };
  for (const [k, v] of Object.entries(opt)) if (v != null) item[k] = v;
  for (const [k, f] of [['lift', 'elevator'], ['park', 'parking'], ['store', 'storage']] as const) {
    if (a[f] != null) item[k] = yes(a[f]);
  }
  if (a.current_furnished != null) item.furn = furnished(a.current_furnished);
  const ft = extrasOf(a);
  if (ft.length) item.ft = ft;
  if (num(a.old_price) && num(a.old_price)! > (item.price ?? 0)) item.was = num(a.old_price);
  return item;
}

const pair = (v: I18n, key: string) => (v && (el(v) || en(v)) ? { [`${key}_el`]: el(v), [`${key}_en`]: en(v) } : null);

/** `names`: Theo's feature names by id (his data/listings.json `features`); the CRM's own labels for ids he does not have. */
export function toPropertyPage(d: CrmDoc, names: Record<string, string> = {}) {
  const a = d.attributes || {};
  const id = idOf(d);
  if (id == null) return null;
  const cat = CATEGORY_EL[String(a.category || '').toLowerCase()] || null;
  const sub = typeEl(a);
  const lat = num(a.lat), lng = num(a.lng);
  const ag = a.agent && str(a.agent.name) ? a.agent : null;
  return {
    data: {
      property_data: {
        id,
        sale_or_rent: isRent(a) ? 2 : 1,
        public_price: ask(a) ? 0 : num(a.public_price) ?? 0,
        upon_request: ask(a) ? 1 : 0,
        lux_prop: a.lux_prop === true || yes(a.lux_prop) === 1 ? 1 : 0,
        desc_el: str(a.description_el), desc_en: str(a.description_en),
        short_desc_el: str(a.short_description_el), short_desc_en: str(a.short_description_en),
        prefecture: pair(prefOf(a), 'prefecture'),
        municipality: { municipality_el: str(a.municipality), municipality_en: str(a.municipality_en) },
        property_category: cat ? { property_category_el: cat[0], property_category_en: cat[1] } : null,
        property_subcategory: sub ? { property_subcategory_el: sub, property_subcategory_en: en(a.subcategory_i18n) ?? str(a.subcategory) } : null,
        walk_klm: null,
        created_at: str(d.createdAt), updated_at: str(d.updatedAt) ?? str(d.createdAt),
      },
      property_more_data: {
        sq_meters: num(a.sqm), floor: num(a.floor), total_building_levels: num(a.total_building_levels),
        bedrooms: num(a.bedrooms), bathrooms: num(a.bathrooms),
        elevator: a.elevator == null ? null : yes(a.elevator), parking: a.parking == null ? null : yes(a.parking),
        garage_parking: a.garage == null ? null : yes(a.garage), storage: a.storage == null ? null : yes(a.storage),
        current_furnished: a.current_furnished == null ? null : furnished(a.current_furnished),
        construction_year: num(a.construction_year) == null ? null : String(num(a.construction_year)),
        energy_class: pair(lbl('energy_class', a.energy_class), 'energy_class'),
        condition_type: pair(lbl('condition', a.condition), 'condition'),
        heating_facility: pair(lbl('heating_facility', a.heating_facility), 'heating_facility'),
        heating_source: pair(lbl('heating_source', a.heating_source), 'heating_source'),
        sewage: pair(lbl('sewage_type', a.sewage_type), 'drainage'),
      },
      property_images: photos(a).map((p) => ({ file: p.url, alt_el: p.alt?.el ?? '', alt_en: p.alt?.en ?? '', category: p.category ?? null })),
      levels_data: [],
      hotel_data: null,
      propertyAllFetures: extrasOf(a).map((id) => ({ id, extra_el: names[String(id)] ?? CRM_OPTIONS.extras[String(id)] ?? null, extra_en: null }))
        .filter((f) => f.extra_el),
      extra_distances: [],
      location: lat != null && lng != null
        ? { show_map_for: 'circle', zoom: a.location_precision === 'exact' ? 16 : 14, lat: String(lat), lng: String(lng) }
        : null,
      agent: ag ? { id: null, group_id: null, name: str(ag.name), image: null, photo_url: str(ag.photo), phone: str(ag.office_phone) } : null,
      saves_for_this_property: { saves: 0, property_id: null },
      isPropertySold: a.availability != null && !/^available$/i.test(String(a.availability)) ? 1 : 0,
      similar_properties: (d.similar || []).map((s) => {
        const sa = s.attributes || {};
        return {
          id: idOf(s), sale_or_rent: isRent(sa) ? 2 : 1, public_price: ask(sa) ? 0 : num(sa.public_price) ?? 0, old_price: num(sa.old_price) ?? 0,
          images: photos(sa).map((p) => ({ property_id: idOf(s), file: p.url })),
          lux_prop: yes(sa.lux_prop), subcategory_el: typeEl(sa), subcategory_en: en(sa.subcategory_i18n),
          prefecture_el: el(prefOf(sa)), prefecture_en: en(prefOf(sa)),
          municipality_el: str(sa.municipality), municipality_en: str(sa.municipality_en),
          sq_meters: num(sa.sqm), bedrooms: num(sa.bedrooms), bathrooms: num(sa.bathrooms),
        };
      }).filter((s) => s.id != null),
      price_history: Array.isArray(a.public_price_history) ? a.public_price_history : [],
    },
    agentPropertiesCount: null,
    seoLinks: [],
  };
}
