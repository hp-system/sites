// Property <title> within 60 characters (Sergei 2026-12-22, «Да, без вопроса»): when George's pattern plus the
// twin note (#254) runs past 60, the country word goes first, then «Halkidiki»; type, place, m² and the twin note
// always stay. The H1 keeps the full pattern. Real pages of the stub (variety, plus one pair of twins), 9 languages.
// Starts the stub API and the BUILT site (ports: info-seo-check). Exit 1 on any FAIL.
// Usage (from apps/hp, after `pnpm build`): node scripts/test-property-title-60.mjs
import { start, check, failures, SITE } from './info-seo-check.mjs';

const LANGS = ['el', 'en', 'bg', 'sr', 'de', 'ro', 'tr', 'he', 'ru'];
const COUNTRY = { sr: 'Grčka', bg: 'Гърция', ro: 'Grecia', ru: 'Греции', tr: 'Yunanistan', he: 'יוון' };
const REGION = { el: 'Χαλκιδική', en: 'Halkidiki', de: 'Chalkidiki', sr: 'Halkidiki', bg: 'Халкидики', ro: 'Halkidiki', ru: 'Халкидики', tr: 'Halkidiki', he: 'חלקידיקי' };
const get = async (p) => { const r = await fetch(SITE + encodeURI(p)); return r.status === 200 ? r.text() : ''; };
const g = (h, re) => (h.match(re) ?? [])[1] ?? '';
const dec = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const len = (s) => [...s].length;
// a separator left behind: «, ,», «– ,», «, –», a dash or comma at either end, two spaces
const broken = (s) => /[,–·]\s*[,–·]|^\s*[,–·]|[,–·]\s*$|\s{2}|\s[,.]/.test(s);

const stop = await start({ twins: true });
const max = {};
const seen = {};
const long = {};
try {
  // 48 properties of the stub with a municipality (every type × municipality, twins among them), plus the twin of 10014
  const ids = [...Array.from({ length: 48 }, (_, i) => String(10010 + i)), '19014'];
  for (const id of ids) {
    const en = await get(`/en/property/${id}`);
    if (!en) continue;
    const paths = { en: `/en/property/${id}` };
    for (const l of LANGS) if (l !== 'en') paths[l] = decodeURI(g(en, new RegExp(`hreflang="${l}" href="([^"]+)"`)).replace(/^https?:\/\/[^/]+/, ''));
    for (const l of LANGS) {
      const h = l === 'en' ? en : await get(paths[l]);
      const title = dec(g(h, /<title>([^<]*)/));
      const og = dec(g(h, /property="og:title" content="([^"]*)"/));
      const h1 = dec(g(h, /<h1[^>]*>([^<]*)/));
      if (!title) { check(`${l} ${id} title`, false, 'no page'); continue; }
      max[l] = Math.max(max[l] ?? 0, len(title));
      (seen[l] ??= new Map()).set(title, [...(seen[l].get(title) ?? []), id]);
      // over 60 only when nothing more may go: no country, no «Halkidiki» left (type, place, m², twin note stay)
      if (len(title) > 60) {
        long[l] = (long[l] ?? 0) + 1;
        if ((COUNTRY[l] && title.includes(COUNTRY[l])) || title.includes(REGION[l])) check(`${l} ${id} title ≤ 60`, false, `${len(title)}: ${title}`);
      }
      if (broken(title)) check(`${l} ${id} title separators`, false, title);
      if (og !== title) check(`${l} ${id} og:title = title`, false, og);
      // shortened only as far as needed: the region goes only after the country
      if (!title.includes(REGION[l]) && COUNTRY[l] && title.includes(COUNTRY[l])) check(`${l} ${id} country before region`, false, title);
      // the H1 is George's pattern in full
      if (!h1.includes(REGION[l])) check(`${l} ${id} H1 keeps «${REGION[l]}»`, false, h1);
    }
  }
  for (const l of LANGS) {
    const dup = [...(seen[l] ?? new Map())].filter(([, v]) => v.length > 1);
    check(`${l}: every title unique`, dup.length === 0, dup.length ? dup.slice(0, 3).map(([t, v]) => `${t} (${v.join(',')})`).join(' · ') : `${seen[l]?.size ?? 0} titles, max ${max[l]} characters`);
  }
  // the twins 10014 / 19014 keep their notes, which tell them apart
  const t14 = dec(g(await get('/en/property/10014'), /<title>([^<]*)/)), t19 = dec(g(await get('/en/property/19014'), /<title>([^<]*)/));
  check('twins keep their « · » note', t14.includes(' · ') && t19.includes(' · ') && t14 !== t19, `${t14} | ${t19}`);
} finally {
  stop();
}
console.log(`max title length: ${LANGS.map((l) => `${l} ${max[l]}`).join(' · ')}`);
console.log(`titles still over 60 (type, place, m² and twin note alone): ${LANGS.map((l) => `${l} ${long[l] ?? 0}`).join(' · ')}`);
if (failures()) { console.log(`\n${failures()} FAIL`); process.exit(1); }
console.log('\nALL OK');
process.exit(0);
