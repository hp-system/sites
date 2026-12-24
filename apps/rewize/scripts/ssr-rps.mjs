// ssr-rps.mjs — the phase-4 load test (plan readiness-20261218-plan-rewize-ssr §5 phase 4, sites #641): a fixed rate of
// requests (open loop: a request leaves every 1/rps s whether or not the last one answered) over a mixed sample of the
// SSR matrix, GR and other visitors at random, against a running server; best against the image in a 512 MB
// container (ssr-load.mjs's header has the docker commands; use a port in your allowed range).
//   node scripts/ssr-rps.mjs http://127.0.0.1:4461 [--rps 20] [--seconds 300] [--sample 1000] [--warm] [--container rw-ssr]
//   --sample N   N matrix URLs drawn with a fixed seed, every type in its matrix share (× 2 sets ≤ the cache's 3,000 entries)
//   --warm       first render every sampled URL once per set, one at a time (the «warm cache» run); else cold
//   --container  also read the container's memory from `docker stats` every 2 s (peak reported)
// Prints: status counts, latency p50/p95/p99 (ms), fallbacks and renders during the run (/healthz), peak RSS.
import { execFile } from 'node:child_process';
import { buildMatrix } from './ssr-matrix.mjs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const base = argv.find((a) => /^https?:/.test(a));
if (!base) { console.error('usage: ssr-rps.mjs <base url> [--rps 20] [--seconds 300] [--sample 1000] [--warm] [--container name]'); process.exit(2); }
const RPS = Number(opt('rps', 20)), SECONDS = Number(opt('seconds', 300)), N = Number(opt('sample', 1000));
const container = opt('container', '');

let seed = 0x5eed1234;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const all = buildMatrix();
const shuffled = all.map((e) => [rand(), e]).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
const sample = shuffled.slice(0, Math.min(N, all.length));
const COUNTRIES = ['GR', 'US'];
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
const health = async () => (await (await fetch(base + '/healthz')).json()).ssr;

let memPeak = 0;
const docker = () => new Promise((ok) => execFile('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}', container], (e, out) => {
  const m = /([\d.]+)\s*(MiB|GiB)/.exec(String(out || ''));
  if (m) memPeak = Math.max(memPeak, Number(m[1]) * (m[2] === 'GiB' ? 1024 : 1));
  ok();
}));
const memTimer = container ? setInterval(docker, 2000) : null;

if (argv.includes('--warm')) {
  const t = Date.now();
  for (const c of COUNTRIES) for (const e of sample) await (await fetch(base + e.url, { headers: { 'cf-ipcountry': c } })).text();
  console.log(`warmed ${sample.length * 2} pages in ${Math.round((Date.now() - t) / 1000)} s`);
}

const h0 = await health();
const ms = [], byType = {}, status = {};
let errors = 0, sent = 0, inflight = 0, maxInflight = 0;
const t0 = Date.now();
await new Promise((done) => {
  const total = RPS * SECONDS;
  const tick = setInterval(() => {
    // as many as the clock says are due (a timer can fire late on a busy machine)
    const due = Math.min(total, Math.floor(((Date.now() - t0) / 1000) * RPS)) - sent;
    for (let i = 0; i < due; i++) {
      sent++;
      const e = sample[Math.floor(rand() * sample.length)];
      const c = COUNTRIES[Math.floor(rand() * 2)];
      const t = performance.now();
      inflight++; maxInflight = Math.max(maxInflight, inflight);
      fetch(base + e.url, { headers: { 'cf-ipcountry': c } }).then(async (r) => {
        await r.text();
        const d = performance.now() - t;
        ms.push(d); (byType[e.type] ??= []).push(d);
        status[r.status] = (status[r.status] || 0) + 1;
      }, () => { errors++; }).finally(() => { inflight--; if (sent >= total && inflight === 0) { clearInterval(tick); done(); } });
    }
  }, 10);
});
const h1 = await health();
if (memTimer) { clearInterval(memTimer); await docker(); }
const d = (k) => (h1[k] ?? 0) - (h0[k] ?? 0);
const report = {
  rps: RPS, seconds: SECONDS, sample: sample.length, warm: argv.includes('--warm'), sent, errors, status, maxInflight,
  ms: { p50: pct(ms, 0.5), p95: pct(ms, 0.95), p99: pct(ms, 0.99), max: pct(ms, 1) },
  msByType: Object.fromEntries(Object.entries(byType).map(([t, xs]) => [t, { n: xs.length, p50: pct(xs, 0.5), p95: pct(xs, 0.95) }])),
  fallbacks: d('fallback'), fallbackPct: Math.round((d('fallback') / Math.max(1, sent)) * 10000) / 100,
  renders: d('renders'), cacheHits: d('cacheHits'), stale: d('stale'), queueFull: d('queueFull'),
  peakRssMb: h1.peakRssMb, rssMbNow: h1.rssMb, containerPeakMiB: container ? Math.round(memPeak) : undefined, worker: h1.worker,
};
console.log(JSON.stringify(report, null, 1));
const fivexx = Object.entries(status).filter(([s]) => Number(s) >= 500).reduce((a, [, n]) => a + n, 0);
console.log(`checks: 5xx ${fivexx} (0) · p95 ${report.ms.p95} ms (warm < 300) · RSS peak ${report.peakRssMb} MB (< 400) · fallbacks ${report.fallbackPct} % (< 1)`);
