#!/bin/sh
# site-net.sh — give one site its own Docker network on rw-front-web, shared only with the Cloudflare tunnel
# (REQ-008 D3, REQ-009 §7 S5). Run as root on rw-front-web by Sergei or George.
#
#   site-net.sh <key> <subnet>          # prints the plan, changes nothing
#   site-net.sh <key> <subnet> --yes    # does it
#   e.g. site-net.sh hp 172.31.10.0/24 --yes
#
# What it does, idempotent (a second run changes nothing):
#  1. creates the bridge network `edge_<key>` with that subnet (label front.site=<key>); an existing one with a
#     different subnet is an error, never changed;
#  2. connects the tunnel container (TUNNEL_CONTAINER, default ealida-tunnel-1) to it, so the tunnel reaches the
#     site by its service name while the site no longer shares a network with anything else.
# Step 2 is a runtime connection: it survives restarts and reboots, but not a re-creation of the tunnel by
# compose. The lasting form is two lines in the tunnel's compose file (George's), printed at the end.
# The site moves onto the network by its own compose (apps/hp: HP_EDGE_NETWORK=edge_<key> in its .env).
# Undo: point the site back (HP_EDGE_NETWORK unset, `docker compose up -d`); the network may stay (R-001).
set -eu
KEY=${1:-}; NET=${2:-}; GO=${3:-}
T=${TUNNEL_CONTAINER:-ealida-tunnel-1}
die() { echo "site-net: $*" >&2; exit 1; }
echo "$KEY" | grep -Eq '^[a-z][a-z0-9]{1,19}$' || die "key: lower-case letters and digits, 2-20, e.g. hp"
echo "$NET" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$' || die "subnet like 172.31.10.0/24"
N="edge_$KEY"

have=$(docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' "$N" 2>/dev/null || true)
[ -z "$have" ] || [ "$have" = "$NET" ] || die "$N exists with subnet $have, not $NET; nothing changed"
docker inspect "$T" >/dev/null 2>&1 || die "tunnel container $T not found (set TUNNEL_CONTAINER)"
joined=$(docker inspect -f "{{if index .NetworkSettings.Networks \"$N\"}}yes{{end}}" "$T")

echo "Plan for site '$KEY':"
if [ -n "$have" ]; then echo "  network $N ($NET): exists"; else echo "  network $N ($NET): create"; fi
if [ "$joined" = yes ]; then echo "  tunnel $T on $N: already"; else echo "  tunnel $T on $N: connect"; fi
[ "$GO" = "--yes" ] || { echo "Nothing changed. Add --yes to do it."; exit 0; }

[ -n "$have" ] || docker network create --driver bridge --subnet "$NET" --label "front.site=$KEY" "$N" >/dev/null
# gw-priority -1: the tunnel never takes its default route through the site's network (it would fall under
# the site's outbound filter and lose Cloudflare)
[ "$joined" = yes ] || docker network connect --gw-priority -1 "$N" "$T"
echo "Done: $N ($NET), tunnel connected."
cat <<NOTE
Lasting form for the tunnel (George's compose file, service 'tunnel'):
  services:
    tunnel:
      networks:
        default: {}
        $N: { gw_priority: -1 }
  networks:
    $N: { external: true }
NOTE
