#!/bin/sh
# deploy.sh — put the ReWize site on rw-front-web, from a commit of hp-system/sites. Run by Sergei from his machine
# (Git Bash), in a clone of hp-system/sites, with `ssh rw-front-web` working (as for HP's releases).
#
#   apps/rewize/scripts/deploy.sh <commit>          # read-only preflight on the server; changes nothing
#   apps/rewize/scripts/deploy.sh <commit> --yes    # ships, builds, starts, checks
#   add --early (before REQ-012 P11): only edge_rewize, Theo's demo data, live mode off (docker-compose.early.yml)
#
# What the server must already have (George's side, REQ-012 P11) — the preflight checks each, by name and mode only:
#   /opt/rewize-site/site.env (600, SITE_KEY) · /opt/rewize-site/public-db.env (600) · /opt/hp-public-db/tls/ca.crt
#   networks edge_rewize (with ealida-tunnel-1) and pubnet_rewize (with public-db).
# Nothing is deleted: the previous folder moves to /opt/_archive/rewize-site-<time>; secrets are never printed.
# Rollback: `ssh rw-front-web 'cd /opt/rewize-site && docker compose stop'`, then move the archived folder back and `up -d`.
set -eu
COMMIT=${1:?usage: deploy.sh <commit> [--early] [--yes]}; shift
GO=; EARLY=
for a in "$@"; do case "$a" in --yes) GO=--yes ;; --early) EARLY=1 ;; *) echo "unknown option $a" >&2; exit 1 ;; esac; done
HOST=${RW_HOST:-rw-front-web}
D=/opt/rewize-site
top=$(git rev-parse --show-toplevel)
full=$(git -C "$top" rev-parse --verify "$COMMIT^{commit}")
git -C "$top" cat-file -e "$full:apps/rewize/Dockerfile" || { echo "no apps/rewize in $full" >&2; exit 1; }
echo "ReWize site from sites $full → $HOST:$D${EARLY:+ (early: demo data, live off)}"

echo "== preflight (read-only)"
ssh "$HOST" "EARLY=$EARLY sh -s" <<PRE
set -u; bad=0
ok() { echo "  ok   \$1"; }; no() { echo "  FAIL \$1"; bad=1; }
mode() { stat -c %a "\$1" 2>/dev/null; }
if [ -n "\$EARLY" ]; then
  [ -d $D ] && ok "$D exists" || ok "$D will be made (mode 700)"
  docker network inspect edge_rewize -f '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null | grep -qw ealida-tunnel-1 && ok "edge_rewize has the tunnel" || no "edge_rewize missing or without ealida-tunnel-1 (site-net.sh rewize 172.31.11.0/24 --yes)"
  echo "  free: \$(free -m | awk 'NR==2{print \$7}') MB available"
  exit \$bad
fi
[ -d $D ] && ok "$D exists (mode \$(mode $D))" || no "$D missing"
for f in site.env public-db.env; do
  if [ -f $D/\$f ]; then [ "\$(mode $D/\$f)" = 600 ] && ok "\$f mode 600" || no "\$f mode \$(mode $D/\$f), want 600"; else no "\$f missing"; fi
done
grep -q '^SITE_KEY=.' $D/site.env 2>/dev/null && ok "site.env has SITE_KEY" || no "site.env has no SITE_KEY"
for k in PUBLIC_DB_PASSWORD PUBLIC_DB_NAME PUBLIC_DB_USER; do grep -q "^\$k=." $D/public-db.env 2>/dev/null && ok "public-db.env has \$k" || no "public-db.env has no \$k"; done
[ -f /opt/hp-public-db/tls/ca.crt ] && ok "public-db CA present" || no "/opt/hp-public-db/tls/ca.crt missing"
docker network inspect edge_rewize -f '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null | grep -qw ealida-tunnel-1 && ok "edge_rewize has the tunnel" || no "edge_rewize missing or without ealida-tunnel-1"
docker network inspect pubnet_rewize -f '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null | grep -qw public-db && ok "pubnet_rewize has public-db" || no "pubnet_rewize missing or without public-db"
echo "  free: \$(free -m | awk 'NR==2{print \$7}') MB available"
exit \$bad
PRE
[ "$GO" = "--yes" ] || { echo "Preflight only. Add --yes to deploy."; exit 0; }

echo "== ship the source to $D.new"
git -C "$top" archive --format=tar "$full" apps/rewize | ssh "$HOST" "set -e; N=$D.new; mkdir -p \$N; test -z \"\$(ls -A \$N)\"; tar -x -C \$N --strip-components=2; test -f \$N/Dockerfile"

echo "== carry the server files, archive the old folder, put the new one in place"
ssh "$HOST" "EARLY=$EARLY sh -s" <<SWAP
set -eu; N=$D.new; T=\$(date +%Y%m%d%H%M%S)
for f in site.env public-db.env; do [ -f $D/\$f ] && cp -p $D/\$f \$N/\$f || true; done
umask 077
if [ -n "\$EARLY" ]; then printf 'COMPOSE_FILE=docker-compose.yml:docker-compose.early.yml\nRW_LIVE=0\n' > \$N/.env; else printf 'RW_LIVE=1\n' > \$N/.env; fi
mkdir -p /opt/_archive; [ -d $D ] && mv $D /opt/_archive/rewize-site-\$T || true; mv \$N $D; chmod 700 $D
echo "  previous folder: /opt/_archive/rewize-site-\$T"
cd $D && docker compose config | grep -E 'SITE_ENV|PUBLIC_ORIGIN|EALIDA_API|RW_LIVE|PUBLIC_DB_HOST' | sed 's/^ */  /'
SWAP

echo "== build and start (a few minutes; HP is untouched)"
ssh "$HOST" "cd $D && docker compose build 2>&1 | tail -5 && docker compose up -d"

echo "== checks"
ssh "$HOST" "EARLY=$EARLY sh -s" <<'CHK'
set -u; bad=0; sleep 8
c=$(docker ps --filter name=rewize-site --format '{{.Names}} {{.Status}}'); echo "  container: $c"
echo "$c" | grep -q Up || bad=1
x() { docker exec rewize-site-rewize-site-1 node -e "$1" 2>&1; }
s=$(x 'fetch("http://localhost/").then(r=>console.log(r.status))'); echo "  home: $s"; [ "$s" = 200 ] || bad=1
n=$(x 'fetch("http://localhost/data/listings.json").then(r=>r.json()).then(d=>console.log(d.count))'); echo "  listings: $n (Theo demo = 1096: then the mirror is not read)"
if [ -n "$EARLY" ]; then [ "$n" = 1096 ] || bad=1; else case "$n" in ""|*[!0-9]*|1096|0) bad=1 ;; esac; fi
docker logs --since 2m rewize-site-rewize-site-1 2>&1 | grep -E 'public DB|without SITE_KEY|Error' | head -5 | sed 's/^/  log: /'
h=$(curl -s -o /dev/null -w '%{http_code}' https://rewize-new.rewize.app/); echo "  public: $h (302 = Access in front)"
hp=$(curl -s -o /dev/null -w '%{http_code}' https://hp.rewize.app/en); echo "  HP: $hp"; [ "$hp" = 200 ] || bad=1
exit $bad
CHK
echo "Done: ReWize site from $full."
