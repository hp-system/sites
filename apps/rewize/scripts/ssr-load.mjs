// ssr-load.mjs — renders the whole SSR matrix once per listing set, sequentially, against a running server, and prints
// the server's own counters (/healthz ssr: renderer ms per page, peak RSS, fallbacks). For the memory target the
// server should be the image itself (sites #575):
//   docker build -t rewize-site:ssr . && node scripts/make-fixture.mjs --gr
//   MSYS_NO_PATHCONV=1 docker run -d --name rw-ssr --memory 512m -p 4487:80 -e RW_SSR=1 \
//     -e FIXTURE_DOCS=/fx/crm-docs-gr.json -v "$PWD/fixtures:/fx:ro" rewize-site:ssr
//   FIXTURE_DOCS=fixtures/crm-docs-gr.json node scripts/ssr-load.mjs http://127.0.0.1:4487 [--quick] [--types property]
//   docker rm -f rw-ssr
import { buildMatrix } from './ssr-matrix.mjs';

const argv = process.argv.slice(2);
const base = argv.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:4487';
const ti = argv.indexOf('--types');
const types = ti > -1 ? new Set(argv[ti + 1].split(',')) : null;
const matrix = buildMatrix({ quick: argv.includes('--quick') }).filter((e) => !types || types.has(e.type));
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
const ms = {};
const t0 = Date.now();
let n = 0, peak = 0;
for (const country of ['GR', 'US']) {
  for (const e of matrix) {
    const t = performance.now();
    const r = await fetch(base + e.url, { headers: { 'cf-ipcountry': country } });
    await r.text();
    (ms[e.type] ??= []).push(performance.now() - t);
    if (++n % 250 === 0) {
      const h = await (await fetch(base + '/healthz')).json();
      peak = Math.max(peak, h.ssr.peakRssMb);
      console.log(`${n}/${matrix.length * 2}: peak RSS ${h.ssr.peakRssMb} MB, now ${h.ssr.rssMb} MB, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}
const h = await (await fetch(base + '/healthz')).json();
console.log('request ms on a cold cache (type n p50 p95):');
for (const [t, xs] of Object.entries(ms)) console.log(`  ${t.padEnd(14)} ${String(xs.length).padStart(5)} ${String(pct(xs, 0.5)).padStart(6)} ${String(pct(xs, 0.95)).padStart(6)}`);
console.log(`renderer ms per page: ${JSON.stringify(h.ssr.ms)}`);
console.log(`peak RSS ${Math.max(peak, h.ssr.peakRssMb)} MB; renders ${h.ssr.renders}, fallbacks ${h.ssr.fallback}, 404 ${h.ssr.notFound} (as today ${h.ssr.notFoundAsToday}), exists mismatch ${h.ssr.existsMismatch}, cache ${h.ssr.entries} entries ${Math.round(h.ssr.bytes / 1048576)} MB; ${Math.round((Date.now() - t0) / 1000)} s`);
