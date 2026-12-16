// test-adapter.mjs — the CRM → Theo adapter (src/lib/crm-listing.ts) against CRM-shaped docs, checked with Theo's own
// search code (theo/search-core.js) so his filters work on what we produce.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { toListItem, toPropertyPage, energyLetter, idOf } from '../src/lib/crm-listing.ts';
import { CONTRACT, READ } from '../src/lib/crm-contract.ts';

let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('ok  ', name); } else { bad++; console.log('FAIL', name); } };

// What W8 + W10 give today (ealida origin/dev 6843d14, tools/portals/import-rewize-test-listings-plan.ts buildRow), after
// the allowlist: no sale_or_rent, prefecture, area_en, coordinates or building facts.
const today = {
  id: 'a1', reference: '10041', title: 'apartment · Καλαμαριά', createdAt: '2026-12-10T10:00:00Z',
  attributes: {
    category: 'residency', subcategory: 'apartment', area: 'Καλαμαριά', municipality: 'Καλαμαριάς', municipality_en: 'Kalamaria',
    public_price: 185000, sqm: 80, res_sq_meters: 80, energy_class: '77', bedrooms: 2, bathrooms: 1, floor: 3, construction_year: 1998, lux_prop: false,
    description_el: 'Διαμέρισμα', description_en: 'Apartment', location_precision: 'area',
    photos: [{ url: 'https://media.rewize.com/properties/ums_4181/b.jpg', sort: 2 }, { url: 'https://media.rewize.com/properties/ums_4181/a.jpg', sort: 1, cover: true }],
  },
};
// The same listing with what REQ-011 asks for.
const asked = structuredClone(today);
Object.assign(asked.attributes, {
  sale_or_rent: 'rent', public_price: 900, subcategory_i18n: { el: 'Διαμέρισμα', en: 'Apartment' },
  prefecture: 'Θεσσαλονίκη', prefecture_en: 'Thessaloniki',
  lat: 40.58123, lng: 22.95456, location_precision: 'approx', elevator: true, parking: 2, storage: 0, current_furnished: 'semi',
  energy_class: '13', condition: '4',
  heating_facility: '1', heating_source: '6',
  extras: ['3', 29, '999'],
  availability: 'Available', agent: { name: 'ReWize', office_phone: '+30 2310 000000', photo: 'https://api.rewize.com/public/images/users/1/x.png' },
  public_price_history: [{ date: '2026-11-01', price: 950 }, { date: '2026-12-01', price: 900 }],
});

// 1. The adapter reads only the contract's names.
const seen = new Set();
const spy = (d) => ({ ...d, attributes: new Proxy(d.attributes, { get(t, k) { if (typeof k === 'string') seen.add(k); return t[k]; } }) });
toListItem(spy(asked)); toPropertyPage(spy(asked)); toListItem(spy(today));
const outside = [...seen].filter((k) => !READ.has(k));
check(`adapter reads only crm-contract names (outside: ${outside.join(', ') || 'none'})`, outside.length === 0);
const dead = CONTRACT.filter((f) => f.name !== 'reference' && !seen.has(f.name)).map((f) => f.name);
check(`every contract name is read by the adapter (dead: ${dead.join(', ') || 'none'})`, dead.length === 0);

// 2. Today's data: a usable card, no invented values.
const t = toListItem(today);
check('today: id = CRM reference as a number', t.id === 10041 && idOf(today) === 10041);
check('today: cover photo first, full URL', t.img === 'https://media.rewize.com/properties/ums_4181/a.jpg');
check('today: Greek type from the English subcategory', t.type === 'Διαμέρισμα');
check('today: no sale_or_rent yet → shown as sale (REQ-011 item)', t.mode === 'sale');
check('today: no coordinates, no facts invented (numeric energy code → nothing)', t.lat === undefined && t.lift === undefined && t.en === undefined && t.pref === null && toPropertyPage(today).data.property_more_data.energy_class === null);

