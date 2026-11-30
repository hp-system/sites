// The header menu (Buy · Sell · Build · Exclusive · Contact) — one source for the desktop header and the phone menu.
// Moved out of Header.astro on 2026-11-30 (Sergei: the phone menu «как на ПК»); the comments of its history stay in Header.astro.
import { t, type Lang } from './i18n';
import { PAGES, pathOf } from './skeleton';
import { FACETS, facetUrl } from './listing';

export type MenuItem = { href: string; label: string; tel?: boolean };
export type MenuSec = { label: string; items?: MenuItem[]; groups?: { h: string; items: MenuItem[] }[] };

const MENU_LANGS: Lang[] = ['en', 'el', 'ru'];
const LABEL: Record<string, string> = {
  P04: 'Houses', P19: 'Buying property in Greece', P40: 'Property management', P57: 'Online meeting', P23: 'Pre-published properties',
};
const LABEL_RU: Record<string, string> = {
  P02: 'Вся недвижимость', P04: 'Дома', P05: 'Квартиры', P07: 'Виллы', P08: 'Земля', P09: 'У моря', P19: 'Как купить недвижимость в Греции',
  P24: 'Продать', P26: 'Добавить объект',
  P21: 'Гид по Халкидики', P11: 'Кассандра', P12: 'Ситония', P13: 'Неа-Пропонтида', P14: 'Аристотелис', P58: 'Полигирос',
  P36: 'Покупателям', P37: 'Продавцам', P40: 'Управление недвижимостью', P39: 'Строительные услуги',
  P43: 'О нас', P44: 'Наша история',
  P52: 'Exclusive', P23: 'Объекты до публикации', P53: 'Зачем регистрироваться',
  P56: 'Контакты', P57: 'Онлайн-встреча',
};
const LABEL_EL: Record<string, string> = {
  P02: 'Όλα τα ακίνητα', P04: 'Σπίτια', P05: 'Διαμερίσματα', P07: 'Βίλες', P08: 'Γη', P09: 'Παραθαλάσσια', P19: 'Αγορά ακινήτου στην Ελλάδα',
  P24: 'Πώληση', P26: 'Πρόσθεσε το ακίνητό σου',
  P21: 'Οδηγός Χαλκιδικής', P11: 'Κασσάνδρα', P12: 'Σιθωνία', P13: 'Νέα Προποντίδα', P14: 'Αριστοτέλης', P58: 'Πολύγυρος',
  P36: 'Για αγοραστές', P37: 'Για πωλητές', P40: 'Διαχείριση ακινήτων', P39: 'Κατασκευαστικές υπηρεσίες',
  P43: 'Η εταιρεία', P44: 'Η ιστορία μας',
  P52: 'Exclusive', P23: 'Προ-δημοσιευμένα ακίνητα', P53: 'Γιατί να εγγραφείτε',
  P56: 'Επικοινωνία', P57: 'Online ραντεβού',
};
const nameOf = (id: string) => (PAGES.find((r) => r.id === id)?.name ?? id).replace(/\s*\(.*\)\s*$/, '');
const item = (lang: Lang, id: string): MenuItem => ({
  href: pathOf(id, lang) ?? '#',
  label: (lang === 'el' ? LABEL_EL[id] : lang === 'ru' ? LABEL_RU[id] : undefined) ?? LABEL[id] ?? nameOf(id),
});
const HOW_BUY: Record<Lang, string> = { en: 'How to buy', el: 'Πώς αγοράζω', bg: 'Как да купя', sr: 'Kako kupiti', de: 'So kaufen Sie', ro: 'Cum cumpăr', tr: 'Nasıl satın alınır', he: 'איך קונים', ru: 'Как купить' };
/** The five sections with their pages, or `null` for a language whose menu pages do not all exist yet. */
export function menuSections(lang: Lang): MenuSec[] | null {
  return MENU_LANGS.includes(lang) ? [
  // Sergei 2026-11-25: the full search, the areas and the types are on the pages below; the header keeps only the most
  // Sergei 2026-11-30: «How to buy» (the buying guide P19, priority A) as the fourth Buy item; short, as the other items
  // valuable: everything, the luxury list (the brand's direction) and the areas (the Halkidiki guide, its area tiles first)
  { label: t(lang, 'nav.buy'), items: [item(lang, 'P02'), { href: facetUrl(lang, 'luxury'), label: FACETS.find((f) => f.key === 'luxury')!.name[lang] }, { ...item(lang, 'P21'), label: t(lang, 'nav.g_areas') }, { ...item(lang, 'P19'), label: HOW_BUY[lang] ?? HOW_BUY.en }] },
  { label: t(lang, 'nav.sell'), items: ['P24', 'P37', 'P40'].map((id) => item(lang, id)) },
  { label: t(lang, 'nav.build'), items: [item(lang, 'P39')] },
  { label: t(lang, 'nav.exclusive'), items: ['P52', 'P23', 'P53'].map((id) => item(lang, id)) },
  { label: t(lang, 'nav.contact'), items: [item(lang, 'P56'), item(lang, 'P57'), item(lang, 'P43'), item(lang, 'P44')] },   // no phone in the dropdown (Sergei 2026-11-25); it is on Contact
] : null;
}
