# front-edge — isolation of the sites on rw-front-web

REQ-008 D3/D4, REQ-009 §7 S5, sites#495. Run by Sergei or George on the server, each step after a yes.
Runbook with the order of steps, checks and rollback: ssot `docs/80_operations/ops-front-edge-isolation.md`.

| File | What |
|---|---|
| `bin/site-net.sh <key> <subnet> [--yes]` | D3: network `edge_<key>` for one site, the tunnel connected to it (never as its default route) |
| `bin/site-egress.sh status\|apply\|off\|report` | D4: outbound filter for the site subnets (`mode log` → `mode enforce`) |
| `site-egress.conf.example` | the config, to `/etc/site-egress.conf` |
| `systemd/site-egress.service` | reapplies the filter at boot and after every Docker restart |
| `test/front-edge.test.sh` | 30 checks in a throw-away Docker-in-Docker; no server touched |

HP moves onto its network with `HP_EDGE_NETWORK=edge_hp` in `/opt/ealida/hp-site/.env` (see `apps/hp/docker-compose.yml`).
