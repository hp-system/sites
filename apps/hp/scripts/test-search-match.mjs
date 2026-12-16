// Saved-search match (sites #525, REQ-013 §5): GET /api/match answers which public listings a saved `q` matches,
// with the list page's own filter (listing.ts matches/queryFromParams), guest data only.
// Starts the stub API (127.0.0.1:4341) and the BUILT site (127.0.0.1:4333). Exit 1 on any FAIL.
// Usage (from apps/hp, after `pnpm build`): node scripts/test-search-match.mjs
import { spawn } from 'node:child_process';
import { startStub } from './stub-api.mjs';

const SITE = 'http://127.0.0.1:4333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

const stub = await startStub({ port: 4341, n: 60, variety: true });
const site = spawn(process.execPath, ['dist/server/entry.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: '4333', EALIDA_API: stub.base, SITE_ENV: 'preview', PUBLIC_ORIGIN: 'https://hp.rewize.app' },
});
for (let i = 0; i < 40; i++) { try { await fetch(SITE + '/robots.txt'); break; } catch { await sleep(250); } }
const m = async (q, extra = '') => (await fetch(`${SITE}/api/match?q=${encodeURIComponent(q)}${extra}`)).json();

try {
  const all = await m('');
  check('empty q = every public listing', all.ok && all.count > 0, `count ${all.count}`);
  const land = await m('category=land');
  const res = await m('category=residency');
  check('category splits the set', land.count > 0 && res.count > 0 && land.count + res.count <= all.count, `${land.count} + ${res.count} ≤ ${all.count}`);
  const cheap = await m('price_max=120000');
  const both = await m('category=residency&price_max=120000');
  check('two filters together narrow further', both.count <= cheap.count && both.count <= res.count, `${both.count}`);
  check('price filter narrows', cheap.count < all.count && cheap.items.every((x) => x.price == null || x.price <= 120000), `${cheap.count}`);
  check('at most 50, newest first', all.items.length <= 50 && all.items.every((x, i, a) => !i || a[i - 1].added >= x.added), `${all.items.length}`);
  const it = all.items[0];
  check('item: ref, link to this host\'s property page (PUBLIC_ORIGIN), card title', it.link.startsWith('https://hp.rewize.app/en/property/') && it.link.endsWith(it.ref) && it.title.length > 0, `${it.link} · ${it.title}`);
  const gr = await m('', '&lang=el');
  check('lang=el: Greek links', gr.items[0].link.includes('/el/') || gr.items[0].link.includes('/gr/') || !gr.items[0].link.includes('/en/'), gr.items[0].link);
  const since = all.items[Math.min(5, all.items.length - 1)].added;
  const s = await m('', `&since=${since}`);
  check('since keeps listings added that day or later', s.items.every((x) => x.added >= since), `${s.count} since ${since}`);
  const big = await m('', '&limit=2000');
  check('limit=2000 gives every match', big.items.length === big.count, `${big.items.length}/${big.count}`);
  check('bad since → 400', (await fetch(`${SITE}/api/match?since=2026-1`)).status === 400);
  const txt = JSON.stringify(all);
  check('guest data only: no coordinates or area keys', !/"lat"|"lng"|"area"|"address"/.test(txt));
} finally {
  site.kill(); stub.server?.close?.();
}
console.log(fails ? `== ${fails} FAILED` : '== all OK');
process.exit(fails ? 1 : 0);
