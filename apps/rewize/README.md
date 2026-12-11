# apps/rewize — rewize.com: Theo's site on the CRM

Decision [[D-20261211-SS-1]], plan `ssot/docs/10_governance/plans/plan-rewize-site-on-ealida.md`.

| Path | What |
|---|---|
| `theo/` | Theo's `site/` from `hp-system/ReWize-new-site` at `THEO_COMMIT`, **unchanged**. Never edit it: CI checks every file against `theo.sha256`. |
| `scripts/sync-theo.sh <commit>` | the only way to update `theo/` (needs a clone of ReWize-new-site next to `sites`) |
| `src/` | the server: serves Theo's pages, adds the robots guard and the bridge script; later the CRM routes |
| `bridge/` | browser script loaded before Theo's scripts; later stages connect his pages to the CRM here |
| `Dockerfile`, `docker-compose.yml` | container `rewize-site`, port 80, network `edge_rewize`, `site.env` on the server only |

Run locally: `pnpm install && pnpm dev` → http://localhost:4340/ . Build and test: `pnpm build && pnpm test`.

Stage 1 serves Theo's pages by their file names (`/list.html`, `/property.html?id=…`) on his demo data, never
indexable. Real addresses, CRM data, sign-in and forms come in the next stages of the plan.
