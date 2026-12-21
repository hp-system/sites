// The property page, "property card" (property.html?id=7930). It follows rewize.com/akinito/<id> as it
// is today: the same sections in the same order, the same facts per kind of property, the same words,
// said in the singular as everywhere on the new site ("Επικοινώνησε μαζί μας"). The look is the new
// site's: its green instead of navy and gold, its titles, cards, radii and footer. Its own as well:
//   - one sign-in (auth.js) for everything an account gives: the heart, the bell, the exact area on
//     the map; a signed-in user's contact form is only the message;
//   - what the heart keeps shows in the panel's favourites (rw-favourites.added, panel.js).
// Data: data/property/<id>.json is rewize.com's own page data (tools/fetch_property.py), a sample.

const $ = (id) => document.getElementById(id);
const PHONE = '+302311241560';
const PHONE_TEXT = '+30 2311 24.15.60';
const SAMPLES = [
  [7930, 'Στούντιο'], [7903, 'Πώληση'], [7904, 'Ενοικίαση'], [7891, 'Luxury'], [7887, 'Μεζονέτα'],
  [7590, 'Κατόπιν αιτήματος'], [7818, 'Οικόπεδο'], [7902, 'Κατάστημα'], [6291, 'Ξενοδοχείο'],
];
// rewize.com keeps municipalities in the genitive ("Θέρμης"); the title says "στη Θέρμη".
const NOM = {
  'Θεσσαλονίκης': 'Θεσσαλονίκη', 'Αθηνών': 'Αθήνα', 'Θέρμης': 'Θέρμη', 'Καλαμαριάς': 'Καλαμαριά',
  'Θερμαϊκού': 'Θερμαϊκός', 'Πυλαίας-Χορτιάτη': 'Πυλαία-Χορτιάτης', 'Κασσάνδρας': 'Κασσάνδρα', 'Γλυφάδας': 'Γλυφάδα',
  'Νέας Προποντίδας': 'Νέα Προποντίδα', 'Νεάπολης-Συκεών': 'Νεάπολη-Συκιές', 'Κερατσινίου Δραπετσώνας': 'Κερατσίνι-Δραπετσώνα',
  'Αμπελοκήπων-Μενεμένης': 'Αμπελόκηποι-Μενεμένη', 'Σιθωνίας': 'Σιθωνία', 'Κορυδαλλού': 'Κορυδαλλός',
  'Κορδελιου-Ευόσμου': 'Κορδελιό-Εύοσμος', 'Βέροιας': 'Βέροια', 'Παύλου Μέλα': 'Παύλος Μελάς', 'Πολυγύρου': 'Πολύγυρος',
  'Ελληνικού Αργυρούπολης': 'Ελληνικό-Αργυρούπολη', 'Χαλκηδόνας': 'Χαλκηδόνα', 'Ωραιοκάστρου': 'Ωραιόκαστρο',
  'Νέας Σμύρνης': 'Νέα Σμύρνη', 'Αλίμου': 'Άλιμος', 'Αγίου Δημητρίου': 'Άγιος Δημήτριος', 'Περιστερίου': 'Περιστέρι',
  'Νίκαιας Αγίου Ιωάννη Ρέντη': 'Νίκαια-Άγιος Ιωάννης Ρέντης', 'Παιανίας': 'Παιανία', 'Λαγκαδά': 'Λαγκαδάς', 'Δέλτα': 'Δέλτα',
};
const PHONE_FACTS = 5;   // facts shown on a phone before "Περισσότερα στοιχεία"
const PHONE_ROWS = 3;    // nearby places shown on a phone before "Περισσότερα"
const WALK_HIDES = [3, 6, 9];  // hospital, school, airport: rewize.com lists them only by car

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)} €`;
const el = (o) => (o && typeof o === 'object' ? Object.entries(o).find(([k]) => k.endsWith('_el'))?.[1] : o) || '';
const minutes = (hhmm) => { const m = /^(\d+):(\d+)$/.exec(hhmm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const img = (id, file, size) => RWData.photo(id, file, size);  // a photo's address (rw-data.js), size: '800w' etc.
const load = (k, empty) => { try { return JSON.parse(localStorage.getItem(k)) || empty; } catch { return empty; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } RWData.changed(k, v); };
const session = () => window.RWAuth?.session() || load('rw-session', null);

const ICON = {
  sqm: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  floor: '<path d="M3 8l9-5 9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/>',
  bed: '<path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 15h18M6 10V7a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/>',
  bath: '<path d="M4 12h16v2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM6 12V6a2 2 0 0 1 3.5-1.3M8 19l-1 2M16 19l1 2"/>',
  year: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  car: '<path d="M5 17h14M6 17V9a2 2 0 0 1 2-2h5l4 4v6M9 7v10"/>',
  lift: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="m10 9 2-2 2 2M10 15l2 2 2-2"/>',
  energy: '<path d="M13 2 4.5 13h5L9 22l8.5-11h-5L13 2z"/>',
  sofa: '<path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 18v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4M3 18h18M6 18v2M18 18v2"/>',
  heat: '<path d="M12 3s5 4.5 5 9a5 5 0 0 1-10 0c0-1.5.6-3 1.5-4.2C9 9.5 10 10.5 10 12a2 2 0 1 0 4 0c0-3-2-6-2-9z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5 12 12l9-4.5M12 12v9"/>',
  plan: '<path d="M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2z"/><path d="M9 3v16M15 5v16"/>',
  land: '<path d="M3 20h18M5 20l4-9 4 5 3-4 3 8"/>',
  road: '<path d="M4 21 9 3M20 21 15 3M12 6v2M12 11v2M12 16v2"/>',
  waves: '<path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  euro: '<path d="M17 5.5A7.5 7.5 0 0 0 7 12a7.5 7.5 0 0 0 10 6.5M4 10h9M4 14h8"/>',
  door: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><circle cx="15" cy="12" r=".8"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  bank: '<rect x="3" y="10" width="18" height="9" rx="1"/><path d="M3 10l9-6 9 6M7 10v9M12 10v9M17 10v9"/>',
  hospital: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  school: '<path d="M22 10 12 5 2 10l10 5 10-5zM6 12v5c0 1 2.7 3 6 3s6-2 6-3v-5"/>',
  cart: '<path d="M3 9h18l-1.5 10.5a2 2 0 0 1-2 1.5h-11a2 2 0 0 1-2-1.5L3 9zM7 9V6a5 5 0 0 1 10 0v3"/>',
  plane: '<path d="M10.5 13.5 3 11l1.5-1.5L10 10l4.5-4.5a1.4 1.4 0 0 1 2 2L12 12l.5 5.5L11 19l-2.5-7.5z"/>',
  pin: '<path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  phone: '<path d="M5 4h3.5l1.5 4.5-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L20 15.5V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z"/>',
  card: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20M6 15h4"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  zap: '<path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7zM8.5 8.5l7 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ICON.check}</svg>`;
const WA = '<svg viewBox="0 0 24 24" aria-hidden="true" class="fill"><path d="M12 2a10 10 0 0 0-8.6 15l-1.4 5 5.1-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
const VIBER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-5 0-8 2.3-8 7.5 0 3 1 5 3 6.2V21l3-2.6c.7.1 1.3.1 2 .1 5 0 8-2.3 8-7.5S17 3 12 3z"/><path d="M9.5 8.5c.3-.4.8-.4 1.1 0l.7 1c.2.3.2.7-.1 1l-.4.4c.4.9 1.1 1.6 2 2l.4-.4c.3-.3.7-.3 1-.1l1 .7c.4.3.4.8 0 1.1l-.5.5c-.6.6-1.6.6-2.6 0a8 8 0 0 1-3.1-3.1c-.6-1-.6-2 0-2.6z"/></svg>';
const DIST = { 2: 'bank', 3: 'hospital', 4: 'car', 5: 'pill', 6: 'school', 7: 'cart', 9: 'plane', 10: 'clock' };

