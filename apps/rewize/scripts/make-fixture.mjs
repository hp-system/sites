// make-fixture.mjs — CRM-shaped docs (what the public DB will hold after REQ-011) made from Theo's snapshot of
// rewize.com, so the whole site can run on CRM-shaped data before the CRM is live: FIXTURE_DOCS=<file> pnpm preview.
// Ids become references from 20001 up (the shared counter starts at 10001; distinct ranges keep them apart).
// Output: fixtures/crm-docs.json (git-ignored; rebuild any time).
// --gr (test only, sites #575): also fixtures/crm-docs-gr.json, the same docs with `_gr_visible: false` on every listing
// without an energy class, the public DB's energy-certificate rule (publicdb.ts `gr_visible`). With it as FIXTURE_DOCS,
// catalog.ts gives Greek visitors the subset, so the GR and non-GR renders differ as they will on the mirror.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const d = JSON.parse(readFileSync('theo/data/listings.json', 'utf8'));
const SUB_EN = { 'Διαμέρισμα': 'apartment', 'Μεζονέτα': 'maisonette', 'Μονοκατοικία': 'detached house', 'Μονοκατοικία σε συγκρότημα': 'detached house in complex',
  'Στούντιο': 'studio', 'Λοφτ': 'loft', 'Κατάστημα': 'store', 'Γραφείο': 'office', 'Κτήριο': 'building', 'Κτίριο': 'building',
  'Βιομηχανικό Κτίριο': 'industrial building', 'Ξενοδοχείο': 'hotel', 'Αποθήκη': 'warehouse', 'Πάρκινγκ': 'parking', 'Οικόπεδο': 'plot', 'Αγροτεμάχιο': 'agricultural land' };
const CAT = (t) => (['Οικόπεδο', 'Αγροτεμάχιο'].includes(t) ? 'land' : ['Κατάστημα', 'Γραφείο', 'Κτήριο', 'Κτίριο', 'Βιομηχανικό Κτίριο', 'Ξενοδοχείο', 'Αποθήκη', 'Πάρκινγκ'].includes(t) ? 'professional' : 'residency');
import { readFileSync as rf } from 'node:fs';
// the CRM option codes (src/lib/crm-options.ts): label → code, as the CRM stores them
const OPT = JSON.parse(rf('src/lib/crm-options.ts', 'utf8').replace(/^[\s\S]*?= /, '').replace(/;\s*$/, ''));
const code = (field, label) => (label ? Object.entries(OPT[field]).find(([, l]) => l === label)?.[0] : undefined);
const EN = { 'Α+': '3', 'Α': '4', 'Β+': '13', 'Β': '5', 'Γ': '6', 'Δ': '7', 'Ε': '8', 'Ζ': '9', 'Η': '10' };
const pair = (v) => (v ? { el: v, en: null } : undefined);
const docs = d.listings.map((l, i) => {
  const a = {
    category: CAT(l.type), subcategory: SUB_EN[l.type] || null, subcategory_i18n: { el: l.type, en: null }, sale_or_rent: l.mode,
    prefecture: l.pref, municipality: l.muni, area: l.area, public_price: l.ask ? null : l.price, upon_request: l.ask ? '1' : '0',
    sqm: l.sqm, bedrooms: l.bed, bathrooms: l.bath, floor: l.fl, construction_year: l.yr, lux_prop: !!l.lux,
    elevator: l.lift == null ? undefined : !!l.lift, parking: l.park, storage: l.store, current_furnished: l.furn == null ? undefined : l.furn ? 'yes' : 'no',
    energy_class: l.en ? EN[l.en] : undefined,
    condition: code('condition', l.cond), heating_facility: code('heating_facility', l.heat), heating_source: code('heating_source', l.fuel),
    extras: (l.ft || []).map(String),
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
if (process.argv.includes('--gr')) {
  const gr = docs.map((x) => (x.attributes.energy_class ? x : { ...x, _gr_visible: false }));
  writeFileSync('fixtures/crm-docs-gr.json', JSON.stringify(gr));
  console.log(`fixtures/crm-docs-gr.json: ${gr.filter((x) => x._gr_visible !== false).length} of ${gr.length} visible from Greece`);
}
