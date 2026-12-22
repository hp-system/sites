// B4 (readiness audit 2026-12-18): photo alts that the components write in en/el/ru only. A language without its own
// entry in a component reads its alt here: src/content/info-alts/<lang>.json maps the English alt, word for word, to the
// alt in that language. One file per language, so each language's pages ship in their own PR without touching code.
// Missing file or entry: the English alt, as before.
import type { Lang } from './i18n';

const files = import.meta.glob('../content/info-alts/*.json', { eager: true, import: 'default' }) as Record<string, Record<string, string>>;
const BY_LANG = new Map<string, Record<string, string>>();
for (const [path, map] of Object.entries(files)) BY_LANG.set(path.replace(/^.*\/([a-z]{2})\.json$/, '$1'), map);

/** The alt in `lang`: the component's own entry, else this language's file, else the English alt. */
export function altIn(alt: Partial<Record<Lang, string>> & { en: string }, lang: Lang): string {
  return alt[lang] ?? BY_LANG.get(lang)?.[alt.en] ?? alt.en;
}
