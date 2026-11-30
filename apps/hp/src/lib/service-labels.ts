// Sergei 2026-11-30: the SEO / questions block of a service page names that page's topic, not «Buying in Halkidiki»
// (the default, home.seo_lbl), and the construction page shows land by area instead of homes by area.
import type { Lang } from './i18n';

type L = Record<Lang, string>;
const BUILD: L = { en: 'Building in Halkidiki', el: 'Κατασκευή στη Χαλκιδική', bg: 'Строителство в Халкидики', sr: 'Gradnja na Halkidikiju', de: 'Bauen auf Chalkidiki', ro: 'Construcții în Halkidiki', tr: "Halkidiki'de inşaat", he: 'בנייה בחלקידיקי', ru: 'Строительство на Халкидики' };
const SELL: L = { en: 'Selling in Halkidiki', el: 'Πώληση στη Χαλκιδική', bg: 'Продажба в Халкидики', sr: 'Prodaja na Halkidikiju', de: 'Verkaufen auf Chalkidiki', ro: 'Vânzare în Halkidiki', tr: "Halkidiki'de satış", he: 'מכירה בחלקידיקי', ru: 'Продажа на Халкидики' };
const INVEST: L = { en: 'Investing in Halkidiki', el: 'Επένδυση στη Χαλκιδική', bg: 'Инвестиции в Халкидики', sr: 'Ulaganje na Halkidikiju', de: 'Investieren auf Chalkidiki', ro: 'Investiții în Halkidiki', tr: "Halkidiki'de yatırım", he: 'השקעה בחלקידיקי', ru: 'Инвестиции на Халкидики' };
const MANAGE: L = { en: 'Property management in Halkidiki', el: 'Διαχείριση ακινήτου στη Χαλκιδική', bg: 'Управление на имоти в Халкидики', sr: 'Upravljanje nekretninama na Halkidikiju', de: 'Immobilienverwaltung auf Chalkidiki', ro: 'Administrarea proprietăților în Halkidiki', tr: "Halkidiki'de mülk yönetimi", he: 'ניהול נכסים בחלקידיקי', ru: 'Управление недвижимостью на Халкидики' };

/** The label over the SEO rows of a service page (by its content key); undefined = the default «Buying in Halkidiki». */
export function serviceLabel(key: string, lang: Lang): string | undefined {
  const m: L | undefined =
    key === 'services/construction-services' ? BUILD
    : key.startsWith('services/seller-services') ? SELL
    : key === 'services/investor-services' ? INVEST
    : key === 'services/buyer-services/full-property-management' ? MANAGE
    : undefined;
  return m ? (m[lang] ?? m.en) : undefined;
}

/** The pages whose «by area» row shows land (the construction page: «I have land» — or find it here). */
export const LAND_AREAS = new Set(['services/construction-services']);
export const LAND_H: L = { en: 'Land for sale in Halkidiki by area', el: 'Οικόπεδα προς πώληση στη Χαλκιδική ανά περιοχή', bg: 'Парцели за продажба в Халкидики по райони', sr: 'Placevi na prodaju na Halkidikiju po oblastima', de: 'Grundstücke zum Verkauf auf Chalkidiki nach Region', ro: 'Terenuri de vânzare în Halkidiki pe zone', tr: "Bölgelere göre Halkidiki'de satılık arsalar", he: 'מגרשים למכירה בחלקידיקי לפי אזור', ru: 'Участки на продажу на Халкидики по районам' };
