# front-edge — isolation of the sites on rw-front-web

REQ-008 D3/D4, REQ-009 §7 S5, sites#495. Run by Sergei or George on the server, each step after a yes.
Runbook with the order of steps, checks and rollback: ssot `docs/80_operations/ops-front-edge-isolation.md`.

| File | What |
|---|---|
| `bin/site-deploy.sh <site> <tag> [--yes]` · `--check` · `--rollback --yes` | **site standard** (sites #528): one deploy for every site, from Sergei's machine — preflight, rollback image tag (kept when the same label is deployed again; `--rollback` refuses without its image, sites #622; test: `test/site-deploy.test.sh`), archive of the old folder, build, checks of the standard (read-only, no capabilities, no-new-privileges, memory/process limits, networks, pages, the other sites). `--check` audits a running site. ssot `ops-site-standard` |
| `bin/front-backup.sh` + `systemd/front-backup.{service,timer}` | nightly 02:30 UTC archive of the server's own data (volumes, `pubdb*` dumps, site env and key files, egress and alerts config, public-db TLS) into `/var/backups/front/nightly`, 7 kept (sites #537) |
| `bin/front-backup-serve` | forced command of the `site-backup` key: `list` / `get front-YYYYMMDD.tar.gz` only. Sergei's PC pulls hourly into `elida\server-backups\rw-front-web\nightly` (30 kept), Synology Drive → NAS |
| `bin/site-net.sh <key> <subnet> [--yes]` | D3: network `edge_<key>` for one site, the tunnel connected to it (never as its default route) |
| `bin/site-egress.sh status\|apply\|off\|report` | D4: outbound filter for the site subnets (`mode log` → `mode enforce`) |
| `bin/site-net-guard.sh` | puts the tunnel back on every `front.site` network when compose re-created it (until G1, George's compose) |
| `systemd/site-net-guard.{service,timer}` | runs the guard every 30 s |
| `site-egress.conf.example` | the config, to `/etc/site-egress.conf`: both sites, `mode enforce` since 2026-12-16 (DNS, the CRM, Cloudflare on 443) |
| `systemd/site-egress.service` | reapplies the filter at boot and after every Docker restart |
| `test/front-edge.test.sh` | 36 checks in a throw-away Docker-in-Docker; no server touched |

HP moves onto its network with `HP_EDGE_NETWORK=edge_hp` in `/opt/ealida/hp-site/.env` (see `apps/hp/docker-compose.yml`).
