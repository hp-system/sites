# apps/rewize — rewize.com: Theo's site on the CRM

Decision [[D-20261211-SS-1]], plan `ssot/docs/10_governance/plans/plan-rewize-site-on-ealida.md`.

| Path | What |
|---|---|
| `theo/` | Theo's `site/` from `hp-system/ReWize-new-site` at `THEO_COMMIT`, **unchanged**. Never edit it: CI checks every file against `theo.sha256`. |
| `scripts/sync-theo.sh <commit>` | the only way to update `theo/` (needs a clone of ReWize-new-site next to `sites`) |
| `src/` | the server: serves Theo's pages, adds the robots guard and the bridge script; later the CRM routes |
| `bridge/` | browser script loaded before Theo's scripts: in live mode it implements his `RWData` seam through `/rw-api/*` |
| `Dockerfile`, `docker-compose.yml` | container `rewize-site`, port 80, network `edge_rewize`, `site.env` on the server only |

Run locally: `pnpm install && pnpm dev` → http://localhost:4340/ . Build and test: `pnpm build && pnpm test`.

Pages by their file names (`/list.html`, `/property.html?id=…`), never indexable before stage 6.
- **Data** (stage 2): `/data/listings.json`, `/data/est.json`, `/data/property/<id>.json` from `pubdb_rewize` in Theo's
  shapes (`src/lib/crm-listing.ts`; every CRM field read is in `src/lib/crm-contract.ts`). No public DB → his demo files;
  `FIXTURE_DOCS=fixtures/crm-docs.json` (made by `scripts/make-fixture.mjs`) → CRM-shaped data locally.
- **Live** (stage 3, `RW_LIVE=1` + `SITE_KEY`): sign-in by code, favourites, saved searches and forms go to the CRM
  through `src/pages/rw-api/[op].ts`; the member ticket is an HttpOnly cookie `rw_member`; the member's state is put in
  the page (`window.RWLive`) and written into Theo's localStorage keys by `bridge/bridge.js`. What the CRM lacks answers
  `unavailable` (REQ-011 draft §D). Off → Theo's demo answers everything.
- Tests: `pnpm test` = hashes, adapter (Theo's own filters on CRM data), server (demo + CRM-shaped data), live (fake CRM).
  `KEEP=1 node scripts/test-live.mjs` leaves the live site and fake CRM running for a browser check (code `123456`).

## Server rendering (SSR, plan `readiness-20261218-plan-rewize-ssr`: phase 2 sites #575, phase 3 #640, phase 4 #641)
Off by default; production behaviour is unchanged until `RW_SSR=1`.
- `src/lib/ssr/`: `renderer.ts` runs Theo's own scripts in jsdom (parser replayed in document order, then a rehearsal
  run on its own result), `shims.ts` (in-process `fetch` through `src/lib/data-local.ts`, empty storage, desktop
  `matchMedia`, Leaflet no-op), `transplant.ts` (rendered DOM → HTML with his template's scripts), `cache.ts` (LRU,
  one render per key, queue of one), `ssr.ts` (flags, cache key, fallback, `/healthz` counters).
