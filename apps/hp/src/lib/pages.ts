// ═══════════════════════════════════════════════════════════════════════════
// ΟΙ ΣΕΛΙΔΕΣ ΠΕΡΙΕΧΟΜΕΝΟΥ — ΤΟ ΜΕΝΟΥ ΠΟΥ ΗΤΑΝ ΝΕΚΡΟ.
//
// 🔴 ΤΟ ΚΕΝΟ: μετρήθηκαν **124 εσωτερικές διευθύνσεις με 404** — 13 σελίδες × 9 γλώσσες.
//    Το κύριο μενού είχε **4 από 5** νεκρές επιλογές· στο κινητό **4 από 4**. Κάθε σελίδα
//    του site κουβαλούσε 16-22 συνδέσμους που δεν πήγαιναν πουθενά.
//
// 📄 ΤΟ ΠΕΡΙΕΧΟΜΕΝΟ ΔΕΝ ΕΠΙΝΟΕΙΤΑΙ. Έρχεται από το **σημερινό** halkidikiproperties.com —
//    γραμμένο από την εταιρεία, εγκεκριμένο, σε πολλές γλώσσες. Δεν γράφω εγώ τι λέει
//    η εταιρεία του George.
//
// 🌍 ΕΦΕΔΡΕΙΑ ΓΛΩΣΣΑΣ: αν λείπει η μετάφραση, πέφτουμε στα **αγγλικά**, όχι στα ελληνικά.
//    Ο Γερμανός που δεν έχει γερμανικό κείμενο διαβάζει αγγλικά· ελληνικά δεν διαβάζει.
//
// ⛔ ΜΗΝ βάλεις εδώ σελίδα χωρίς πραγματικό κείμενο. Μια σελίδα «Σύντομα κοντά σας»
//    είναι χειρότερη από 404: ο επισκέπτης έχασε τον χρόνο του ΚΑΙ δεν έμαθε τίποτα.
// ═══════════════════════════════════════════════════════════════════════════
import { prefix, SLUG, type Lang } from './i18n';
import registry from '../data/page-registry.json' with { type: 'json' };

export type Block =
  | { kind: 'text'; h?: string; p: string[] }
  | { kind: 'list'; h?: string; items: { t: string; d?: string }[] }
  | { kind: 'facts'; h?: string; items: { t: string; d: string }[] };

export type PageContent = {
  title: string;          // <title> — ό,τι βλέπει η καρτέλα του browser
  h1: string;
  lead?: string;          // η πρώτη παράγραφος, μεγαλύτερη
  description?: string;   // S-04 (Sergei 2026-12-07, Q2): the meta description when the lead does not fit 70–160
  blocks: Block[];
  /** Κλείσιμο με κάλεσμα: τηλέφωνο, λίστα ακινήτων, ή εγγραφή. */
  cta?: { label: string; to: 'list' | 'phone' | 'login' | 'sell' };
};

/** Τα κλειδιά είναι ΚΑΙ οι διευθύνσεις — ένα προς ένα με ό,τι συνδέουν τα components. */
export const PAGE_KEYS = [
  'about', 'contact', 'halkidiki', 'partners', 'projects', 'sell', 'services',
  'services/buyers', 'services/developers', 'services/investors', 'services/owners',
  'team',
] as const;
export type PageKey = (typeof PAGE_KEYS)[number];

/**
 * 🪤 ΤΟ `projects` ΕΧΕΙ **ΜΕΤΑΦΡΑΣΜΕΝΟ** SLUG (`/εργα`, `/проекти`, `/projeler`…) ενώ τα
 *    υπόλοιπα όχι. Έτσι το έφτιαξε το `SLUG` του `i18n.ts` και έτσι το συνδέει το
 *    `projectsUrl()`. Δεχόμαστε **και τα δύο** και στέλνουμε μόνιμη ανακατεύθυνση στο
 *    μεταφρασμένο — αλλιώς η ίδια σελίδα ζει σε δύο διευθύνσεις και η μία μένει σπασμένη.
 */
export const TRANSLATED_SLUG: PageKey[] = ['projects'];

type Dict = Partial<Record<Lang, PageContent>>;

// ── ΤΟ ΠΕΡΙΕΧΟΜΕΝΟ ────────────────────────────────────────────────────────
// Ζει σε ΞΕΧΩΡΙΣΤΟ αρχείο (`pages-content.ts`) γιατί είναι ~100 KB κειμένου της
// εταιρείας. Εδώ μένει μόνο η λογική — έτσι μια διόρθωση κειμένου δεν αγγίζει
// κώδικα, και το git diff διαβάζεται.
//
// Ό,τι δεν έχει κείμενο ΔΕΝ εμφανίζεται: το `pageContent()` γυρίζει `null`, ο
// δρομολογητής δίνει κανονικό 404 με τη φιλική σελίδα, και τα μενού κρύβουν τον
// σύνδεσμο (`pageExists`). Ποτέ κενή σελίδα με τίτλο, ποτέ νεκρός σύνδεσμος.
import { CONTENT } from './pages-content';

