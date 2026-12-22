// ssr-matrix.mjs — the URL list of the ReWize SSR oracle (plan readiness-20261218-plan-rewize-ssr §5 phase 1, sites #571).
// Built from the data, never typed in: listing ids from the CRM-shaped fixture (FIXTURE_DOCS, scripts/make-fixture.mjs),
// areas and blog from Theo's data/, seo kinds and places from his seo.js, the page variants from his
// tools/seo-audit/audit.mjs list. Today's file-name URLs (`/property.html?id=…`, English = `&lang=en`).
//   node scripts/ssr-matrix.mjs [--quick] [--list]   → counts per type × language (and the URLs with --list)
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const THEO = join(APP, 'theo');
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** Listing ids as the site numbers them: the fixture's reference (src/lib/crm-listing.ts idOf). */
export function fixtureIds(file = process.env.FIXTURE_DOCS || 'fixtures/crm-docs.json') {
  const abs = resolve(APP, file);
  if (!existsSync(abs)) execFileSync(process.execPath, ['scripts/make-fixture.mjs'], { cwd: APP, stdio: 'inherit' });
  return readJson(abs).map((d) => Number(String(d.reference ?? '').replace(/^\D+/, ''))).filter((n) => Number.isInteger(n) && n > 0);
}

/** Listing ids hidden from Greek visitors in a GR fixture (make-fixture.mjs --gr: `_gr_visible: false`). */
export function grHiddenIds(file = process.env.FIXTURE_DOCS || 'fixtures/crm-docs.json') {
  const abs = resolve(APP, file);
  if (!existsSync(abs)) return [];
  return readJson(abs).filter((d) => d._gr_visible === false).map((d) => Number(String(d.reference ?? '').replace(/^\D+/, ''))).filter((n) => n > 0);
}

/** Top-level keys of `const NAME = { … };` in Theo's seo.js (the object literal is read, not executed). */
function objectKeys(src, name) {
  const m = new RegExp(`\\nconst ${name} = \\{\\n([\\s\\S]*?)\\n\\};`).exec(src);
  if (!m) throw new Error(`seo.js: const ${name} not found (Theo changed it: update ssr-matrix.mjs)`);
  return [...m[1].matchAll(/^ {2}(?:'([^']+)'|([\w-]+)):/gm)].map((x) => x[1] || x[2]);
}

const withLang = (u, lang) => (lang === 'en' ? u + (u.includes('?') ? '&' : '?') + 'lang=en' : u);

/**
 * Every entry: { key, type, lang, url }. `key` is stable across runs and unique; `url` is a path on the site.
 * quick: one URL per type × language (the first of each), about 40, plus the first listing hidden from Greek visitors
 * when the fixture has one (the GR and non-GR renders must differ there as the client's do).
 */
export function buildMatrix({ quick = false, ids = fixtureIds(), grHidden = grHiddenIds() } = {}) {
  const out = [];
  const add = (type, lang, name, url) => out.push({ key: `${type}|${lang}|${name}`, type, lang, url: '/' + withLang(url, lang) });
  const blog = { el: readJson(join(THEO, 'data/blog.json')), en: readJson(join(THEO, 'data/en/blog.json')) };
  const areas = { el: readJson(join(THEO, 'data/areas.json')), en: readJson(join(THEO, 'data/en/areas.json')) };
  const seoSrc = readFileSync(join(THEO, 'seo.js'), 'utf8');
  const kinds = objectKeys(seoSrc, 'KINDS');
  const own = objectKeys(seoSrc, 'OWN');
  const ownPages = ['company', 'contact', 'sell', 'list-property', 'black-friday'];
  const panel = ['login', 'me', 'favorites'];  // Greek only, as in Theo's audit (panel pages have no English twin)

  for (const lang of ['el', 'en']) {
    add('home', lang, 'mix', 'mix.html');
    for (const n of [1, 2, 3]) add('list', lang, `page-${n}`, n === 1 ? 'list.html' : `list.html?page=${n}`);
    // Two filtered views: rent apartments (Theo's audit view, with the real `types` parameter) and a sale search by place and price.
    add('list-filtered', lang, 'rent-apartment', `list.html?mode=rent&types=${encodeURIComponent('Διαμέρισμα')}`);
    add('list-filtered', lang, 'sale-res-thessaloniki-max300k', `list.html?mode=sale&cat=res&p=${encodeURIComponent('pref|Θεσσαλονίκη')}&max=300000`);
    for (const id of ids) add('property', lang, String(id), `property.html?id=${id}`);
    add('areas', lang, 'areas', 'areas.html');
    for (const a of areas[lang]) add('area', lang, a.slug, `area.html?a=${encodeURIComponent(a.slug)}`);
    const places = [...new Set([...own, ...areas.el.map((a) => a.slug)])];
    for (const k of kinds) for (const p of places) add('seo', lang, `${k}/${p}`, `seo.html?k=${encodeURIComponent(k)}&p=${encodeURIComponent(p)}`);
    add('prices', lang, 'prices', 'prices.html');
    add('blog', lang, 'page-1', 'blog.html');
    add('blog', lang, 'page-2', 'blog.html?page=2');
    for (const c of Object.keys(blog[lang].cats)) add('blog-cat', lang, c, `blog.html?cat=${encodeURIComponent(c)}`);
    for (const a of blog[lang].articles) add('article', lang, a.slug, `article.html?a=${encodeURIComponent(a.slug)}`);
    for (const p of ownPages) add('page', lang, p, `${p}.html`);
    if (lang === 'el') for (const p of panel) add('panel', lang, p, `${p}.html`);
    // Not-found cases: unknown listing id, area, seo kind, seo place, article slug, blog category.
    add('notfound', lang, 'property', `property.html?id=${Math.max(...ids) + 1000}`);
    add('notfound', lang, 'area', 'area.html?a=no-such-area');
    add('notfound', lang, 'seo-kind', 'seo.html?k=no-such-kind&p=thessaloniki');
    add('notfound', lang, 'seo-place', 'seo.html?k=polisi&p=no-such-place');
    add('notfound', lang, 'article', 'article.html?a=no-such-article');
    add('notfound', lang, 'blog-cat', 'blog.html?cat=no-such-category');
  }
  const keys = new Set();
  for (const e of out) { if (keys.has(e.key)) throw new Error(`duplicate matrix key ${e.key}`); keys.add(e.key); }
  if (!quick) return out;
  // --quick: the first URL of each type × language, plus the first of each not-found case.
  const seen = new Set();
  const hidden = grHidden.find((id) => ids.includes(id));
  return out.filter((e) => {
    if (hidden && e.type === 'property' && e.key.endsWith(`|${hidden}`)) return true;
    const g = e.type === 'notfound' ? e.key : `${e.type}|${e.lang}`;
    if (seen.has(g)) return false;
    seen.add(g);
    return true;
  });
}

export function counts(matrix) {
  const c = {};
  for (const e of matrix) { c[e.type] ??= { el: 0, en: 0 }; c[e.type][e.lang]++; }
  return c;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = buildMatrix({ quick: process.argv.includes('--quick') });
  if (process.argv.includes('--list')) for (const e of m) console.log(`${e.key}\t${e.url}`);
  const c = counts(m);
  console.log('type'.padEnd(14), 'el'.padStart(5), 'en'.padStart(5));
  for (const [t, v] of Object.entries(c)) console.log(t.padEnd(14), String(v.el).padStart(5), String(v.en).padStart(5));
  console.log('total'.padEnd(14), String(m.length).padStart(11));
}