let P, D, pd, md, demoFavs = [];
let near = 'walk';

// ---------- What kind of page this is ----------

const kind = () => {
  if (D.hotel_data && !Array.isArray(D.hotel_data)) return 'hotel';
  const cat = pd.property_category?.property_category_en;
  return cat === 'Land' ? 'land' : cat === 'Professional' ? 'pro' : 'res';
};
const isRent = () => Number(pd.sale_or_rent) === 2;
const typeName = () => pd.property_subcategory?.property_subcategory_el || 'Ακίνητο';
const muniName = () => el(pd.municipality);
const prefName = () => el(pd.prefecture);
const placeName = () => NOM[muniName()] || prefName() || muniName();
const title = () => `${typeName()} ${num(md.sq_meters)} τ.μ.`;
const pageUrl = () => (RWI18n.lang === 'en' ? `https://rewize.com/en/property/${pd.id}` : `https://rewize.com/akinito/${pd.id}`);
const price = () => Number(pd.public_price) || 0;
const ask = () => !!Number(pd.upon_request) || !price();
const perSqm = () => (!ask() && md.sq_meters ? price() / md.sq_meters : null);

// "στη Θεσσαλονίκη", "στην Καλαμαριά", "στο Ελληνικό-Αργυρούπολη", "στον Θερμαϊκό"
function inPlace(p) {
  const first = p.split(/[- ]/)[0];
  if (/[οόιί]$/.test(first)) return `στο ${p}`;
  if (/[ςσ]$/.test(first)) return `στον ${p.replace(/([ηήαάοό])ς(?=$|[- ])/g, '$1')}`;
  return `${/^([αάεέηήιίοόυύωώκπτξψ]|γκ|μπ|ντ)/i.test(p) ? 'στην' : 'στη'} ${p}`;
}
// The neighbourhood: what people search for ("διαμέρισμα Νέα Ελβετία"), named with its city where the name alone
// is not enough: "Νέα Ελβετία Θεσσαλονίκης", "Καραμπουρνάκι Καλαμαριάς", "Νικήτη Χαλκιδικής"; alone where it is the
// municipality or already says the city ("Θέρμη", "Κέντρο Θεσσαλονίκης"). No neighbourhood: the municipality, as before.
// (docs/SEO-AUDIT-2026-12.md O5. The snapshot copies it from the catalogue; rewize.com's server must give it.)
const PREF_GEN = {
  'Θεσσαλονίκη': 'Θεσσαλονίκης', 'Αθήνα': 'Αθήνας', 'Χαλκιδική': 'Χαλκιδικής', 'Εύβοια': 'Εύβοιας', 'Κορινθία': 'Κορινθίας',
  'Πέλλα': 'Πέλλας', 'Αχαία': 'Αχαΐας', 'Αργολίδα': 'Αργολίδας', 'Καβάλα': 'Καβάλας', 'Ξάνθη': 'Ξάνθης', 'Λάρισα': 'Λάρισας',
  'Μαγνησία': 'Μαγνησίας', 'Κοζάνη': 'Κοζάνης', 'Καστοριά': 'Καστοριάς', 'Πιερία': 'Πιερίας',
};
const hood = () => String(P.area || '').trim();
function hoodPlace() {
  const h = hood(), m = muniName(), pref = prefName();
  if (!h) return placeName();
  const n = (x) => RWSearch.norm(x);
  if (n(m).includes(n(h).slice(0, 5)) || n(h).includes(n(placeName()).slice(0, 6))) return h;
  const q = /Θεσσαλονίκη|Αθήνα|Πειραι|Αττικ/.test(pref) && NOM[m] && m !== 'Αθηνών' ? m : PREF_GEN[pref];
  return q ? `${h} ${q}` : h;
}
const sale = () => (isRent() ? 'προς ενοικίαση' : 'προς πώληση');
const headline = () => `${typeName()}${md.sq_meters ? ` ${num(md.sq_meters)} τ.μ.` : ''} ${sale()} ${inPlace(hoodPlace())}`;
const whereLine = () => [hood(), placeName(), prefName()].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');

function energy() {
  const m = /^([A-ZΑ-Ω]\+{0,2})\s*Κλάση/u.exec(el(md.energy_class).trim());
  if (!m) return null;
  const c = m[1][0];
  const tone = 'AΑ'.includes(c) ? 'a' : 'BΒ'.includes(c) ? 'b' : 'CΓ'.includes(c) ? 'c' : 'DΔ'.includes(c) ? 'd' : 'e';
  return { cls: m[1], tone };
}
const floorText = (f) => (f == null || f === '' || Number(f) === 0 ? 'Ισόγειο' : Number(f) < 0 ? 'Υπόγειο' : `${f}ος όροφος`);
const yes = (v) => (Number(v) ? 'Ναι' : 'Όχι');

// [icon, label, value, html?] in rewize.com's order for each kind of property.
function facts() {
  const e = energy();
  const en = e ? ['energy', 'Ενεργειακή κλάση', `<span class="pp-en pp-en--${e.tone}">${esc(e.cls)}</span>`, true] : null;
  const sqm = ['sqm', 'Εμβαδόν', `${num(md.sq_meters)} τ.μ.`];
  const year = ['year', 'Έτος', md.construction_year];
  const k = kind();
  let list;
  if (k === 'land') {
    list = [sqm, ['euro', 'Τιμή ανά τ.μ.', perSqm() ? euro(Math.round(perSqm())) : null],
      ['compass', 'Προσανατολισμός', el(md.orientation)], ['plan', 'Αρτιότητα', el(md.buildable)], ['plan', 'Σχέδιο πόλης', el(md.plan)],
      ['road', 'Πρόσβαση', el(md.road_accessibility_type)], ['waves', 'Θάλασσα', el(md.sea_accessibility_type)],
      ['check', 'Ρεύμα', yes(md.electricity)], ['check', 'Νερό', yes(md.water)], ['check', 'Γεώτρηση', yes(md.drilling)]];
  } else if (k === 'hotel') {
    const h = D.hotel_data;
    list = [sqm, ['door', 'Δωμάτια', h.rooms], ['star', 'Αστέρια', h.stars ? `${h.stars} ★` : null], year,
      ['car', 'Πάρκινγκ', yes(md.parking)], ['check', 'Κατάσταση', el(md.condition_type)], ['bed', 'Κρεβάτια', h.beds],
      en, ['lift', 'Ασανσέρ', yes(md.elevator)]];
  } else if (k === 'pro') {
    list = [sqm, ['floor', 'Όροφος', floorText(md.floor)], year, ['car', 'Θέσεις πάρκινγκ', yes(md.parking)],
      ['lift', 'Ασανσέρ', yes(md.elevator)], ['check', 'Κατάσταση', el(md.condition_type)], ['plan', 'Σχέδιο', el(md.plan_type)],
      ['heat', 'Θέρμανση', el(md.heating_source)], en];
  } else {
    const land = Number(md.land_usage) > 0 && Number(md.land_usage) !== Number(md.sq_meters) ? `${num(Math.round(md.land_usage))} τ.μ.` : null;
    list = [sqm, ['floor', 'Όροφος', floorText(md.floor)], ['bed', 'Υπνοδωμάτια', md.bedrooms || 0],
      isRent() ? ['sofa', 'Επιπλωμένο', yes(md.current_furnished)] : year,
      ['car', 'Πάρκινγκ', yes(md.parking)], ['bath', 'Μπάνια', md.bathrooms || null], ['lift', 'Ασανσέρ', yes(md.elevator)],
      ['car', 'Γκαράζ / στάθμευση', yes(md.garage_parking)], ['check', 'Κατάσταση', el(md.condition_type)],
      ['check', 'Κατάσταση παράδοσης', el(md.delivery_status)], ['heat', 'Θέρμανση', el(md.heating_facility)],
      ['drop', 'Αποχέτευση', el(md.sewage)], ['land', 'Αποκλειστική χρήση γης', land],
      ['floor', 'Όροφοι κτιρίου', md.total_building_levels], en, isRent() ? year : null];
  }
  return list.filter((f) => f && f[2] != null && f[2] !== '');
}