- Flags: `RW_SSR=0|1`; `RW_SSR_PAGES=property,list,…` (public pages only; the panel pages are never rendered:
  member-only, robots-disallowed, ~13 s p95 in a browser); `RW_SSR_TIMEOUT_MS=2500`. Test only:
  `RW_SSR_TEST_FIXED_TIME` (the oracle's clock), `RW_SSR_DEBUG=1` (log renderer warnings).
- The listing set is the visitor's (`cf-ipcountry` GR → the Greek set), and the cache keeps GR and the rest apart.
- Tests: `pnpm test` runs `scripts/test-ssr.mjs --quick` (unit tests + T-SSR-1…9 on ~40 URLs, a few minutes, needs
  Chrome/Edge or `CHROME_PATH`). The full matrix (3,089 URLs × 2 viewports × 2 countries, several hours):
  `pnpm build && pnpm test:ssr` (options `--types property,list`, `--workers 6`, `--reuse <tag>` to compare saved runs).
  Results and a JSON report go to `test-results/ssr-baseline/` (git-ignored). Allowed differences, each with its
  reason: `scripts/ssr-allow.json`. GR data: `node scripts/make-fixture.mjs --gr` (`fixtures/crm-docs-gr.json`).
- Memory: the image sets `NODE_OPTIONS="--expose-gc --max-semi-space-size=4 --max-old-space-size=320"` (Dockerfile);
  `ssr.ts` runs a full collection when the render queue is idle. Load check against the image in a 512 MB container,
  every matrix URL for GR and the rest, one at a time: `scripts/ssr-load.mjs` (its header has the commands).
- Status codes (phase 3, sites #640): with `RW_SSR=1` a listing (not in the visitor's set), area, article or blog
  category that is not there answers **404** with `noindex` (`src/lib/ssr/exists.ts` from the data; Theo's
  `RWSeo.notFound` where his script resolves the subject itself, the seo pages). Listing and article not-found states
  are server-rendered; area and seo ones cannot run again on their own result, so his page is served, with 404.
  `/healthz` `ssr.notFound`, `notFoundAsToday`, `existsMismatch`. Unknown paths keep the plain 404.
- Pages served as today's page: black-friday (its script cannot run on its own result), and a slow page in
  `ssr-allow.json` whose render ran past the budget (the failure is cached for its key).
- `test-ssr.mjs --raw-only`: no browser; status, head and script checks on every matrix URL (minutes, not hours).
  `RW_TEST_PORT_BASE=<n>` runs every test server on ports n, n+1, … (a machine where the defaults are taken).
- The renderer fails a render (→ today's page) on any error of his scripts, unhandled promise rejections included,
  in either pass. A title his scripts build from the starting title (list, blog page N) gets an inline
  `<script data-rw-ssr="title">` that puts the template's title back as the parser reads it.
- Render worker (phase 4, sites #641): renders run in a `worker_threads` worker (`src/lib/ssr/worker.ts`, bundled to
  `dist/server/ssr-worker.mjs` by `scripts/build-worker.mjs`; `pool.ts`) with its own heap ceiling
  (`RW_SSR_WORKER_HEAP_MB`, 192). It is replaced after `RW_SSR_WORKER_RENDERS` (300) renders, or when its heap after a
  render is above `RW_SSR_WORKER_RECYCLE_MB` (140), and stopped when a script runs past the budget. The server's event
  loop stays free. `RW_SSR_WORKER=0` renders in the server's thread (as in phase 2). `/healthz` `ssr.worker`.
- Stale-while-revalidate: when the data version changes, a page's older render is served at once and rendered again
  once, in the background, after the waiting requests. A new day is never served stale, and a failed render never is.
  `/healthz` `ssr.stale`, `backgroundRenders`, `backgroundDropped`, `pending`.
- Pre-warm (`RW_SSR_PREWARM=0` turns it off): at start and on every new data version or day, for both sets and both
  languages, the server renders in the background the home, list pages 1–5, areas and every area, prices, blog, and
  the search pages last served as indexable. `/healthz` `ssr.prewarm`.
- Load at a fixed rate against the image: `scripts/ssr-rps.mjs --rps 20 --seconds 300 [--warm] [--container <name>]`
  (status counts, p50/p95/p99, fallbacks, peak RSS, docker stats).
- `bridge/bridge.js` on server-rendered pages only: JSON-LD de-duplication, and on a phone the app bar's 56 px held
  at the top until his app.js draws the bar (else the drawn content jumps down: CLS).

## Clean addresses (`RW_CLEAN_URLS=1`, plan `readiness-20261218-plan-rewize-ssr` phase 5, sites #642)
Off by default: with it off every page keeps its file-name address (`/property.html?id=…`), as today.
- `bridge/links.js`: rewize.com's addresses both ways, one file for the server and the browser: `clean(page, query,
  lang)` → `/akinito/<id>`, `/en/properties/for-sale/athens`, …; `route(path)` → Theo's page and its parameters (the
  path decides the language); `href(link)` → the clean form of a link of his design. Its tables come from his own files
  (`src/lib/routes.ts`: `RWSeo.routes/docs/EN_KIND/EN_PLACE` from `rw-seo.js`, the blog and guide data, `RWDoc.doc`
  in `legal.js`/`order.js`); the member pages are `/panel/<name>` and `/en/panel/<name>` (his robots.txt).
- A clean address serves his page with `<base href="/">`, `window.RWRouteInit` and `/_rw/routes.js` before the bridge.
  The bridge defines `window.RWRoute`, his own seam in `rw-route.js`, so his scripts read the parameters from the path
  and `setParams` writes the clean address. His links keep his own href in the page, because his scripts find and
  read links by it (`bf-window.js`, `doc.js`, `rw-seo.js`, `app.js`, `panel.js`); a link takes its clean address when
  it is used (mousedown, touch, focus), so it is followed or copied at that address with no redirect. The server render
  writes the clean address in each href of the HTML for crawlers (`routes.ts` `cleanLinks`) and keeps his in
  `data-rw-href`; the bridge puts his back as the page is parsed, before his scripts run (C-4 found the first design,
  which rewrote every href at load, broke his Black Friday menu link and his breadcrumbs).
- `src/middleware.ts` answers the old forms with one 301 to the final address, the query kept (REDIRECTS.md §2): `www`,
  a trailing slash, upper case, `/el/…`, `/property/<id>`, `/blog`, `*.html?…`, `?lang=`, the list's `limit`/`order`,
  an article under another category. `/index.html` and `/index.php` answer 404.
- Test: `node --experimental-strip-types scripts/test-clean-urls.mjs [--quick] [--no-browser] [--map-only]`. It checks
  the mapping of every matrix page both ways and the 301 forms. On the server it checks the status and tag order of
  each address, then every internal link of every server-rendered page (200 or 404, never a redirect). In a browser
  it checks the same visible text and head at the clean and the file-name address, on desktop and phone.
- Sitemaps (phase 6, sites #643; only with `RW_CLEAN_URLS=1`, else 404 as today): `/sitemap.xml` is the index of
  `sitemap-pages`, `-listings`, `-areas`, `-search`, `-blog`. `/sitemap-categories.xml`, the name in Theo's robots.txt,
  serves the same addresses as `-search` (`src/lib/sitemaps.ts`). Each address carries its el/en/x-default pair where
  one exists, and a real `lastmod`: a listing's `updatedAt`, an article's `updated` or `date`, the catalogue's
  `changedAt` day for the hubs. The pages his scripts can mark noindex are left out when his server render says
  noindex or 404: search pages under three listings, blog categories under three articles, thin English guides
  (`ssr.ts probe`). The pre-warm renders those pages after each data change; a page past the request budget gets one
  render with a longer budget, for its head only. robots.txt stays his file on production and closed elsewhere.
- llms.txt (REDIRECTS.md §6, «keep it generated»; only with `RW_CLEAN_URLS=1`, else his static file byte for byte):
  `src/lib/llms.ts` serves his `theo/llms.txt` with two parts drawn from the catalogue the sitemaps use. His figures
  line («Catalogue on <date>: N listings (S for sale, R for rent) in P prefectures; most in A (n), B (n) and C (n).»)
  takes the counts of the full set and the catalogue's `changedAt` day (on a fixture, its newest listing's day). A line
  is kept only when every rewize.com address on it is in the sitemaps, so a search page that is noindex or not rendered
  yet drops out. The English names of the CRM's Greek prefectures are in `src/lib/prefectures-en.ts`, each with its
  source: the Latin slug on his site (seo.js `OWN`, rw-seo.js `EN_PLACE`), else the official English name (Sergei,
  2026-12-25). When one of the three named has no name there, his file is served and the log names it. With no
  catalogue (his demo files) it is his file.
- Test: `node --experimental-strip-types scripts/test-sitemaps.mjs [--sample N]`. It checks valid XML, then that every
  address answers 200, is indexable and has itself as canonical, that the pairs go both ways, that each search page
  or category left out is noindex or 404, and robots.txt's `Sitemap:` lines.
- Test: `node --experimental-strip-types scripts/test-llms.mjs` (in `pnpm test`). With the flags off, llms.txt is his
  file byte for byte. With them on: text/plain utf-8; every line is his, in his order; a line left out is a noindex or
  404 search page; the figures line equals the fixture counted by the test; every prefecture of the data has a name
  (a new one fails by name); every address answers 200 and is in the sitemaps.
- Old rewize.com addresses (phase 7, sites #644): `scripts/sync-theo.sh` also copies his `docs/REDIRECTS.md` and
  `docs/redirects/*` into `redirects/`, unchanged (`redirects.sha256`, checked by `check-theo.mjs` like `theo/`).
  `src/lib/redirects.ts` reads the 301 rows of his two CSVs. The middleware answers each with one 301 to its new
  address, the query kept, in the same hop as the forms above. Listing numbers are not mapped: an id in the catalogue
  answers 200, any other 404 (REDIRECTS §2), until the CRM's decision on the old ids (B4) and the sold pages (§4).
- Test: `node --experimental-strip-types scripts/test-redirects.mjs [--strict]`. It asks every row of the CSVs and
  every address of his live sitemap of 2026-12-16 once, on a fixture with the old listing numbers. Each must answer
  its expected status in one hop.

## Deploy on rw-front-web (Sergei's team)
The ReWize site is deployed by us, never by George's side ([[D-20261211-SS-1]]). George's side prepares what it needs
(REQ-012 P11): `site.env` with the ReWize key, `public-db.env` from `new-site.sh`, the networks `edge_rewize` (with
the tunnel) and `pubnet_rewize` (with `public-db`), the Access-protected route `rewize-new.rewize.app`.

From a clone of `hp-system/sites`, Git Bash, with `ssh rw-front-web` working:
```
apps/rewize/scripts/deploy.sh <commit>          # read-only preflight: every file, mode and network above
apps/rewize/scripts/deploy.sh <commit> --yes    # ship, archive the old folder, build, start, check
```
- `docker-compose.yml` wires the mirror: `public-db.env`, network `pubnet_rewize` (`gw_priority -1`, so the default
  route stays on `edge_rewize`), `PUBLIC_DB_HOST=public-db`, the CA from `/opt/hp-public-db/tls/ca.crt` read-only.
- `RW_LIVE=1` is written to `.env` by the script; live mode still stays off without `SITE_KEY`.
- Checks: container up; home 200; `data/listings.json` count is a number other than Theo's demo 1096 (else the
  mirror is not read); no `public DB` errors; the public host answers 302 (Access); HP 200.
- Rollback: `docker compose stop` in `/opt/rewize-site`, move `/opt/_archive/rewize-site-<time>` back, `up -d`.
- Nothing is printed from `site.env` or `public-db.env`: the preflight checks names and modes only.