/** Το περιεχόμενο της σελίδας στη γλώσσα του επισκέπτη, ή `null` αν δεν υπάρχει. */
export function pageContent(key: PageKey, lang: Lang): PageContent | null {
  const d = CONTENT[key];
  if (!d) return null;
  return d[lang] ?? d.en ?? d.el ?? null;
}

/** Υπάρχει η σελίδα σε ΚΑΠΟΙΑ γλώσσα; Κρίνει αν μπαίνει σε μενού και sitemap. */
export function pageExists(key: PageKey): boolean {
  const d = CONTENT[key];
  return !!d && Object.keys(d).length > 0;
}

/**
 * English URLs that moved to the old site's addresses (info pages, src/content/pages/en).
 * The English version of these keys IS the info page: canonical, hreflang, fallback
 * canonical and sitemap all point here, never at the 301 (`/en/about` → `/en/about-us`).
 */
export const EN_URL: Partial<Record<PageKey, string>> = {
  about: '/en/about-us',
  partners: '/en/our-partners',
  'services/buyers': '/en/services/buyer-services',
  'services/owners': '/en/services/seller-services',
  'services/investors': '/en/services/investor-services',
  'services/developers': '/en/services/construction-services',
  projects: '/en/construction',
};

/** #262 (D-20261112-SS-1): Greek has its info pages at George's Greek URLs; the old routes 301 there. */
export const EL_URL: Partial<Record<PageKey, string>> = {
  about: '/about-us',
  contact: '/επικοινωνια',
  partners: '/συνεργατες',
  sell: '/πωληση',
  services: '/υπηρεσιες',
  'services/buyers': '/υπηρεσιες/υπηρεσιες-αγοραστων',
  'services/owners': '/υπηρεσιες/για-πωλητες',
  'services/investors': '/υπηρεσιες/υπηρεσιες-για-επενδυτες',
  'services/developers': '/υπηρεσιες/υπηρεσιες-κατασκευαστες',
  projects: '/κατασκευες',
};

/** #265: Russian info pages at their own Russian URLs (Russian words, Latin script, as George's spec pages). */
export const RU_URL: Partial<Record<PageKey, string>> = {
  about: '/ru/o-nas',
  contact: '/ru/kontakty',
  partners: '/ru/partnery',
  sell: '/ru/prodat',
  services: '/ru/uslugi',
  'services/buyers': '/ru/uslugi/dlya-pokupateley',
  'services/owners': '/ru/uslugi/dlya-prodavtsov',
  'services/investors': '/ru/uslugi/dlya-investorov',
  'services/developers': '/ru/uslugi/stroitelnye-uslugi',
  projects: '/ru/stroitelstvo',
};
/** B4 (readiness audit 2026-12-18): the page registry row of each content key. */
const KEY_ID: Record<PageKey, string> = {
  about: 'P43', contact: 'P56', partners: 'P48', projects: 'P41', sell: 'P24', services: 'P35',
  'services/buyers': 'P36', 'services/owners': 'P37', 'services/investors': 'P38', 'services/developers': 'P39',
  halkidiki: '', team: '',
};
/** B4: bg/sr/de/ro/tr/he info pages live at the path the page registry gives them in that language (one PR per
 *  language adds its paths and its files); a key with no path there keeps the older content page. */
const REG_LANGS: Lang[] = ['bg', 'sr', 'de', 'ro', 'tr', 'he'];
const REG_URL: Partial<Record<Lang, Partial<Record<PageKey, string>>>> = {};
for (const l of REG_LANGS) {
  for (const [k, id] of Object.entries(KEY_ID) as [PageKey, string][]) {
    const at = (registry.pages as { id: string; paths?: Record<string, string> }[]).find((r) => r.id === id)?.paths?.[l];
    if (at) (REG_URL[l] ??= {})[k] = at;
  }
}
/** The languages whose info pages took over a content key (their translations of the EN info page). */
export const TAKEN_OVER: Partial<Record<Lang, Partial<Record<PageKey, string>>>> = { en: EN_URL, el: EL_URL, ru: RU_URL, ...REG_URL };

/** URL of a content page in a language — one rule for the router, the page head and the sitemap (B-16). */
export function contentUrl(key: PageKey, l: Lang): string {
  const own = TAKEN_OVER[l]?.[key];
  if (own) return own;
  return `${prefix(l)}/${key === 'projects' ? SLUG[l].projects : key}`;
}

/** Ποιες γλώσσες έχουν ΔΙΚΟ ΤΟΥΣ κείμενο — για τα hreflang, χωρίς ψέματα. */
export function pageLangs(key: PageKey): Lang[] {
  const d = CONTENT[key];
  const own = d ? (Object.keys(d) as Lang[]) : [];
  // #265: a language whose own info page took the key over (Russian) is a member too
  const taken = (Object.keys(TAKEN_OVER) as Lang[]).filter((l) => TAKEN_OVER[l]?.[key]);
  return own.length ? [...new Set([...own, ...taken])] : own;
}