// ---------- Saved (the heart) and the price alert (the bell) ----------

function isSaved() {
  const fav = load('rw-favourites', {});
  if ((fav.added || []).some((f) => f.id === pd.id)) return true;
  const s = session();
  return !!s && !s.fresh && demoFavs.includes(pd.id) && !(fav.removed || []).includes(pd.id);
}

function setSaved(on) {
  const fav = load('rw-favourites', {});
  fav.added = (fav.added || []).filter((f) => f.id !== pd.id);
  fav.removed = (fav.removed || []).filter((x) => x !== pd.id);
  if (on) fav.added.unshift({ id: pd.id, saved: new Date().toISOString().slice(0, 10), savedPrice: ask() ? null : price() });
  else fav.removed.push(pd.id);
  store('rw-favourites', fav);
  paintSaved();
  toast(on ? 'Αποθηκεύτηκε στα αγαπημένα σου.' : 'Αφαιρέθηκε από τα αγαπημένα σου.', on ? ['favorites.html', 'Αγαπημένα'] : null);
}

const hasAlert = () => load('rw-alerts', []).includes(pd.id);
function setAlert(on) {
  store('rw-alerts', [...load('rw-alerts', []).filter((x) => x !== pd.id), ...(on ? [pd.id] : [])]);
  paintSaved();
  toast(on ? 'Θα σε ειδοποιήσουμε αν αλλάξει η τιμή.' : 'Η ειδοποίηση τιμής σταμάτησε.');
}

// Signed out, both ask for an account first, then do what was asked.
function needAccount(reason, then) {
  if (session()) { then(); return; }
  window.RWAuth?.open({ reason, onDone: () => { then(); signedIn(); } });
}
const toggleSave = () => needAccount('για να κρατήσεις το ακίνητο στα αγαπημένα σου', () => setSaved(!isSaved()));
const toggleAlert = () => needAccount('για να σε ειδοποιήσουμε αν αλλάξει η τιμή', () => setAlert(!hasAlert()));

function paintSaved() {
  const on = isSaved();
  document.querySelectorAll('[data-save]').forEach((b) => {
    b.setAttribute('aria-pressed', String(on));
    const t = b.querySelector('[data-save-text]');
    if (t) t.textContent = on ? 'Στα αγαπημένα σου' : 'Αποθήκευση';
  });
  document.querySelectorAll('[data-alert]').forEach((b) => b.setAttribute('aria-pressed', String(hasAlert())));
  appBar();
}

// In the iOS app the page's bars are native (RWApp.bar, i18n.js): the contact actions above the app's tabs,
// share, price alert and heart on the photo. They press the site's own controls, hidden there (app.css).
function appBar() {
  if (!window.RWApp?.on) return;
  const press = (sel) => () => document.querySelector(sel)?.click();
  const saved = isSaved();
  const alert = hasAlert();
  RWApp.bar({
    bottom: [
      { id: 'contact', label: 'Επικοινώνησε μαζί μας', short: 'Επικοινώνησε', kind: 'primary', run: press('.pp-bar__cta') },
      { id: 'call', label: 'Κλήση', icon: 'phone.fill', kind: 'icon', run: press('.pp-bar a[href^="tel:"]') },
      { id: 'whatsapp', label: 'WhatsApp', icon: 'WhatsApp', kind: 'icon', run: press('.pp-bar a[aria-label="WhatsApp"]') },
    ],
    top: [
      { id: 'share', label: 'Κοινοποίηση', icon: 'square.and.arrow.up', kind: 'icon', share: pageUrl(), shareTitle: `${title()}, ${placeName()}` },
      { id: 'alert', label: 'Ειδοποίηση αν αλλάξει η τιμή', icon: alert ? 'bell.fill' : 'bell', kind: 'icon', on: alert, run: press('.pp-tools [data-alert]') },
      { id: 'save', label: 'Αποθήκευση στα αγαπημένα', icon: saved ? 'heart.fill' : 'heart', kind: 'icon', on: saved, run: press('.pp-tools [data-save]') },
    ],
  });
}

