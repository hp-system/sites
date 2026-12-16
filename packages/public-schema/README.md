# public-schema — the public DB contract `public_v1`

The CRM publishes guest-safe data into the public DB on the cloud server (rw-front-web, container
`public-db`, database `pubdb`); the sites read only that DB, never the CRM database
(plan: ssot `plan-p3-public-db-whitelabel`; decisions D-174, D-20261020-GT-2, D-20261109-SS-1).

| Path | What |
|---|---|
| `sql/001_public_v1.sql` | schema `pub` (base tables, written only by `sync_writer`) and `public_v1` (views the sites read), grants. Idempotent; applied by `postgres` on `pubdb`. |
| `sql/002_lead_inbox.sql` | the lead inbox (D-20261216-SS-1): schema `inbox`, table `inbox.lead`; the site's `site_<key>_leads` may only INSERT, the CRM's `lead_reader` reads and marks rows taken, empties the body 30 days later; guards against a site setting CRM columns, a body over 32 KB, and more than 5000 open rows. Applied per site database by `bin/lead-inbox.sh`. |
| `bin/lead-inbox.sh <key> <subnet> <env file> [--yes]` | sets up one site's inbox: role, password into the env file (`LEAD_DB_*`), sql/002, pg_hba lines; plan without `--yes`. Test: `test/lead-inbox.test.sh` (throw-away postgres like `public-db`, incl. the sites' writer end to end). |
| `sync/` | **interim** sender on rw-core: reads the CRM guest feed `/api/site/properties` for everyone and for Greece every 2 min and pushes it into `pub.property` over WireGuard + TLS. Replaced by the CRM's own outbox worker later. |

Rules: only what the CRM guest feed shows a visitor is stored here; secret-portfolio rows carry
`visibility` above `guest` and only the locked card's fields; member-tier data stays on the CRM API.
Secrets live only in the servers' env files.
