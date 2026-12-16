#!/bin/sh
# front-edge.test.sh — tests site-net.sh, site-net-guard.sh and site-egress.sh in a throw-away Docker-in-Docker (no server touched).
#   sh packages/front-edge/test/front-edge.test.sh        (needs Docker; KEEP=1 keeps the container)
# Inside: a fake tunnel and a fake kaek on the old shared network, a fake CRM listening on 10.90.0.1:3020
# (dummy interface), the HP stand-in moved to edge_hp. Checks D3 (isolation) and D4 (log, enforce, off).
set -eu
HERE=$(cd "$(dirname "$0")/.." && pwd)
D=front-edge-test-$$
ok=0; bad=0
pass() { ok=$((ok+1)); echo "ok   $*"; }
fail() { bad=$((bad+1)); echo "FAIL $*"; }
x() { docker exec "$D" sh -c "$1"; }
cleanup() { [ "${KEEP:-}" = 1 ] || docker rm -f "$D" >/dev/null 2>&1 || true; }
trap cleanup EXIT

export MSYS_NO_PATHCONV=1
docker run -d --privileged --name "$D" -v "$HERE:/fe:ro" docker:29-dind >/dev/null
for i in $(seq 1 60); do x 'docker info >/dev/null 2>&1' && break; sleep 1; done
x 'cp /fe/bin/*.sh /usr/local/sbin/ && apk add -q --no-cache bash >/dev/null 2>&1 || true'
x 'docker pull -q alpine:3.20 >/dev/null'

# the front server as it is today: tunnel, kaek and the site share one network; a mirror network
x 'docker network create old_shared >/dev/null && docker network create --subnet 172.30.0.0/24 public_db >/dev/null'
x 'docker run -d --name tunnel --network old_shared alpine:3.20 sleep 1d >/dev/null'
x 'docker run -d --name kaek --network old_shared alpine:3.20 sh -c "nc -lk -p 8080 -e echo kaek" >/dev/null'
x 'docker run -d --name mirror --network public_db --ip 172.30.0.10 alpine:3.20 sh -c "nc -lk -p 5432 -e echo db" >/dev/null'
# the CRM: 10.90.0.1:3020 on the "host" (dummy interface, like wg0)
x 'ip link add wg0 type dummy && ip addr add 10.90.0.1/24 dev wg0 && ip link set wg0 up'
x '(nc -lk -p 3020 -s 10.90.0.1 -e echo crm >/dev/null 2>&1 &) ; sleep 1'
x 'docker run -d --name site --network old_shared alpine:3.20 sh -c "nc -lk -p 4331 -e echo site" >/dev/null && docker network connect public_db site'
reach() { x "docker exec $1 nc -z -w 4 $2 $3" >/dev/null 2>&1; }

reach site kaek 8080 && pass "before: site reaches kaek (the D3 problem)" || fail "before: site should reach kaek"

# --- site-net.sh
x 'TUNNEL_CONTAINER=tunnel site-net.sh hp 172.31.10.0/24' | grep -q "Nothing changed" && pass "site-net dry run" || fail "site-net dry run"
x 'docker network inspect edge_hp >/dev/null 2>&1' && fail "dry run created the network" || pass "dry run changed nothing"
x 'TUNNEL_CONTAINER=tunnel site-net.sh hp 172.31.10.0/24 --yes >/dev/null' && pass "site-net --yes" || fail "site-net --yes"
x 'TUNNEL_CONTAINER=tunnel site-net.sh hp 172.31.10.0/24 --yes' | grep -q "already" && pass "site-net idempotent" || fail "site-net idempotent"
x 'TUNNEL_CONTAINER=tunnel site-net.sh hp 172.31.99.0/24 --yes 2>&1' | grep -q "exists with subnet" && pass "site-net refuses another subnet" || fail "site-net other subnet"
x 'site-net.sh HP 172.31.10.0/24 2>&1' | grep -q "key:" && pass "site-net refuses a bad key" || fail "site-net bad key"
# the site moves (what HP_EDGE_NETWORK=edge_hp + compose up does): network edge_hp + public_db, off old_shared
x 'docker network connect --alias hp-site edge_hp site && docker network disconnect old_shared site'
x 'docker exec tunnel ip route' | grep -q "^default via 172.31.10" && fail "tunnel default route goes through edge_hp" || pass "tunnel keeps its own default route"
reach tunnel hp-site 4331 && pass "after: tunnel reaches the site by name" || fail "after: tunnel -> site"
reach site kaek 8080 && fail "after: site still reaches kaek" || pass "after: site cannot reach kaek"
reach site 172.30.0.10 5432 && pass "after: site reaches its mirror" || fail "after: site -> mirror"
reach site 10.90.0.1 3020 && pass "after: site reaches the CRM" || fail "after: site -> CRM"
reach site 1.1.1.1 443 && pass "before D4: site reaches the internet" || fail "before D4: internet (no egress in the test box?)"

