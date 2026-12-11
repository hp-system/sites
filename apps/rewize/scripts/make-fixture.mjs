// make-fixture.mjs — CRM-shaped docs (what the public DB will hold after REQ-011) made from Theo's snapshot of
// rewize.com, so the whole site can run on CRM-shaped data before the CRM is live: FIXTURE_DOCS=<file> pnpm preview.
// Ids become references from 20001 up (the shared counter starts at 10001; distinct ranges keep them apart).
// Output: fixtures/crm-docs.json (git-ignored; rebuild any time).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const d = JSON.parse(readFileSync('theo/data/listings.json', 'utf8'));
const SUB_EN = { 'Διαμέρισμα': 'apartment', 'Μεζονέτα': 'maisonette', 'Μονοκατοικία': 'detached house', 'Μονοκατοικία σε συγκρότημα': 'detached house in complex',
  'Στούντιο': 'studio', 'Λοφτ': 'loft', 'Κατάστημα': 'store', 'Γραφείο': 'office', 'Κτήριο': 'building', 'Κτίριο': 'building',
  'Βιομηχανικό Κτίριο': 'industrial building', 'Ξενοδοχείο': 'hotel', 'Αποθήκη': 'warehouse', 'Πάρκινγκ': 'parking', 'Οικόπεδο': 'plot', 'Αγροτεμάχιο': 'agricultural land' };
const CAT = (t) => (['Οικόπεδο', 'Αγροτεμάχιο'].includes(t) ? 'land' : ['Κατάστημα', 'Γραφείο', 'Κτήριο', 'Κτίριο', 'Βιομηχανικό Κτίριο', 'Ξενοδοχείο', 'Αποθήκη', 'Πάρκινγκ'].includes(t) ? 'professional' : 'residency');
const LAT = { 'Α': 'A', 'Β': 'B', 'Γ': 'C', 'Δ': 'D', 'Ε': 'E', 'Ζ': 'F', 'Η': 'G' };
const pair = (v) => (v ? { el: v, en: null } : undefined);
const docs = d.listings.map((l, i) => {
  const a = {
    category: CAT(l.type), subcategory: SUB_EN[l.type] || null, subcategory_i18n: { el: l.type, en: null }, sale_or_rent: l.mode,
    prefecture_i18n: pair(l.pref), municipality: l.muni, area: l.area, public_price: l.ask ? null : l.price, upon_request: l.ask ? '1' : '0',
    sqm: l.sqm, bedrooms: l.bed, bathrooms: l.bath, floor: l.fl, construction_year: l.yr, lux_prop: !!l.lux,
    elevator: l.lift, parking: l.park, storage: l.store, current_furnished: l.furn,
    energy_class_i18n: l.en ? { el: `${LAT[l.en[0]] || l.en[0]}${l.en.slice(1)} Κλάση`, en: null } : undefined,
    condition_i18n: pair(l.cond), heating_facility_i18n: pair(l.heat), heating_source_i18n: pair(l.fuel),
    features_el: (l.ft || []).map((id) => d.features[id]).filter(Boolean),
    lat: l.lat, lng: l.lng, location_precision: 'approx', availability: 'Available',
    photos: l.img ? [{ url: `https://media.rewize.com/properties/ums_${l.id}/${encodeURIComponent(l.img)}`, sort: 1, cover: true }] : [],
    description_el: `Δείγμα από το στιγμιότυπο του rewize.com (#${l.id}).`,
  };
  for (const k of Object.keys(a)) if (a[k] === undefined || a[k] === null) delete a[k];
  return { id: `fixture-${l.id}`, reference: String(20001 + i), title: `${a.subcategory} · ${l.area}`, createdAt: l.added ? `${l.added}T00:00:00Z` : null, attributes: a };
});
mkdirSync('fixtures', { recursive: true });
writeFileSync('fixtures/crm-docs.json', JSON.stringify(docs));
console.log(`fixtures/crm-docs.json: ${docs.length} CRM-shaped docs`);
