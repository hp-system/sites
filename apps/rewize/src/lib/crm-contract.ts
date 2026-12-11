// Every CRM property attribute the ReWize site reads, and why (plan-rewize-site-on-ealida, D-20261211-SS-2).
//
// The CRM lets a field reach a site only when the site already reads it (ealida apps/api/src/site/public-allowlist.ts:
// «TO ADD A FIELD: the website must read it first. Add the name here with the file:line that reads it»). This file is
// that proof for ReWize: `crm-listing.ts` reads exactly these names (test-adapter.mjs checks it), and REQ-011 asks the
// CRM to fill and publish the ones marked `req011`.
//
//   have   — on the CRM allowlist today and filled by the W8 import or W10 (ealida origin/dev 6843d14)
//   req011 — REQ-011 asks for it: a new allowlist name, or an allowlisted name the W8 import does not fill yet
//
// English place names come from Theo's own dictionary (theo/i18n/places.js), so `area_i18n` is not needed.
// Values: Theo's pages show rewize.com's own Greek labels and make English from them, and rewize.com takes those labels
// from Control. So every label field is asked as Control's own pair `{ el, en }` (the `_i18n` convention of the CRM).

export type Need = 'have' | 'req011';
export interface Field { name: string; need: Need; theo: string; note?: string }

export const CONTRACT: readonly Field[] = [
  // ── identity and kind ─────────────────────────────────────────────────────────────────────────────────────────────
  { name: 'reference', need: 'have', theo: 'id (list, property, URLs)', note: 'the doc\'s own `reference` (shared counter, W2), not an attribute' },
  { name: 'category', need: 'have', theo: 'list.js CATEGORY res/pro/land', note: 'Control English, lower case (W8 typeKey)' },
  { name: 'subcategory', need: 'have', theo: 'type, when subcategory_i18n is missing', note: 'mapped by SUBCATEGORY_EL' },
  { name: 'subcategory_i18n', need: 'req011', theo: 'type (Greek), property_subcategory', note: 'allowlisted; W8 has Control subcategory_el but does not copy it' },
  { name: 'sale_or_rent', need: 'req011', theo: 'mode sale/rent: the first filter of every page', note: 'W8 fills it; not on the allowlist' },
  { name: 'lux_prop', need: 'have', theo: 'lux' },
  { name: 'availability', need: 'req011', theo: 'isPropertySold (sold/rented badge)', note: 'W8 fills it; not on the allowlist' },
  // ── place ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  { name: 'prefecture_i18n', need: 'req011', theo: 'pref, property_data.prefecture', note: 'W8 copies only `prefecture` (el), which is not allowlisted' },
  { name: 'municipality', need: 'have', theo: 'muni' },
  { name: 'municipality_en', need: 'have', theo: 'property_data.municipality.municipality_en' },
  { name: 'area', need: 'have', theo: 'area' },
  { name: 'lat', need: 'req011', theo: 'map point (list map, property circle)', note: 'W8 copies no coordinates and sets location_show 2: REQ-011 asks for the approximate public point' },
  { name: 'lng', need: 'req011', theo: 'map point', note: 'as lat' },
  { name: 'location_precision', need: 'have', theo: 'circle size on the property map' },
  // ── price ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  { name: 'public_price', need: 'have', theo: 'price' },
  { name: 'upon_request', need: 'req011', theo: 'ask (price on request)', note: 'W8 fills it; not allowlisted (no price also means ask)' },
  { name: 'old_price', need: 'have', theo: 'price drop on cards' },
  { name: 'public_price_history', need: 'req011', theo: 'price-drop line, Black Friday', note: 'W10 adds it on the property page only; REQ-011: also in the list and the mirror' },
  // ── size and rooms ────────────────────────────────────────────────────────────────────────────────────────────────
  { name: 'sqm', need: 'have', theo: 'sqm' },
  { name: 'bedrooms', need: 'have', theo: 'bed' },
  { name: 'bathrooms', need: 'have', theo: 'bath' },
  { name: 'floor', need: 'have', theo: 'fl, floor filter' },
  { name: 'construction_year', need: 'have', theo: 'yr, year filter' },
  { name: 'total_building_levels', need: 'req011', theo: 'property facts' },
  // ── facts of the building (Control labels, el/en) ─────────────────────────────────────────────────────────────────
  { name: 'elevator', need: 'req011', theo: 'lift filter and fact', note: 'allowlisted; W8 does not copy it' },
  { name: 'parking', need: 'req011', theo: 'park filter and fact', note: 'allowlisted; W8 does not copy it' },
  { name: 'garage_parking', need: 'req011', theo: 'fact «Γκαράζ / στάθμευση»' },
  { name: 'storage', need: 'req011', theo: 'store filter', note: 'allowlisted; W8 does not copy it' },
  { name: 'current_furnished', need: 'req011', theo: 'furn filter and fact', note: 'allowlisted; W8 does not copy it' },
  { name: 'energy_class_i18n', need: 'req011', theo: 'en filter (Α+…Η) and fact', note: 'W8 copies a numeric code as energy_class; the label pair is needed' },
  { name: 'condition_i18n', need: 'req011', theo: 'cond filter and fact' },
  { name: 'delivery_status_i18n', need: 'req011', theo: 'fact «Κατάσταση παράδοσης»' },
  { name: 'heating_facility_i18n', need: 'req011', theo: 'heat filter and fact' },
  { name: 'heating_source_i18n', need: 'req011', theo: 'fuel filter and fact' },
  { name: 'sewage_i18n', need: 'req011', theo: 'fact' },
  { name: 'features_el', need: 'req011', theo: 'ft feature filter, property features', note: 'allowlisted family; W8 does not copy Control\'s features' },
  { name: 'features_en', need: 'req011', theo: 'features in English', note: 'as features_el, same order' },
  // ── texts, media, agent ───────────────────────────────────────────────────────────────────────────────────────────
  { name: 'description_el', need: 'have', theo: 'desc_el' },
  { name: 'description_en', need: 'have', theo: 'desc_en' },
  { name: 'short_description_el', need: 'have', theo: 'short_desc_el' },
  { name: 'short_description_en', need: 'have', theo: 'short_desc_en' },
  { name: 'photos', need: 'have', theo: 'img, property_images (full URLs on media.rewize.com)' },
  { name: 'agent', need: 'req011', theo: 'agent card on cards and the property page', note: 'W10 adds it on the property page only; REQ-011: also in the list and the mirror' },
  { name: 'secret_portfolio', need: 'have', theo: 'never listed for guests (the CRM drops them)' },
];

export const READ = new Set(CONTRACT.map((f) => f.name));