# --- site-net-guard.sh: compose re-creates the tunnel → it loses edge_hp; the guard puts it back
x 'TUNNEL_CONTAINER=tunnel site-net-guard.sh' | grep -q . && fail "guard: talks when nothing is missing" || pass "guard: quiet when nothing is missing"
x 'docker network disconnect edge_hp tunnel'
reach tunnel hp-site 4331 && fail "guard: tunnel still reaches the site after losing edge_hp" || pass "guard: re-created tunnel lost the site"
x 'TUNNEL_CONTAINER=tunnel site-net-guard.sh' | grep -q "reconnected" && pass "guard: reconnects" || fail "guard: no reconnect"
reach tunnel hp-site 4331 && pass "guard: tunnel reaches the site again" || fail "guard: tunnel -> site"
x 'docker exec tunnel ip route' | grep -q "^default via 172.31.10" && fail "guard: default route moved to edge_hp" || pass "guard: tunnel keeps its own default route"
x 'TUNNEL_CONTAINER=nope site-net-guard.sh' && pass "guard: no tunnel = no error" || fail "guard: fails without a tunnel"

# --- site-egress.sh
x 'printf "mode log\nsite hp 172.31.10.0/24\nsite hp 172.30.0.0/24\nallow dns\nallow 10.90.0.1/32 tcp 3020\n" > /etc/site-egress.conf'
x 'site-egress.sh apply >/dev/null' && pass "egress apply (log)" || fail "egress apply (log)"
n1=$(x 'iptables -S | wc -l'); x 'site-egress.sh apply >/dev/null'; n2=$(x 'iptables -S | wc -l')
[ "$n1" = "$n2" ] && pass "egress apply idempotent ($n1 rules)" || fail "egress apply not idempotent ($n1 vs $n2)"
[ "$(x 'iptables -S DOCKER-USER | grep -c SITE-EGRESS')" = 2 ] && pass "two hooks (edge + mirror subnet)" || fail "hooks count"
reach site 1.1.1.1 443 && pass "log: internet still open" || fail "log: internet closed"
x 'iptables -L SITE-EGRESS -n -v | grep LOG' | awk '{exit !($1>0)}' && pass "log: the attempt was logged" || fail "log: nothing logged"
x 'site-egress.sh status' | grep -q "mode: log" && pass "status shows mode log" || fail "status mode"

x 'sed -i "s/^mode log/mode enforce/" /etc/site-egress.conf && site-egress.sh apply >/dev/null'
reach site 1.1.1.1 443 && fail "enforce: internet still open" || pass "enforce: internet blocked"
reach site 10.90.0.1 3020 && pass "enforce: CRM allowed" || fail "enforce: CRM blocked"
reach site 172.30.0.10 5432 && pass "enforce: mirror allowed (same bridge)" || fail "enforce: mirror blocked"
reach tunnel hp-site 4331 && pass "enforce: tunnel -> site still works" || fail "enforce: tunnel -> site"
x 'docker exec site nslookup example.com >/dev/null 2>&1' && pass "enforce: DNS works" || fail "enforce: DNS"
reach tunnel 1.1.1.1 443 && pass "enforce: other containers untouched" || fail "enforce: tunnel lost internet"
x 'echo "allow 1.1.1.1/32 tcp 443" >> /etc/site-egress.conf && site-egress.sh apply >/dev/null'
reach site 1.1.1.1 443 && pass "enforce: an allow line opens one host" || fail "enforce: allow line"
x 'sed -i "/^site hp 172.30/d" /etc/site-egress.conf && site-egress.sh apply >/dev/null'
[ "$(x 'iptables -S DOCKER-USER | grep -c SITE-EGRESS')" = 1 ] && pass "a removed subnet is unhooked" || fail "stale hook kept"

x 'site-egress.sh off >/dev/null'
[ "$(x 'iptables -S DOCKER-USER | grep -c SITE-EGRESS')" = 0 ] && pass "off: unhooked" || fail "off: hooks remain"
x 'sed -i "/^allow 1.1.1.1/d" /etc/site-egress.conf'
reach site 8.8.8.8 53 && pass "off: internet open again" || fail "off: still blocked"
x 'iptables -S SITE-EGRESS >/dev/null' && pass "off: chain kept" || fail "off: chain gone"

echo "== $ok ok, $bad failed"
[ "$bad" = 0 ] && echo "ALL OK"
[ "$bad" = 0 ]