// 3. With REQ-011 fields, Theo's own filters work.
const a = toListItem(asked);
check('asked: rent, price', a.mode === 'rent' && a.price === 900 && a.ask === false);
check('asked: energy letter Greek', a.en === 'Β+' && energyLetter('Α+') === 'Α+' && energyLetter('C') === 'Γ' && energyLetter('') === null);
check('asked: flags 0/1 (bool, count 2, count 0, semi-furnished)', a.lift === 1 && a.park === 1 && a.store === 0 && a.furn === 1);
check('asked: features = CRM extras ids (Theo\'s ids)', JSON.stringify(a.ft) === JSON.stringify([3, 29, 999]));
check('asked: point rounded to ~100 m', a.lat === 40.581 && a.lng === 22.955);

const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(readFileSync('theo/search-core.js', 'utf8'), sandbox);
const S = sandbox.window.RWSearch;
const f = (o) => Object.assign(S.empty(o.mode || 'sale'), o);
check('Theo filter: rent residency matches', S.matches(a, f({ mode: 'rent' })));
check('Theo filter: sale does not match a rent listing', !S.matches(a, f({ mode: 'sale' })));
check('Theo filter: lift + energy Β or better', S.matches(a, f({ mode: 'rent', lift: true, en: 'Β' })) && !S.matches(a, f({ mode: 'rent', en: 'Α' })));
check('CRM code → label (heating_source 6)', a.fuel === 'Φυσικό Αέριο' && a.cond === 'Καλή κατάσταση' && a.heat === 'Αυτόνομη θέρμανση');
check('energy A+++ → Α+, unknown code → nothing', energyLetter('A+++') === 'Α+' && t.en === undefined);
check('Theo filter: heating label', S.matches(a, f({ mode: 'rent', heat: 'Αυτόνομη θέρμανση' })));
check('Theo filter: feature id', S.matches(a, f({ mode: 'rent', ft: [3] })) && !S.matches(a, f({ mode: 'rent', ft: [1] })));
check('Theo filter: price range', S.matches(a, f({ mode: 'rent', min: 500, max: 1000 })) && !S.matches(a, f({ mode: 'rent', max: 800 })));

// 4. Property page: what property.js reads is there.
const p = toPropertyPage(asked).data;
check('page: property_data', p.property_data.id === 10041 && p.property_data.sale_or_rent === 2 && p.property_data.public_price === 900);
check('page: CRM codes → Greek labels', p.property_more_data.energy_class.energy_class_el === 'B+' && p.property_more_data.heating_facility.heating_facility_el === 'Αυτόνομη θέρμανση' && p.property_more_data.condition_type.condition_el === 'Καλή κατάσταση');
check('page: images are full URLs, cover first', p.property_images[0].file.endsWith('/a.jpg') && p.property_images.length === 2);
check('page: agent with photo URL, no mobile', p.agent.name === 'ReWize' && p.agent.photo_url.startsWith('https://') && !('mobile' in p.agent));
check('page: location circle from the approximate point', p.location.lat === '40.58123' && p.location.zoom === 14);
const pn = toPropertyPage(asked, { 3: 'Γωνιακό', 29: 'Τέντες' }).data;
check('page: features named by Theo\'s map, CRM label for others, unknown id dropped', pn.propertyAllFetures.length === 2 && pn.propertyAllFetures[0].extra_el === 'Γωνιακό' && pn.propertyAllFetures[1].extra_el === 'Τέντες');
check('page: price history kept', p.price_history.length === 2);
const p0 = toPropertyPage(today).data;
check('page today: no location, no invented facts', p0.location === null && p0.property_more_data.elevator === null && p0.agent === null);
const sold = toPropertyPage({ ...asked, attributes: { ...asked.attributes, availability: 'Not available' } }).data;
check('page: not available → sold', sold.isPropertySold === 1 && p.isPropertySold === 0);
check('no reference → skipped', toListItem({ id: 'x', attributes: {} }) === null);

console.log(`== ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
