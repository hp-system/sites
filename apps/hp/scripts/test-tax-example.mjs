// The tax pages' worked example says what their own calculator computes (Sergei 2026-12-22, «1 и 2 да»): the
// Greek page /φοροι-ακινητων and the English tax article quote the default case (€350,000 resale) in the summary and
// in the «Example» line; each figure must equal compute(DEFAULTS) of lib/costcalc (notary by the official scale).
//   1. the source text of both (the English article is 301 → P19 since the guide merge, so it is checked in its file)
//   2. every file under src/content, every language: none keeps the old flat-notary figures (€21,245 / 6.07 %, €15,175 for
//      €250,000, «notary about 1 %»); the calculator gives €20,092 and €14,394 (Sergei 2026-12-22, «делай»)
//   3. the built Greek page: its text against the calculator the server renders on the same page
// Starts the stub API and the BUILT site (ports: info-seo-check). Exit 1 on any FAIL.
// Usage (from apps/hp, after `pnpm build`):
//   node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/test-tax-example.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { compute, DEFAULTS, outputs } from '../src/lib/costcalc.ts';
import { start, check, failures, SITE } from './info-seo-check.mjs';

const PAGES = [
  { lang: 'el', file: '../src/content/pages/el/property-taxes.md', path: '/φοροι-ακινητων',
    example: 'Παράδειγμα, μεταχειρισμένο', summary: /Παράδειγμα: ([\d.]+ €) για κατοικία/ },
  { lang: 'en', file: '../src/content/articles/en/business-news/taxes-foreigners-properties-greece.md',
    example: 'Example, €350,000 resale', summary: /Example: (?:\*\*)?(€[\d,]+)(?:\*\*)? for a €350,000/ },
];
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/\*\*/g, '').replace(/&nbsp;| /g, ' ').trim();
const money = (lang) => lang === 'el' ? /\d{1,3}(?:\.\d{3})* €/g : /€\d{1,3}(?:,\d{3})*/g;
const pctRe = (lang) => lang === 'el' ? /\d+,\d{2} %/ : /\d+\.\d{2} %/;

/** The example line and the summary of one text against the calculator's figures. */
function compare(where, lang, src, pg, calc) {
  const line = text(src.split('\n').find((l) => text(l).startsWith(pg.example)) ?? (src.match(new RegExp(`<p><strong>${pg.example}[\\s\\S]*?</p>`))?.[0] ?? ''));
  const amounts = [...line.replace(/350[.,]000/, '').matchAll(money(lang))].map((m) => m[0]);
  check(`${where}: example items = calculator`, amounts.slice(0, -1).join(' + ') === calc.rows.join(' + '), `${amounts.slice(0, -1).join(' + ')} | calc ${calc.rows.join(' + ')}`);
  check(`${where}: example total = calculator`, amounts.at(-1) === calc.total, `${amounts.at(-1)} | calc ${calc.total}`);
  check(`${where}: example % = calculator`, line.match(pctRe(lang))?.[0] === calc.pct, `${line.match(pctRe(lang))?.[0]} | calc ${calc.pct}`);
  check(`${where}: summary example = calculator`, (src.match(pg.summary)?.[1] ?? '') === calc.total, `${src.match(pg.summary)?.[1]} | calc ${calc.total}`);
}

// 1. the source texts against compute(DEFAULTS)
for (const pg of PAGES) {
  const o = outputs(compute(DEFAULTS, pg.lang), pg.lang);
  const calc = { rows: [...o.oneoff.matchAll(/<tr><td>[^<]*<\/td><td>([^<]*)<\/td>/g)].map((m) => m[1]), total: o.total, pct: o.totalpct };
  compare(`${pg.lang} source`, pg.lang, readFileSync(new URL(pg.file, import.meta.url), 'utf8'), pg, calc);
}

// 2. no text keeps the old figures
const total = (price) => Math.round(compute({ ...DEFAULTS, price }, 'en').total);
check('calculator: €350,000 default', total(350000) === 20092, `€${total(350000)}`);
check('calculator: €250,000', total(250000) === 14394, `€${total(250000)}`);
const ROOT = new URL('../src/content/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const files = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.(md|json)$/.test(f) ? [p] : []; });
const OLD = [
  [/21[.,\s\u00a0\u202f]245/, '21,245'],
  [/6[.,]07\s?%/, '6.07 %'],
  [/15[.,\s\u00a0\u202f]175/, '15,175'],
  [/notary[^.|]{0,20}(about|≈|~)\s?1\s?%|(about|≈|~)\s?1\s?% notary|\|\s*Notary\s*\|\s*(about|≈)\s?1\s?%/i, 'notary ≈1 %'],
  [/1\s?% συμβολαιογράφο|Συμβολαιογράφος\s*\|\s*≈\s?0,8–1,2/, 'συμβολαιογράφος ≈1 %'],
  [/1\s?% нотариус/, 'нотариус ≈1 %'],
];
const all = files(ROOT);
check('content files found', all.length > 100, `${all.length}`);
for (const [re, what] of OLD) {
  const hit = all.filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => f.slice(ROOT.length));
  check(`no «${what}» left in src/content`, hit.length === 0, hit.join(', ') || 'none');
}

// 3. the built Greek page against the calculator rendered on it
const stop = await start();
try {
  for (const pg of PAGES.filter((p) => p.path)) {
    const r = await fetch(SITE + encodeURI(pg.path));
    const html = r.status === 200 ? await r.text() : '';
    check(`${pg.lang} ${pg.path} loads`, !!html, `${r.status}`);
    if (!html) continue;
    const rows = [...(html.match(/data-out="oneoff">([\s\S]*?)<\/tbody>/)?.[1] ?? '').matchAll(/<tr><td>[^<]*<\/td><td>([^<]*)<\/td>/g)].map((m) => text(m[1]));
    const calc = { rows, total: text(html.match(/data-out="total">([^<]*)/)?.[1] ?? ''), pct: text(html.match(/data-out="totalpct">([^<]*)/)?.[1] ?? '') };
    check(`${pg.lang} page: calculator default rendered`, rows.length === 4 && !!calc.total, `${rows.join(' + ')} = ${calc.total} (${calc.pct})`);
    compare(`${pg.lang} page`, pg.lang, text(html.replace(/<\/p>/g, '\n')), pg, calc);
  }
} finally {
  stop();
}
if (failures()) { console.log(`\n${failures()} FAIL`); process.exit(1); }
console.log('\nALL OK');
process.exit(0);
