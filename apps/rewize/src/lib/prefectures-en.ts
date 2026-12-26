// The English names of the CRM's Greek prefectures, for the figures line of /llms.txt (src/lib/llms.ts).
// Rule (Sergei, 2026-12-25): a prefecture that has a Latin place slug on Theo's site takes the name made from that
// slug (seo.js OWN `/akinita/<kind>/<slug>`, with rw-seo.js EN_PLACE for its English path); every other prefecture
// takes its official English name, as the regional units of Greece list it (en.wikipedia.org/wiki/Regional_units_of_Greece;
// Dodecanese and Cyclades are the former prefectures of those units). Nothing else is made up.
// Keys are the CRM's own strings (attributes.prefecture), as in Theo's snapshot of rewize.com (theo/data/listings.json):
// some are nominative, some genitive, as the CRM stores them.
// A prefecture missing here: scripts/test-llms.mjs fails and names it; the server serves Theo's static file meanwhile
// (llms.ts). Add it with its source.
export type Source = 'slug' | 'official';

export const PREFECTURE_EN: Record<string, { en: string; source: Source; note?: string }> = {
  'Θεσσαλονίκη': { en: 'Thessaloniki', source: 'slug', note: 'seo.js OWN thessaloniki' },
  'Χαλκιδική': { en: 'Chalkidiki', source: 'slug', note: 'seo.js OWN chalkidiki' },
  'Αθήνα': { en: 'Athens', source: 'slug', note: 'seo.js OWN athina, rw-seo.js EN_PLACE athina → athens' },
  'Πειραιώς': { en: 'Piraeus', source: 'official' },
  'Ανατολικής Αττικής': { en: 'East Attica', source: 'official' },
  'Δυτική Αττική': { en: 'West Attica', source: 'official' },
  'Σέρρες': { en: 'Serres', source: 'official' },
  'Ημαθίας': { en: 'Imathia', source: 'official' },
  'Κορινθία': { en: 'Corinthia', source: 'official' },
  'Εύβοια': { en: 'Euboea', source: 'official' },
  'Πέλλα': { en: 'Pella', source: 'official' },
  'Αχαία': { en: 'Achaea', source: 'official' },
  'Αργολίδα': { en: 'Argolis', source: 'official' },
  'Καβάλα': { en: 'Kavala', source: 'official' },
  'Ξάνθη': { en: 'Xanthi', source: 'official' },
  'Φθιώτιδα': { en: 'Phthiotis', source: 'official' },
  'Λάρισα': { en: 'Larissa', source: 'official' },
  'Αρκαδία': { en: 'Arcadia', source: 'official' },
  'Μαγνησία': { en: 'Magnesia', source: 'official' },
  'Κοζάνη': { en: 'Kozani', source: 'official' },
  'Ηλείας': { en: 'Elis', source: 'official' },
  'Λέσβου': { en: 'Lesbos', source: 'official' },
  'Καστοριά': { en: 'Kastoria', source: 'official' },
  'Δωδεκάνησα': { en: 'Dodecanese', source: 'official', note: 'former prefecture' },
  'Βοιωτία': { en: 'Boeotia', source: 'official' },
  'Ηρακλείου': { en: 'Heraklion', source: 'official' },
  'Κέρκυρα': { en: 'Corfu', source: 'official' },
  'Έβρος': { en: 'Evros', source: 'official' },
  'Γρεβενά': { en: 'Grevena', source: 'official' },
  'Αιτωλοακαρνανία': { en: 'Aetolia-Acarnania', source: 'official' },
  'Φλώρινα': { en: 'Florina', source: 'official' },
  'Δράμα': { en: 'Drama', source: 'official' },
  'Πρέβεζα': { en: 'Preveza', source: 'official' },
  'Κιλκίς': { en: 'Kilkis', source: 'official' },
  'Λευκάδα': { en: 'Lefkada', source: 'official' },
  'Ιωάννινα': { en: 'Ioannina', source: 'official' },
  'Πιερία': { en: 'Pieria', source: 'official' },
  'Κυκλάδες': { en: 'Cyclades', source: 'official', note: 'former prefecture' },
};
