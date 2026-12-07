// Rule check of the HP site — every page, every language, phone (390 px) and desktop (1280 px).
// The rules are written in ssot (40_frontend/fe-rules-*.md, index fe-rules-index); each one that a machine can check is a function in
// rules.mjs with the same id. This runner only collects pages, measures them and prints the report.
//
// Usage (from apps/hp):
//   node scripts/rules/check.mjs                      built site + stub CRM (CI; run `pnpm build` first)
//   node scripts/rules/check.mjs --base http://127.0.0.1:4330      a running site (local dev, or hp.rewize.app)
//   options: --only P-01,X-01   --lang en,ru   --report rules-report.md   --json rules-report.json
// Exit 1 when a rule fails, or when the page coverage is short (a registry page missing = the check did not run).
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { collectPages, LANGS } from './pages.mjs';
import { measure } from './measure.mjs';
import { RULES, SITE_RULES, LAYOUT_SELECTORS } from './rules.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('only', '').split(',').filter(Boolean);
const LANG = arg('lang', '').split(',').filter(Boolean);
const REPORT = arg('report', '');
const JSONOUT = arg('json', '');
const DUMP = arg('dump', '');          // every page's raw measurements (to set or review thresholds)
const dump = [];
const CONC = Number(arg('concurrency', '4'));
let BASE = arg('base', '');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let site, stub;
if (!BASE) {
  const { startStub } = await import('../stub-api.mjs');
  stub = await startStub({ port: 4339, n: 60, variety: true });
  site = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '4331', EALIDA_API: stub.base, SITE_ENV: 'preview', PUBLIC_ORIGIN: 'https://hp.rewize.app' },
    stdio: 'ignore',
  });
  BASE = 'http://127.0.0.1:4331';
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/robots.txt'); break; } catch { await sleep(250); } }
  // the property cache fills from the stub shortly after start; wait until the list shows cards
  for (let i = 0; i < 60; i++) { const h = await (await fetch(BASE + '/en/properties')).text(); if (!/No properties/.test(h)) break; await sleep(1000); }
}
const stop = () => { site?.kill(); stub?.close?.(); };

let failed = false;
try {
  const t0 = Date.now();
  const fetchHtml = async (u) => { const r = await fetch(u, { redirect: 'manual' }); return { status: r.status, html: r.status === 200 ? await r.text() : '' }; };
  const { pages: all, coverage, missing } = await collectPages(BASE, fetchHtml);
  const pages = LANG.length ? all.filter((p) => LANG.includes(p.lang)) : all;
  const rules = RULES.filter((r) => !ONLY.length || ONLY.some((o) => r.id.startsWith(o)));   // --only S = every S rule
  const siteRules = SITE_RULES.filter((r) => !ONLY.length || ONLY.some((o) => r.id.startsWith(o)));
  const seoPages = [];
  // the site under test runs as the preview (noindex) unless its pages say otherwise; S-08 checks the preview guard
  const PREVIEW = !BASE.includes('halkidikiproperties.com');

  const browser = await chromium.launch({ channel: process.env.RULES_CHROME_CHANNEL ?? 'chrome' });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // no consent banner in the way: the visitor's «necessary only» choice (cookie format of lib/consent.ts)
  const host = new URL(BASE).hostname;
  for (const c of [phone, desk]) await c.addCookies([{ name: 'site_consent', value: 'v1.a0.m0', domain: host, path: '/' }]);

  const results = new Map(rules.map((r) => [r.id, { rule: r, checked: 0, fails: [] }]));
  const load = async (ctx, path) => {
    const p = await ctx.newPage();
    try {
      await p.goto(BASE + encodeURI(path), { waitUntil: 'load', timeout: 45000 });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(150);
      return await p.evaluate(measure, LAYOUT_SELECTORS);
    } finally { await p.close(); }
  };
  const queue = [...pages];
  let done = 0;
  const work = async () => {
    for (let pg = queue.shift(); pg; pg = queue.shift()) {
      let m;
      try { m = { phone: await load(phone, pg.path), desk: await load(desk, pg.path) }; }
      catch (e) { for (const r of results.values()) r.fails.push({ path: pg.path, detail: `page did not load: ${e.message.split('\n')[0]}` }); continue; }
      m.preview = PREVIEW;
      seoPages.push({ pg, seo: m.desk.seo });
      if (DUMP) dump.push({ path: pg.path, lang: pg.lang, kind: pg.kind, phone: { ...m.phone, texts: undefined }, desk: { ...m.desk, texts: undefined } });
      for (const r of results.values()) {
        if (r.rule.applies && !r.rule.applies(pg, m)) continue;
        r.checked++;
        const bad = r.rule.check(m, pg);
        if (bad) r.fails.push({ path: pg.path, detail: bad });
      }
      if (++done % 50 === 0) console.error(`… ${done}/${pages.length} pages`);
    }
  };
  await Promise.all(Array.from({ length: CONC }, work));
  await browser.close();
  for (const r of siteRules) results.set(r.id, { rule: r, checked: seoPages.length, fails: r.check(seoPages) });

  // ── report ──────────────────────────────────────────────────────────────
  const lines = [];
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  lines.push(`# HP rule check — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
    `Site: ${BASE} · pages: **${pages.length}** (${LANG.length ? LANG.join(', ') : 'all 9 languages'}) · widths 390 and 1280 px · ${secs} s`, '',
    '| Language | Pages | Registry pages found | Property pages |', '|---|---|---|---|',
    ...LANGS.filter((l) => !LANG.length || LANG.includes(l)).map((l) => `| ${l} | ${coverage[l].pages} | ${coverage[l].registryFound} / ${coverage[l].registry} | ${coverage[l].props} |`), '');
  if (missing.length) { failed = true; lines.push(`**Coverage short:** ${missing.length} registry pages did not answer 200: ${missing.slice(0, 10).map((m) => `${m.path} (${m.status})`).join(', ')}`, ''); }
  lines.push('| Rule | What | Pages checked | Result |', '|---|---|---|---|');
  for (const { rule, checked, fails } of results.values()) {
    lines.push(`| ${rule.id} | ${rule.title} | ${checked} | ${fails.length ? `${rule.level === 'open' ? '⚠️ open' : '❌'} ${fails.length}` : '✅'} |`);
    if (fails.length && rule.level !== 'open') failed = true;
  }
  for (const { rule, fails } of results.values()) {
    if (!fails.length) continue;
    lines.push('', `## ${rule.id} — ${rule.title}`, `Rule: ${rule.doc}`, '');
    for (const f of fails.slice(0, 40)) lines.push(`- \`${f.path}\` — ${f.detail}`);
    if (fails.length > 40) lines.push(`- … and ${fails.length - 40} more`);
  }
  if (DUMP) writeFileSync(DUMP, JSON.stringify(dump));
  const md = lines.join('\n');
  console.log(md);
  if (REPORT) writeFileSync(REPORT, md + '\n');
  if (JSONOUT) writeFileSync(JSONOUT, JSON.stringify({ base: BASE, coverage, missing, results: [...results.values()].map(({ rule, checked, fails }) => ({ id: rule.id, checked, fails })) }, null, 1));
} catch (e) {
  failed = true; console.error(e);
} finally { stop(); }
process.exit(failed ? 1 : 0);
