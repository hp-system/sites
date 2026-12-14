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