function toast(text, link) {
  let t = $('pp-toast');
  if (!t) { t = document.createElement('div'); t.id = 'pp-toast'; t.className = 'pp-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = `<span>${esc(text)}</span>${link ? `<a href="${link[0]}">${esc(link[1])}</a>` : ''}`;
  t.hidden = false;
  t.style.transform = '';
  clearTimeout(t.timer);
  t.timer = setTimeout(() => { t.hidden = true; }, 5000);
  // Right after signing in, auth.js shows its own toast in the same spot: this one goes above it.
  setTimeout(() => {
    const au = document.querySelector('.au-toast:not([hidden])');
    if (au) t.style.transform = `translate(-50%, -${au.offsetHeight + 12}px)`;
  });
}

async function share() {
  const data = { title: `${title()}, ${placeName()}`, url: pageUrl() };
  if (navigator.share) { try { await navigator.share(data); } catch { /* closed */ } return; }
  try { await navigator.clipboard.writeText(data.url); toast('Ο σύνδεσμος αντιγράφηκε.'); } catch { toast(data.url); }
}

// ---------- Sections ----------

function paintDemo() {
  if (!$('pp-demo')) return;  // with a backend (RWData.live) there is no demo note
  const nav = document.createElement('nav');
  nav.className = 'pp-switch';
  nav.setAttribute('aria-label', 'Δες άλλο ακίνητο');
  nav.innerHTML = '<span>Δες άλλο ακίνητο</span>' + SAMPLES.map(([id, label]) => `<a href="?id=${id}"${id === pd.id ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  $('pp-demo').appendChild(nav);
}

function listHref() {
  const f = { ...RWSearch.empty(isRent() ? 'rent' : 'sale'), cat: { res: 'res', land: 'land' }[kind()] || 'pro' };
  return `list.html?${RWSearch.toParams(f)}`;
}

// Αρχική › Ακίνητα › the city's search page (/akinita/<kind>/<city>, where there is one) › this listing.
// The same trail is the page's BreadcrumbList (writeMeta).
const SEARCH_PLACE = { 'Θεσσαλονίκη': 'thessaloniki', 'Αθήνα': 'athina', 'Χαλκιδική': 'chalkidiki' };
function searchCrumb() {
  const p = SEARCH_PLACE[prefName()];
  const k = kind() === 'res' ? (isRent() ? 'enoikiasi' : 'polisi')
    : !isRent() && prefName() === 'Θεσσαλονίκη' ? { land: 'oikopeda', pro: 'epaggelmatika' }[kind()] : null;
  return p && k ? [`seo.html?k=${k}&p=${p}`, prefName()] : null;
}
function paintBack() {
  const sc = searchCrumb();
  $('pp-crumbs').innerHTML = `<li><a href="mix.html">Αρχική</a></li><li><a href="list.html">Ακίνητα</a></li>${
    sc ? `<li><a href="${sc[0]}">${esc(sc[1])}</a></li>` : ''}<li><span aria-current="page">${esc(title())}</span></li>`;
}

function paintGallery() {
  const ims = D.property_images;
  const tags = [
    D.isPropertySold ? '<span class="pp-tag pp-tag--sold">Πωλήθηκε</span>' : `<span class="pp-tag">${isRent() ? 'Ενοικιάζεται' : 'Πωλείται'}</span>`,
    Number(pd.lux_prop) ? '<span class="pp-tag pp-tag--lux">Πολυτελές</span>' : '',
  ].join('');
  const tile = (im, i) => `<button type="button" class="pp-ph" data-photo="${i}" aria-label="Φωτογραφία ${i + 1} από ${ims.length}">
      <img width="800" height="600" src="${img(pd.id, im.file, '800w')}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>
      ${i === 4 && ims.length > 5 ? `<span class="pp-ph__more">+${ims.length - 5} φωτογραφίες</span>` : ''}</button>`;
  $('pp-gallery').innerHTML = `<div class="pp-photos${ims.length < 5 ? ' pp-photos--few' : ''}" id="pp-photos">${ims.map(tile).join('')}</div>
    <a class="pp-round pp-round--back" href="${listHref()}" aria-label="Λίστα ακινήτων">${icon('left')}</a>
    <div class="pp-tags">${tags}</div>
    <div class="pp-tools">
      <button type="button" class="pp-round" id="pp-share" aria-label="Κοινοποίηση">${icon('share')}</button>
      <button type="button" class="pp-round pp-bell" data-alert aria-pressed="false" aria-label="Ειδοποίηση αν αλλάξει η τιμή">${icon('bell')}</button>
      <button type="button" class="pp-round pp-heart" data-save aria-pressed="false" aria-label="Αποθήκευση στα αγαπημένα">${icon('heart')}</button>
    </div>
    <span class="pp-count" id="pp-count" aria-hidden="true">1 / ${ims.length}</span>`;
  const strip = $('pp-photos');
  strip.addEventListener('scroll', () => {
    const i = Math.round(strip.scrollLeft / strip.clientWidth);
    $('pp-count').textContent = `${i + 1} / ${ims.length}`;
  }, { passive: true });
  $('pp-share').addEventListener('click', share);
}

// Signed out: what an account unlocks, under the photos.
function paintJoin() {
  const box = $('pp-join');
  box.hidden = !!session();
  box.innerHTML = `<span class="pp-join__icon">${icon('pin')}</span>
    <p>Κάνε εγγραφή για να δεις την ακριβή περιοχή του ακινήτου και να ξεκλειδώσεις περισσότερες επιλογές</p>
    <button type="button" class="btn" id="pp-join-btn">Εγγραφή</button>`;
  $('pp-join-btn').onclick = () => window.RWAuth?.open({ reason: 'για να δεις την ακριβή περιοχή του ακινήτου', onDone: signedIn });
}

// Signed out: what an account gives, after the map (the homepage's #join block, compact; mix.css .joinb).
const JOINB = [
  ['<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>', 'Ειδοποιήσεις για νέα ακίνητα', 'Αποθήκευσε μια αναζήτηση και μάθε μόλις μπει ακίνητο που σου ταιριάζει.'],
  ['<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>', 'Αγαπημένα και σύγκριση', 'Κράτα τα ακίνητα που σου άρεσαν και σύγκρινέ τα δίπλα-δίπλα.'],
  ['<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>', 'Ειδοποίηση για αλλαγή τιμής', 'Μάθε αμέσως όταν αλλάζει η τιμή σε ακίνητο που αποθήκευσες.'],
  ['<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', 'Η ακριβής περιοχή', 'Δες στον χάρτη πού βρίσκεται το ακίνητο, όχι μόνο κατά προσέγγιση.'],
];
function paintJoinBenefits() {
  const sec = $('pp-joinb-sec');
  sec.hidden = !!session();
  if (sec.hidden) { sec.innerHTML = ''; return; }
  sec.innerHTML = `<div class="joinb joinb--compact"><div class="joinb__box">
    <div class="joinb__copy">
      <p class="joinb__eyebrow">Δωρεάν λογαριασμός</p>
      <h2 id="pp-joinb-title">Με λογαριασμό, <span class="soft">βρίσκεις σπίτι πιο γρήγορα</span></h2>
      <p class="joinb__lead">Η εγγραφή παίρνει ένα λεπτό: email, κινητό και ένας κωδικός με SMS. Ό,τι κρατάς σε περιμένει σε κάθε συσκευή.</p>
      <div class="joinb__acts"><button type="button" class="btn" id="pp-joinb-btn">Δημιούργησε λογαριασμό</button></div>
    </div>
    <ul class="joinb__list">${JOINB.map(([d, t, x]) => `<li><span class="joinb__icon"><svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg></span><b>${t}</b><span>${x}</span></li>`).join('')}</ul>
  </div></div>`;
  $('pp-joinb-btn').onclick = () => window.RWAuth?.open({ reason: 'για να κρατάς αναζητήσεις, αγαπημένα και ειδοποιήσεις', onDone: signedIn });
}

function paintHead() {
  $('pp-head').innerHTML = `<p class="pp-id">#ID ${pd.id}</p>
    <h1>${esc(headline())}</h1>
    <p class="pp-where">${esc(whereLine())}</p>
    <div class="pp-head__price">${priceHtml()}</div>`;
}

function priceHtml() {
  if (ask()) return '<b class="pp-price pp-price--ask">Τιμή κατόπιν ζήτησης</b>';
  const per = perSqm();
  return `<b class="pp-price">${euro(price())}${isRent() ? '<small> /μήνα</small>' : ''}</b>${per ? `<span class="pp-per">${num(Math.round(per))} €/τ.μ.${isRent() ? '/μήνα' : ''}</span>` : ''}${dropHtml()}`;
}

// Black Friday: a property whose owner lowered the price (data/black-friday.json) says so under the price:
// «Μειώθηκε από 475.000 € στις 5 Νοε» (without the day when the data say dates: false). Fetched once; no file, no line.
let bfDrop = null;
let bfDated = true;
const SHORT_MONTHS = ['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μαΐ', 'Ιουν', 'Ιουλ', 'Αυγ', 'Σεπ', 'Οκτ', 'Νοε', 'Δεκ'];
function dropHtml() {
  if (!bfDrop) return '';
  const last = [...bfDrop.changes].reverse().find((c) => c.to < c.from) || bfDrop.changes.at(-1);
  const [, m, d] = last.date.split('-').map(Number);
  return `<span class="pp-drop">Μειώθηκε από <s>${euro(bfDrop.was)}${isRent() ? '/μήνα' : ''}</s>${bfDated ? ` στις ${d} ${SHORT_MONTHS[m - 1]}` : ''}</span>`;
}
function loadDrop() {
  fetch('data/black-friday.json').then((r) => (r.ok ? r.json() : null)).then((bf) => {
    bfDrop = bf?.items.find((o) => o.id === pd.id) || null;
    bfDated = bf?.dates !== false;
    if (bfDrop) document.querySelectorAll('.pp-head__price, .pp-box__price').forEach((el) => { el.innerHTML = priceHtml(); });
  }).catch(() => { /* no Black Friday data: no line */ });
}

function paintFacts() {
  const list = facts();
  $('pp-facts').innerHTML = list.map(([k, label, value, html], i) => `<div${i >= PHONE_FACTS ? ' data-extra' : ''}>
      <span class="pp-facts__icon">${icon(k)}</span><dt>${esc(label)}</dt><dd>${html ? value : esc(value)}</dd></div>`).join('');
  const more = $('pp-facts-more');
  more.hidden = list.length <= PHONE_FACTS;
  more.onclick = () => { $('pp-facts').classList.add('is-open'); more.hidden = true; };
}

function paintDesc() {
  const text = (RWI18n.pick(pd, 'desc') || '').replace(/\r/g, '').trim();
  if (!text) return;
  $('pp-desc-sec').hidden = false;
  $('pp-desc').innerHTML = text.split(/\n\s*\n|\n/).map((s) => s.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');
}

function paintFinance() {
  if (isRent() || D.isPropertySold || kind() === 'land') return;
  $('pp-fin-sec').hidden = false;
  $('pp-fin-sec').innerHTML = `<button type="button" class="pp-fin" data-contact="financing">
      <span class="pp-fin__icon">${icon('card')}</span>
      <span><b>Δυνατότητες χρηματοδότησης</b><small>Δες εκτιμώμενα επιτόκια στεγαστικού για αυτό το ακίνητο</small>
      <em>powered by <span class="pp-easy">ea<b>S</b>iness</span> by Aambience</em></span>${icon('right')}</button>`;
}

function paintFeatures() {
  const ft = D.propertyAllFetures || [];
  if (!ft.length) return;
  $('pp-feat-sec').hidden = false;
  $('pp-feat-sec').innerHTML = `<h2 id="pp-feat-title">Χαρακτηριστικά <span class="soft">ακινήτου</span></h2>
    <ul class="pp-feat">${ft.map((f) => `<li>${icon('check')}${esc(f.extra_el)}</li>`).join('')}</ul>`;
}

function paintLevels() {
  const lv = D.levels_data || [];
  if (lv.length < 2) return;
  const chip = (n, one, many) => (Number(n) ? `<li><b>${num(n)}</b> ${Number(n) === 1 ? one : many}</li>` : '');
  $('pp-levels-sec').hidden = false;
  $('pp-levels-sec').innerHTML = `<h2 id="pp-levels-title">Χώροι ανά <span class="soft">επίπεδο</span></h2>
    <div class="pp-levels">${lv.map((l) => `<div class="pp-level"><div class="pp-level__head"><b>${esc(l.message_el)}</b>${l.level_sqm ? `<span>${num(l.level_sqm)} τ.μ.</span>` : ''}</div>
      <ul>${chip(l.living_rooms, 'σαλόνι', 'σαλόνια')}${chip(l.rooms, 'υπνοδωμάτιο', 'υπνοδωμάτια')}${chip(l.bathrooms, 'μπάνιο', 'μπάνια')}${chip(l.wc, 'WC', 'WC')}${chip(l.en_suits, 'en suite', 'en suite')}</ul></div>`).join('')}</div>`;
}

function paintHotel() {
  if (kind() !== 'hotel') return;
  const h = D.hotel_data;
  const rows = [['Δωμάτια', h.rooms], ['Κρεβάτια', h.beds], ['Δίκλινα', h.dbl], ['Τρίκλινα', h.trp], ['Τετράκλινα', h.quad], ['Σουίτες', h.suite || 0], ['Στούντιο', h.studios || 0]]
    .filter(([, n], i) => i >= 5 || Number(n));
  $('pp-hotel-sec').hidden = false;
  $('pp-hotel-sec').innerHTML = `<h2 id="pp-hotel-title">Στοιχεία <span class="soft">ξενοδοχείου</span></h2>
    ${h.name ? `<p class="pp-hotel__name">${esc(h.name)}${h.stars ? ` · ${'★'.repeat(h.stars)}` : ''}</p>` : ''}
    <ul class="pp-chips">${rows.map(([t, n]) => `<li><b>${num(n)}</b> ${t}</li>`).join('')}</ul>`;
}

function paintNear() {
  const rows = (D.extra_distances || []).map((d) => ({ type: d.extraMap_type_id, name: d.extra_map_el, icon: DIST[d.extraMap_type_id], walk: [d.walk_klm, d.walk_time], drive: [d.drive_klm, d.drive_time] }));
  const sea = pd.walk_klm || {};
  if (Number(sea.walk_klm) > 0) rows.push({ name: 'Θάλασσα', icon: 'waves', walk: [(sea.walk_klm / 1000).toFixed(1), sea.walk_time], drive: [(sea.drive_klm / 1000).toFixed(1), sea.drive_time] });
  if (!rows.length) return;
  const sec = $('pp-near-sec');
  sec.hidden = false;
  let open = false;
  const draw = () => {
    const list = rows.filter((r) => parseFloat(r[near][0]) > 0 && !(near === 'walk' && WALK_HIDES.includes(r.type)))
      .sort((a, b) => parseFloat(a[near][0]) - parseFloat(b[near][0]));
    sec.innerHTML = `<h2 id="pp-near-title">Τι υπάρχει <span class="soft">κοντά</span></h2>
      <div class="pp-seg" role="group" aria-label="Απόσταση">
        <button type="button" data-near="walk" aria-pressed="${near === 'walk'}">Περπάτημα</button>
        <button type="button" data-near="drive" aria-pressed="${near === 'drive'}">Οδήγηση</button></div>
      <ul class="pp-near${open ? ' is-open' : ''}">${list.map((r, i) => {
        const m = minutes(r[near][1]);
        return `<li${i >= PHONE_ROWS ? ' data-extra' : ''}><span class="pp-near__icon">${icon(r.icon)}</span><b>${esc(r.name)}</b>
          <span>${String(r[near][0]).replace('.', ',')} χλμ${m != null ? ` / ${m ? m : '<1'} λεπ` : ''}</span></li>`;
      }).join('')}</ul>
      ${list.length > PHONE_ROWS && !open ? `<button class="pp-more pp-more--phone" type="button" id="pp-near-more">Περισσότερα ${icon('down')}</button>` : ''}`;
    sec.querySelectorAll('[data-near]').forEach((b) => b.addEventListener('click', () => { near = b.dataset.near; draw(); }));
    if ($('pp-near-more')) $('pp-near-more').onclick = () => { open = true; draw(); };
  };
  draw();
}

// The map: the municipalities basemap (no tiles), the listing's spot as an approximate circle.
// Signed in, the circle tightens: the exact area is what an account gives.
let map;
function paintMap() {
  const loc = D.location || {};
  const signed = !!session();
  const sec = $('pp-map-sec');
  sec.innerHTML = `<h2 id="pp-map-title">Περιοχή</h2>
    <div class="pp-map"><div id="pp-map" role="img" aria-label="Χάρτης: η περιοχή του ακινήτου, κατά προσέγγιση"></div></div>
    ${signed ? '' : `<button type="button" class="btn pp-wide pp-unlock" id="pp-unlock">Πλήρης πρόσβαση ${icon('lock')}</button>`}
    <p class="pp-map__note">${signed ? 'Ο κύκλος δείχνει την περιοχή του ακινήτου. Τη διεύθυνση τη δίνει ο σύμβουλος.' : '*Η τοποθεσία στον χάρτη είναι κατά προσέγγιση.'}</p>
    <div class="pp-ask"><p><b>Θέλεις περισσότερες λεπτομέρειες για την περιοχή;</b><span>Άφησε τα στοιχεία σου και θα επανέλθουμε με περισσότερες πληροφορίες.</span></p>
      <button type="button" class="btn btn--ghost" data-contact="location_info">Πληροφορίες περιοχής</button></div>`;
  if ($('pp-unlock')) $('pp-unlock').onclick = () => window.RWAuth?.open({ reason: 'για να δεις την ακριβή περιοχή του ακινήτου', onDone: signedIn });
  if (!window.L || loc.lat == null) return;
  const at = [Number(loc.lat), Number(loc.lng)];
  if (map) map.remove();
  map = L.map('pp-map', { zoomControl: false, attributionControl: false, scrollWheelZoom: false, zoomSnap: 0.5, maxZoom: 16 }).setView(at, signed ? 14 : 13);
  L.control.zoom({ position: 'topleft' }).addTo(map);
  fetch('data/basemap.json').then((r) => r.json()).then((geo) => {
    L.geoJSON(geo, {
      interactive: false,
      style: (f) => (f.properties.name === muniName()
        ? { color: '#25767C', weight: 1.4, fillColor: '#E9F1F2', fillOpacity: 1 }
        : { color: '#D9D5CB', weight: 0.8, fillColor: '#FBFAF7', fillOpacity: 1 }),
    }).addTo(map);
    L.circle(at, { radius: signed ? 220 : 650, color: '#25767C', weight: 2, fillColor: '#25767C', fillOpacity: 0.18 }).addTo(map);
    L.marker(at, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'pp-maplabel', html: esc(placeName()), iconSize: null }) }).addTo(map);
  }).catch(() => {});
}

// ---------- Side: price, agent, save ----------

function agent() {
  const a = D.agent || {};
  const name = [a.surname, a.name].filter(Boolean).join(' ') || 'ReWize';
  return {
    name, count: P.agentPropertiesCount, office: !!a.group_id,
    // An office's logo is under groups/<group_id>, a single agent's photo under users/<id> (rw-data.js).
    photo: RWData.agentPhoto(a),
    initials: name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
  };
}
// The message WhatsApp opens with, in the page's language (a link: i18n.js can't reach it).
const waText = () => (RWI18n.lang === 'en'
  ? `Hello, I'm interested in property #${pd.id} (${RWI18n.t(title())}, ${RWI18n.t(placeName())}). ${pageUrl()}`
  : `Γεια σας, ενδιαφέρομαι για το ακίνητο #${pd.id} (${title()}, ${placeName()}). ${pageUrl()}`);
const waHref = () => `https://wa.me/${PHONE.slice(1)}?text=${encodeURIComponent(waText())}`;
const avatar = (a, cls) => `<span class="${cls}${a.office ? ' is-logo' : ''}">${a.photo ? `<img width="200" height="200" src="${a.photo}" alt="" onerror="this.remove()">` : ''}<i>${esc(a.initials)}</i></span>`;

function paintSide() {
  const a = agent();
  const s = session();
  const saves = Number(D.saves_for_this_property?.saves) || 0;
  $('pp-side').innerHTML = `<div class="pp-side__in">
    <div class="pp-box pp-box--price">
      <p class="eyebrow">Τιμή</p>
      <div class="pp-box__price">${priceHtml()}</div>
      ${saves ? `<p class="pp-saves">${icon('heart')}${num(saves)} το αποθήκευσαν</p>` : ''}
    </div>
    <div class="pp-box pp-agent">
      <div class="pp-agent__who">${avatar(a, 'pp-avatar')}<div><b>${esc(a.name)}</b><span class="eyebrow">Σύμβουλος ακινήτων</span></div></div>
      ${a.count ? `<p class="pp-agent__count"><span class="eyebrow">Ακίνητα</span><b>${num(a.count)}</b></p>` : ''}
      <button type="button" class="btn pp-wide" data-contact="${isRent() ? 'rent_interest' : 'sale_interest'}">${icon('mail')}Αποστολή μηνύματος</button>
      <a class="btn btn--ghost pp-wide" href="tel:${PHONE}">${icon('phone')}${PHONE_TEXT}</a>
      <div class="pp-agent__apps">
        <a class="pp-app pp-app--wa" href="${waHref()}" target="_blank" rel="noopener">${WA}WhatsApp</a>
        <a class="pp-app pp-app--viber" href="viber://chat?number=%2B${PHONE.slice(1)}">${VIBER}Viber</a>
      </div>
    </div>
    <div class="pp-box pp-save">
      <span class="pp-save__icon">${icon('zap')}</span>
      <p class="pp-save__title">Αποθήκευσε το ακίνητο</p>
      <p class="pp-save__text">${s ? 'Στα αγαπημένα σου, με ειδοποίηση αν αλλάξει η τιμή.' : 'Δωρεάν λογαριασμός: αγαπημένα, στατιστικά και ειδοποιήσεις τιμών'}</p>
      ${s ? `<button type="button" class="pp-save__btn" data-save aria-pressed="false">${icon('heart')}<span data-save-text>Αποθήκευση</span></button>`
        : '<button type="button" class="pp-save__btn" id="pp-save-join">Εγγραφή</button>'}
    </div>
  </div>`;
  if ($('pp-save-join')) $('pp-save-join').onclick = toggleSave;
  $('pp-bar').innerHTML = `<button type="button" class="pp-bar__cta" data-contact="${isRent() ? 'rent_interest' : 'sale_interest'}">Επικοινώνησε μαζί μας</button>
    <a class="pp-bar__icon" href="tel:${PHONE}" aria-label="Κλήση">${icon('phone')}</a>
    <a class="pp-bar__icon" href="${waHref()}" target="_blank" rel="noopener" aria-label="WhatsApp">${WA}</a>`;
  paintSaved();
}

// After a sign-in from this page: everything an account changes.
function signedIn() { paintJoin(); paintJoinBenefits(); paintSide(); paintMap(); paintSaved(); }

// ---------- Contact: one dialog, with the reason it was opened ----------

const INTENT = {
  sale_interest: ['Αποστολή μηνύματος', () => `Γεια σας, ενδιαφέρομαι για το ακίνητο #${pd.id} (${title()}, ${placeName()}). Θα ήθελα περισσότερες πληροφορίες και, αν γίνεται, μια επίσκεψη.`],
  rent_interest: ['Αποστολή μηνύματος', () => `Γεια σας, ενδιαφέρομαι για την ενοικίαση του ακινήτου #${pd.id} (${title()}, ${placeName()}). Πότε θα μπορούσα να το δω;`],
  missing_details: ['Επικοινώνησε μαζί μας', () => `Έχω μια ερώτηση για το ακίνητο #${pd.id}: `],
  location_info: ['Πληροφορίες περιοχής', () => `Θα ήθελα πληροφορίες για την περιοχή του ακινήτου #${pd.id} (${placeName()}).`],
  financing: ['Δυνατότητες χρηματοδότησης', null],
};

function openContact(intent) {
  const [head, msg] = INTENT[intent] || INTENT.sale_interest;
  const s = session();
  const a = agent();
  const dlg = $('pp-contact');
  const fin = intent === 'financing';
  dlg.innerHTML = `<form method="dialog" class="pp-form" novalidate>
    <button type="button" class="pp-x" data-close aria-label="Κλείσιμο">${icon('close')}</button>
    <div class="pp-form__head">${fin ? `<span class="pp-fin__icon">${icon('card')}</span>` : avatar(a, 'pp-avatar')}
      <div><h2 id="pp-contact-title">${esc(head)}</h2><p>${fin ? `Για το ακίνητο #${pd.id}. Θα σε καλέσει συνεργάτης της easiness.` : `Προς ${esc(a.name)}, για το #${pd.id} · ${esc(title())}`}</p></div></div>
    <input type="hidden" name="property_id" value="${pd.id}"><input type="hidden" name="intent" value="${intent}">
    ${s ? `<p class="pp-form__as">Αποστολή ως <b>${esc(s.name)}</b><span>${esc(s.email)}${s.mobile ? ` · ${esc(s.mobile)}` : ''}</span> <a href="profile.html">Αλλαγή</a></p>` : `
    <div class="pp-form__grid">
      <label class="pp-field"><span>Ονοματεπώνυμο</span><input name="name" autocomplete="name" required><em hidden>Γράψε το όνομά σου.</em></label>
      <label class="pp-field"><span>Κινητό</span><input name="mobile" type="tel" inputmode="tel" autocomplete="tel" placeholder="69…" required><em hidden>Γράψε ένα κινητό, π.χ. 690 123 4567.</em></label>
      <label class="pp-field pp-field--wide"><span>Email</span><input name="email" type="email" autocomplete="email" required><em hidden>Γράψε ένα σωστό email.</em></label>
    </div>`}
    ${fin ? '' : `<label class="pp-field pp-field--wide"><span>Μήνυμα</span><textarea name="message" rows="4">${esc(msg())}</textarea></label>`}
    <button type="submit" class="btn pp-wide pp-send">${fin ? 'Θέλω να με καλέσετε' : 'Αποστολή'}</button>
    <p class="pp-form__fine">${s ? '' : 'Θα χρησιμοποιήσουμε τα στοιχεία σου μόνο για αυτό το αίτημα. '}<a href="legal.html?doc=privacy" target="_blank" rel="noopener">Πολιτική απορρήτου</a></p>
  </form>`;
  const form = dlg.querySelector('form');
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    let ok = true;
    const check = (name, good) => { const f = form.elements[name]; if (!f) return; const bad = !good(f.value.trim()); f.closest('.pp-field').classList.toggle('is-bad', bad); f.nextElementSibling.hidden = !bad; if (bad && ok) { f.focus(); ok = false; } };
    check('name', (v) => v.length > 1);
    check('mobile', (v) => /^(\+?\d[\d\s]{8,})$/.test(v));
    check('email', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
    if (!ok) return;
    const btn = form.querySelector('.pp-send');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Αποστολή…';
    const v = (name) => form.elements[name]?.value.trim();
    const payload = { property_id: pd.id, intent, name: s ? s.name : v('name'), mobile: s ? s.mobile || '' : v('mobile'), email: s ? s.email : v('email'), message: fin ? '' : v('message'), signedIn: !!s };
    const failed = () => {
      btn.disabled = false;
      btn.textContent = label;
      if (!form.querySelector('.pp-form__fail')) btn.insertAdjacentHTML('beforebegin', '<p class="pp-form__fine pp-form__fail" role="alert">Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.</p>');
    };
    RWData.send('property_request', payload).then((r) => {
      if (!r.ok) { failed(); return; }
      form.innerHTML = `<button type="button" class="pp-x" data-close aria-label="Κλείσιμο">${icon('close')}</button>
        <div class="pp-done">${fin ? `<span class="pp-fin__icon">${icon('check')}</span>` : avatar(a, 'pp-avatar pp-avatar--big')}
        <h2 id="pp-contact-title">${fin ? 'Το αίτημά σου στάλθηκε' : 'Το μήνυμά σου στάλθηκε'}</h2>
        <p>${fin ? 'Θα σε καλέσουν για τις δυνατότητες χρηματοδότησης.' : `${esc(a.name)}: συνήθως απαντά μέσα σε 24 ώρες.`} Στο θέμα γράφει <b>[#${pd.id}]</b>, για να ξέρουμε για ποιο ακίνητο μιλάμε.</p>
        ${s ? '<a class="btn btn--ghost" href="me.html">Δες το στην επισκόπησή σου</a>' : '<button type="button" class="btn btn--ghost" data-close>Εντάξει</button>'}
        ${RWData.live ? '' : '<small>Δείγμα: δεν στάλθηκε τίποτα.</small>'}</div>`;
      form.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => dlg.close(); });
    }, failed);
  });
  dlg.showModal();
  (form.querySelector('input:not([type=hidden]), textarea') || form.querySelector('.pp-send')).focus();
}

// ---------- Lightbox ----------

function openPhotos(start) {
  const ims = D.property_images;
  const dlg = $('pp-lightbox');
  dlg.innerHTML = `<div class="pp-lb__bar"><span id="pp-lb-n"></span><button type="button" class="pp-x pp-x--light" data-close aria-label="Κλείσιμο">${icon('close')}</button></div>
    <div class="pp-lb__strip" id="pp-lb-strip">${ims.map((im, i) => `<figure><img width="1920" height="1440" src="${img(pd.id, im.file)}" alt="Φωτογραφία ${i + 1} από ${ims.length}" loading="lazy"></figure>`).join('')}</div>
    <button type="button" class="pp-lb__nav pp-lb__nav--prev" data-step="-1" aria-label="Προηγούμενη">${icon('left')}</button>
    <button type="button" class="pp-lb__nav pp-lb__nav--next" data-step="1" aria-label="Επόμενη">${icon('right')}</button>`;
  const strip = $('pp-lb-strip');
  const at = () => Math.round(strip.scrollLeft / strip.clientWidth);
  const n = () => { $('pp-lb-n').textContent = `${at() + 1} / ${ims.length}`; };
  const go = (i) => strip.scrollTo({ left: Math.max(0, Math.min(ims.length - 1, i)) * strip.clientWidth, behavior: 'smooth' });
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  dlg.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => go(at() + Number(b.dataset.step)); });
  dlg.onkeydown = (e) => { if (e.key === 'ArrowRight') go(at() + 1); if (e.key === 'ArrowLeft') go(at() - 1); };
  strip.addEventListener('scroll', n, { passive: true });
  dlg.showModal();
  strip.scrollLeft = start * strip.clientWidth;
  n();
}

// ---------- Similar (rewize.com's own pick for this listing), see also ----------

// A similar listing's first photo (the share build puts a small copy inside the JSON as `src`).
const simImg = (s) => s.src || (s.images?.[0] ? img(s.id, s.images[0].file, '800w') : '');

function cardHtml(s) {
  const href = SAMPLES.some(([id]) => id === s.id) ? `property.html?id=${s.id}` : `https://rewize.com/akinito/${s.id}`;
  const out = href.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
  const rent = Number(s.sale_or_rent) === 2;
  const p = Number(s.public_price) || 0;
  const per = !rent && p && s.sq_meters ? `<span class="card__ppsqm">${euro(Math.round(p / s.sq_meters))}/τ.μ.</span>` : '';
  const chips = [s.bedrooms > 0 && `${s.bedrooms} ${s.bedrooms === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`, s.bathrooms > 0 && `${s.bathrooms} ${s.bathrooms === 1 ? 'μπάνιο' : 'μπάνια'}`].filter(Boolean);
  return `<a class="card" href="${href}"${out} data-id="${s.id}">
    <div class="card__media"><img width="800" height="600" src="${simImg(s)}" alt="" loading="lazy">${Number(s.lux_prop) ? '<span class="badge">Luxury</span>' : ''}</div>
    <div class="card__price">${p ? esc(euro(p) + (rent ? ' / μήνα' : '')) : 'Τιμή κατόπιν αιτήματος'}${per}</div>
    <div class="card__title">${esc(s.subcategory_el)} ${esc(s.sq_meters)} τ.μ.</div>
    <div class="card__area">${esc(NOM[s.municipality_el] || s.municipality_el)}</div>
    ${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
  </a>`;
}

function paintSimilar() {
  const list = D.similar_properties || [];
  if (!list.length) return;
  const sec = $('pp-similar');
  sec.hidden = false;
  sec.innerHTML = `<div class="pp-sec__head"><h2 id="pp-similar-title">Παρόμοια <span class="soft">ακίνητα</span></h2>
      <div class="pp-similar__nav"><button class="round" type="button" data-rail="-1" aria-label="Προηγούμενα">${icon('left')}</button><button class="round" type="button" data-rail="1" aria-label="Επόμενα">${icon('right')}</button></div></div>
    <div class="rail pp-rail" id="pp-rail">${list.map(cardHtml).join('')}</div>`;
  sec.querySelectorAll('[data-rail]').forEach((b) => b.addEventListener('click', () => {
    const rail = $('pp-rail');
    rail.scrollBy({ left: (rail.querySelector('.card').getBoundingClientRect().width + 16) * Number(b.dataset.rail), behavior: 'smooth' });
  }));
}

function paintAlso() {
  const en = RWI18n.lang === 'en';  // rewize.com has these searches in English too
  const links = (P.seoLinks || []).map((s) => [`https://rewize.com${en && s.en ? s.en : s.el}`, en && s.label.en ? s.label.en : s.label.el]);
  if (!links.length) return;
  const sec = $('pp-also');
  sec.hidden = false;
  sec.innerHTML = `<p class="eyebrow">Δες επίσης</p><ul>${links.map(([h, t]) => `<li><a href="${h}">${esc(t)} ${icon('arrow')}</a></li>`).join('')}</ul>`;
}

// ---------- Page ----------

// The description: the agent's own first sentences (as rewize.com does), then the price, 120–155 characters.
// A text in capitals or too short for that gets the page's own line instead.
function description() {
  const en = RWI18n.lang === 'en';
  const tail = ask() ? (en ? 'Price on request.' : 'Τιμή κατόπιν ζήτησης.') : `${RWI18n.t(euro(price()))}${isRent() ? (en ? ' a month' : ' τον μήνα') : ''}.`;
  const text = String(RWI18n.pick(pd, 'short_desc') || RWI18n.pick(pd, 'desc') || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const caps = (text.match(/\p{Lu}/gu) || []).length > (text.match(/\p{Ll}/gu) || []).length;
  const room = 155 - tail.length - 1;
  // Sentences end at . ! ; before a capital ("τ.μ. στον", "sq. m." are not ends); the first one alone, if longer
  // than the room, is cut at a word.
  const sentences = text.match(/.+?[.!;](?=\s+[\p{Lu}«"]|$)/gu) || [];
  const cut = (x, n) => `${x.trim().slice(0, n).replace(/[\s,;:]+\S*$/, '')}…`;
  let lead = '', i = 0;
  for (; i < sentences.length; i++) {
    const next = `${lead} ${sentences[i].trim()}`.trim();
    if (next.length > room) break;
    lead = next;
  }
  // Short so far: the next sentence too, cut at a word where the room ends.
  if (lead.length < 100 && sentences[i] && room - lead.length > 30) lead = `${lead} ${cut(sentences[i], room - lead.length - 2)}`.trim();
  if (caps || lead.length + tail.length < 110) return `${headline()}. ${ask() ? 'Τιμή κατόπιν ζήτησης' : euro(price())}. Φωτογραφίες, στοιχεία, τι υπάρχει κοντά.`;
  return `${lead} ${tail}`;
}

function writeMeta() {
  // "Διαμέρισμα 52 τ.μ. προς ενοικίαση, Νέα Ελβετία Θεσσαλονίκης, 650 €": the brand goes when it would pass 60.
  const tail = ask() ? '' : `, ${euro(price())}`;
  // Over 60 characters the price goes first (the description has it), then the city ("Νέα Ελβετία", not "Νέα Ελβετία
  // Θεσσαλονίκης"); the H1 keeps both.
  const head = `${title()} ${sale()}, `;
  const tries = [`${head}${hoodPlace()}${tail}`, `${head}${hoodPlace()}`].concat(hood() ? [`${head}${hood()}${tail}`, `${head}${hood()}`] : []);
  const t0 = tries.find((x) => x.length <= 60) || tries[tries.length - 1];
  const t = t0 !== tries[0] || t0.length + 9 > 60 ? t0 : `${t0} | ReWize`;
  document.title = t;
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.content = description();
  // The listing page, its subject the home itself (a place and, through its offer, a product). No coordinates:
  // the site shows each listing at an estimated location only.
  const n = (v) => Number(v) || undefined;
  const type = /Διαμέρισμα|Στούντιο|Γκαρσονιέρα|Ρετιρέ|Loft/i.test(typeName()) ? 'Apartment'
    : /Μονοκατοικία|Μεζονέτα|Βίλα|Κατοικία/i.test(typeName()) ? 'House' : 'Accommodation';
  const text = String(pd.short_desc_el || pd.desc_el || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const images = D.property_images.slice(0, 5).map((im) => img(pd.id, im.file, '800w'));
  const sold = !!D.isPropertySold;
  const ld = document.createElement('script');
  ld.type = 'application/ld+json';
  ld.textContent = JSON.stringify([{
    '@context': 'https://schema.org', '@type': 'RealEstateListing', name: t, url: pageUrl(), image: images,
    datePosted: (pd.created_at || '').slice(0, 10) || undefined, dateModified: (pd.updated_at || '').slice(0, 10) || undefined,
    inLanguage: RWI18n.lang === 'en' ? 'en' : 'el',
    mainEntity: {
      '@type': [type, 'Product'], name: headline(), description: text.slice(0, 500) || undefined, image: images, category: typeName(),
      floorSize: n(md.sq_meters) && { '@type': 'QuantitativeValue', value: n(md.sq_meters), unitCode: 'MTK' },
      numberOfBedrooms: n(md.bedrooms), numberOfBathroomsTotal: n(md.bathrooms), yearBuilt: n(md.construction_year),
      address: { '@type': 'PostalAddress', addressLocality: placeName(), addressRegion: prefName(), addressCountry: 'GR' },
      offers: ask() ? undefined : {
        '@type': 'Offer', price: price(), priceCurrency: 'EUR', businessFunction: `http://purl.org/goodrelations/v1#${isRent() ? 'LeaseOut' : 'Sell'}`,
        availability: `https://schema.org/${sold ? 'SoldOut' : 'InStock'}`, offeredBy: { '@id': RWSeo.ORG },
      },
    },
  }, RWSeo.crumbs('#pp-crumbs', `/akinito/${pd.id}`)]);
  document.head.append(ld);
  RWSeo.set({ el: `/akinito/${pd.id}`, en: `/en/property/${pd.id}`, image: images[0] });
}

function render() {
  paintDemo();
  paintBack();
  paintGallery();
  paintJoin();
  paintHead();
  paintFacts();
  paintDesc();
  paintFinance();
  paintFeatures();
  paintLevels();
  paintHotel();
  paintNear();
  paintSide();
  paintSimilar();
  paintAlso();
  writeMeta();
  paintMap();
  paintJoinBenefits();
  loadDrop();
  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-contact]');
    if (c) { openContact(c.dataset.contact); return; }
    if (e.target.closest('[data-save]')) { toggleSave(); return; }
    if (e.target.closest('[data-alert]')) { toggleAlert(); return; }
    const ph = e.target.closest('[data-photo]');
    if (ph) openPhotos(Number(ph.dataset.photo));
  });
  // Light dismiss: a click on the backdrop closes a dialog.
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
  // Signed in or out elsewhere (the header's menu): the page follows.
  addEventListener('storage', (e) => { if (e.key === 'rw-session' || e.key === 'rw-favourites') signedIn(); });
}

const id = Number(RWRoute.param('id')) || SAMPLES[0][0];
// The demo note ("Δείγμα: … the buttons send nothing") and its sample switch: the demo only.
if (RWData.live) $('pp-demo')?.remove();
Promise.all([
  fetch(`data/property/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  fetch('data/demo-user.json').then((r) => r.json()).catch(() => ({})),
]).then(([page, demo]) => {
  P = page; D = page.data; pd = D.property_data; md = D.property_more_data || {};
  demoFavs = (demo.favourites || []).map((f) => f.id);
  render();
}).catch((e) => {
  console.error(e);
  RWSeo.notFound('Δεν βρέθηκε αυτό το ακίνητο');
  $('pp').innerHTML = `<section class="wrap pp-404"><h1>Δεν βρέθηκε αυτό το ακίνητο</h1>
    <p>Στο δείγμα υπάρχουν: ${SAMPLES.map(([i, t]) => `<a href="?id=${i}">${t} #${i}</a>`).join(' · ')}</p><a class="btn" href="list.html">Όλα τα ακίνητα</a></section>`;
});
