// /llms.txt (sites: «a file so AI assistants show us», Sergei 2026-12-25). Starts the stub CRM and the BUILT site:
//   1. production mode: 200, Content-Type «text/plain; charset=utf-8», no X-Robots-Tag; George's sentences are there;
//   2. every link to the site is a <loc> of the sitemap, answers 200 with no redirect, is indexable (meta robots,
//      canonical = the link), is in the language of its section (<html lang>) and its title is the page's own H1;
//      no link twice; every published language has a section;
//   3. preview mode: the same file, with the X-Robots-Tag noindex the site sends on every preview response.
// Ports: HP_TEST_SITE_PORT (4331) and HP_TEST_STUB_PORT (4339). Usage (from apps/hp, after `pnpm build`):
//   node scripts/test-llms-txt.mjs   → exit 1 on any FAIL.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStub, assertSitePortFree } from './stub-api.mjs';

const PORT = Number(process.env.HP_TEST_SITE_PORT || 4331), STUB = Number(process.env.HP_TEST_STUB_PORT || 4339);
const SITE = `http://127.0.0.1:${PORT}`, ORIGIN = 'https://www.halkidikiproperties.com';
const LANGS = { English: 'en', Ελληνικά: 'el', Български: 'bg', Srpski: 'sr', Deutsch: 'de', Română: 'ro', Türkçe: 'tr', עברית: 'he', Русский: 'ru' };
await assertSitePortFree(PORT);
const dir = mkdtempSync(join(tmpdir(), 'hp-llms-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

const stub = await startStub({ port: STUB, n: 1200, variety: true });
let site;
const startSite = async (mode) => {
  site = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), EALIDA_API: stub.base, SITE_ENV: mode,
      PUBLIC_ORIGIN: ORIGIN, SITEMAP_LAST_FILE: join(dir, 'sm.json'), LAST_DATA_FILE: join(dir, 'sets.json') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  site.stdout.on('data', () => {}); site.stderr.on('data', () => {});
  for (let i = 0; i < 60; i++) { try { await fetch(SITE + '/robots.txt'); return; } catch { await sleep(250); } }
  throw new Error('site did not start');
};
const stopSite = async () => { if (!site) return; const s = site; site = null; s.kill(); await new Promise((r) => s.once('exit', r)); };

const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const text = (html) => decode(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

try {
  await startSite('production');
  // the site pulls the stub in the background at start: wait for the full sitemap
  let sm = '';
  for (let i = 0; i < 40; i++) { const r = await fetch(SITE + '/sitemap.xml'); sm = await r.text(); if (r.status === 200 && /\/en\/properties\/kassandra</.test(sm)) break; await sleep(500); }
  const locs = new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1])));
  check('sitemap available', locs.size > 100, `${locs.size} URLs`);

  const r = await fetch(SITE + '/llms.txt', { redirect: 'manual' });
  const body = await r.text();
  check('1. 200', r.status === 200, String(r.status));
  check('1. Content-Type text/plain; charset=utf-8', r.headers.get('content-type') === 'text/plain; charset=utf-8', r.headers.get('content-type'));
  check('1. no X-Robots-Tag in production', !r.headers.get('x-robots-tag'), String(r.headers.get('x-robots-tag')));
  check('1. starts with the brand heading', body.startsWith('# Halkidiki Properties\n'), body.split('\n')[0]);
  for (const s of ['> Real estate agency for Halkidiki (Chalkidiki), Greece, since 2007:', 'Own photos and verified listings.',
    'Operated by GREEK PROPERTIES SINGLE MEMBER P.C. (VAT EL801541781, G.E.MI. 158806004000).',
    'Prices and availability change daily; the listing pages are the current source.', 'info@halkidikiproperties.com']) {
    check('1. George\'s text', body.includes(s), s);
  }

  // sections and their links
  const sections = [...body.matchAll(/^## (.+)\n\n((?:- .*\n?)+)/gm)].map((m) => ({ name: m[1], rows: m[2] }));
  const langSections = sections.filter((s) => LANGS[s.name]);
  check('2. a section per published language', langSections.length === 9, langSections.map((s) => s.name).join(', '));
  const seen = new Set();
  let links = 0;
  for (const s of langSections) {
    const lang = LANGS[s.name];
    for (const m of s.rows.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
      const [, title, href] = m;
      links++;
      const where = `${s.name}: ${decodeURI(href)}`;
      if (!href.startsWith(ORIGIN + '/')) { check('2. production origin', false, where); continue; }
      if (seen.has(href)) check('2. no link twice', false, where);
      seen.add(href);
      if (!locs.has(href)) check('2. link is in the sitemap', false, where);
      const p = await fetch(SITE + href.slice(ORIGIN.length), { redirect: 'manual' });
      const html = await p.text();
      if (p.status !== 200) { check('2. link answers 200 (no redirect, no 404)', false, `${where} → ${p.status} ${p.headers.get('location') ?? ''}`); continue; }
      const robots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? '';
      if (/noindex/.test(robots) || /noindex/.test(p.headers.get('x-robots-tag') ?? '')) check('2. link is indexable', false, `${where}: ${robots}`);
      const canon = decode(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ?? '');
      if (canon !== href) check('2. canonical = the link', false, `${where}: ${canon}`);
      const hl = html.match(/<html lang="([^"]+)"/)?.[1];
      if (hl !== lang) check('2. page is in the section\'s language', false, `${where}: lang=${hl}`);
      const h1 = text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '');
      if (h1 !== title) check('2. title = the page\'s H1', false, `${where}: «${title}» vs H1 «${h1}»`);
    }
  }
  check('2. every link checked (sitemap, 200, indexable, canonical, language, H1)', fails === 0 && links > 50, `${links} links`);
  check('2. English, Greek, Russian lists', ['/en/properties', '/%CE%B1%CE%BA%CE%B9%CE%BD%CE%B7%CF%84%CE%B1', '/ru/nedvizhimost'].every((x) => seen.has(ORIGIN + x)), 'present');

  await stopSite();
  await startSite('preview');
  const pr = await fetch(SITE + '/llms.txt', { redirect: 'manual' });
  const pbody = await pr.text();
  check('3. preview: 200 text/plain', pr.status === 200 && pr.headers.get('content-type') === 'text/plain; charset=utf-8', `${pr.status} ${pr.headers.get('content-type')}`);
  check('3. preview: X-Robots-Tag noindex', /noindex/.test(pr.headers.get('x-robots-tag') ?? ''), String(pr.headers.get('x-robots-tag')));
  check('3. preview: not cached', pr.headers.get('cache-control') === 'no-store', String(pr.headers.get('cache-control')));
  check('3. preview: the production URLs, same file', pbody === body, pbody === body ? 'identical' : 'differs');
} finally {
  await stopSite();
  stub.server.closeAllConnections?.();
  await new Promise((r) => stub.server.close(r));
}
console.log(fails ? `\n${fails} FAIL` : '\nall OK');
process.exit(fails ? 1 : 0);
