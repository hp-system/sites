#!/bin/sh
# site-deploy.sh — put any site (hp, rewize, the next one) on rw-front-web the same way (site standard, sites #528,
# ssot ops-site-standard). Run by Sergei from his machine (Git Bash), in a clone of hp-system/sites, with
# `ssh rw-front-web` working.
#
#   packages/front-edge/bin/site-deploy.sh <site> <tag|commit>            read-only preflight; changes nothing
#   packages/front-edge/bin/site-deploy.sh <site> <tag|commit> --yes      ship, build, start, check
#   packages/front-edge/bin/site-deploy.sh <site> --check                 is the running site to the standard? (read-only)
#   packages/front-edge/bin/site-deploy.sh <site> --rollback --yes        the previous folder and image back
#   rewize only: add --early (before REQ-012 P11): edge_rewize only, Theo's demo data, live mode off
#
# Every deploy, every site:
#   1. preflight (read-only): the server files the site needs (by name and mode only), its networks, free memory;
#   2. the running image is tagged <image>:pre-<label> (rollback point; a label deployed again keeps its first
#      rollback point, never re-tagged with itself); the source goes into <dir>.new by git archive;
#   3. the server files are copied over, the old folder moves to /opt/_archive/<site>-site-<time> (nothing is deleted),
#      the new folder takes its place;
#   4. docker compose build --pull, then up -d --no-build; a failed build stops here (the running container is untouched);
#   5. checks: the container is up and to the standard (read-only, no capabilities, no-new-privileges, memory and
#      process limits, the networks it should have), its pages answer, the other sites still answer.
# Secrets are never printed: env files are checked by name, mode and key names only.
set -eu
SITE=${1:?usage: site-deploy.sh <site> <tag|commit> [--yes] [--early] | <site> --check | <site> --rollback --yes}; shift
REF=; GO=; EARLY=; CHECK=; BACK=
for a in "$@"; do
  case "$a" in
    --yes) GO=1 ;; --early) EARLY=1 ;; --check) CHECK=1 ;; --rollback) BACK=1 ;;
    -*) echo "unknown option $a" >&2; exit 1 ;;
    *) REF=$a ;;
  esac
done
HOST=${SITE_HOST:-rw-front-web}

# ── the sites (one block per site; a new site = a new block) ──
case "$SITE" in
  hp)
    APP=apps/hp; DIR=/opt/ealida/hp-site; PROJECT=hp-site; SERVICE=hp-site; PORT=4331
    FILES="docker-compose.override.yml public-db.env .env site.env"     # copied from the old folder
    NEED="public-db.env:600 docker-compose.override.yml .env"            # must exist (file[:mode])
    NETS="edge_hp public_db"; TUNNEL_NET=edge_hp
    PAGES="/en:200 /ru:200 /he:200 /en/properties:200 /api/count:200 /api/match?q=:200 /no-such-page:404"
    PUBLIC=https://hp.rewize.app/en; PUBLIC_WANT=200
    ;;
  rewize)
    APP=apps/rewize; DIR=/opt/rewize-site; PROJECT=rewize-site; SERVICE=rewize-site; PORT=80
    FILES="site.env public-db.env"
    if [ -n "$EARLY" ]; then NEED=""; NETS="edge_rewize"; else NEED="site.env:600 public-db.env:600"; NETS="edge_rewize pubnet_rewize"; fi
    TUNNEL_NET=edge_rewize
    PAGES="/:200 /list.html:200 /data/listings.json:200 /api/match?q=:200 /no-such-page:404"
    PUBLIC=https://rewize-new.rewize.app/; PUBLIC_WANT=        # no route until REQ-012 P4: reported, not required
    ;;
  *) echo "unknown site $SITE (hp, rewize)" >&2; exit 1 ;;
esac
[ -z "$EARLY" ] || [ "$SITE" = rewize ] || { echo "--early is for rewize only" >&2; exit 1; }
# --check / --rollback of ReWize: early or live is what the server runs now (its .env), not a flag to remember
if [ "$SITE" = rewize ] && [ -z "$EARLY" ] && { [ -n "$CHECK" ] || [ -n "$BACK" ]; }; then
  if ssh "$HOST" "grep -q docker-compose.early.yml $DIR/.env 2>/dev/null"; then EARLY=1; NETS="edge_rewize"; fi
fi
IMAGE=$PROJECT-$SERVICE; CONTAINER=$PROJECT-$SERVICE-1
OTHERS="https://hp.rewize.app/en"     # sites that must still answer after any deploy

# ── the checks run on the server (also by --check) ──
checks() {
  ssh "$HOST" "C=$CONTAINER NETS='$NETS' PAGES='$PAGES' PORT=$PORT PUBLIC='$PUBLIC' PUBLIC_WANT='$PUBLIC_WANT' OTHERS='$OTHERS' EARLY='$EARLY' sh -s" <<'CHK'
set -u; bad=0
ok() { echo "  ok   $1"; }; no() { echo "  FAIL $1"; bad=1; }
st=$(docker inspect "$C" -f '{{.State.Status}}' 2>/dev/null || echo missing)
[ "$st" = running ] && ok "container $C running" || no "container $C: $st"
i() { docker inspect "$C" -f "$1" 2>/dev/null; }
[ "$(i '{{.HostConfig.ReadonlyRootfs}}')" = true ] && ok "read-only image" || no "image is writable (read_only: true missing)"
i '{{.HostConfig.CapDrop}}' | grep -qw ALL && ok "no Linux capabilities" || no "cap_drop: [ALL] missing"
i '{{.HostConfig.SecurityOpt}}' | grep -q no-new-privileges && ok "no-new-privileges" || no "no-new-privileges missing"
m=$(i '{{.HostConfig.Memory}}'); [ "${m:-0}" -gt 0 ] && ok "memory limit $((m / 1048576)) MB" || no "no memory limit"
p=$(i '{{.HostConfig.PidsLimit}}'); case "$p" in ''|'<nil>'|0|-1) no "no process limit" ;; *) ok "process limit $p" ;; esac
[ "$(i '{{.Config.User}}')" != "" ] && [ "$(i '{{.Config.User}}')" != root ] && ok "runs as $(i '{{.Config.User}}')" || no "runs as root"
have=$(i '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}')
for n in $NETS; do echo " $have " | grep -q " $n " && ok "network $n" || no "not on network $n"; done
for n in $have; do echo " $NETS " | grep -q " $n " || no "on an extra network $n"; done
for pg in $PAGES; do
  path=${pg%:*}; want=${pg##*:}
  got=$(docker exec "$C" node -e "fetch('http://localhost:$PORT$path',{redirect:'manual'}).then(r=>console.log(r.status)).catch(()=>console.log('down'))" 2>/dev/null)
  [ "$got" = "$want" ] && ok "page $path $got" || no "page $path $got, want $want"
done
if [ -n "$PUBLIC" ]; then
  h=$(curl -s -o /dev/null --max-time 15 -w '%{http_code}' "$PUBLIC")
  if [ -n "$PUBLIC_WANT" ]; then [ "$h" = "$PUBLIC_WANT" ] && ok "public $PUBLIC $h" || no "public $PUBLIC $h, want $PUBLIC_WANT"; else echo "  info public $PUBLIC $h"; fi
fi
for o in $OTHERS; do h=$(curl -s -o /dev/null --max-time 15 -w '%{http_code}' "$o"); [ "$h" = 200 ] && ok "other site $o $h" || no "other site $o $h"; done
e=$(docker logs --since 3m "$C" 2>&1 | grep -ciE '\berror\b|unhandled|EACCES|EROFS' || true)
[ "$e" = 0 ] && ok "no errors in the last 3 minutes of the log" || { no "$e error lines in the log:"; docker logs --since 3m "$C" 2>&1 | grep -iE '\berror\b|unhandled|EACCES|EROFS' | head -5 | cut -c1-200 | sed 's/^/       /'; }
exit $bad
CHK
}

if [ -n "$CHECK" ]; then echo "== $SITE: to the standard? (read-only)"; checks && echo "OK: $SITE is to the standard." || { echo "NOT OK: see FAIL lines."; exit 1; }; exit 0; fi

if [ -n "$BACK" ]; then
  echo "== $SITE: rollback to the previous folder and image"
  ssh "$HOST" "cat /opt/site-deploy/$SITE.last 2>/dev/null" | { read -r PREV PREIMG || true; echo "  previous folder: ${PREV:-none}; previous image: ${PREIMG:-none}"; }
  [ -n "$GO" ] || { echo "Plan only. Add --yes to roll back."; exit 0; }
  # Everything is checked BEFORE anything moves: a missing folder or image stops here, loudly, with nothing changed.
  # (Before: a missing image was skipped quietly — the old folder came back with the NEW image and «rolled back» was printed.)
  ssh "$HOST" "D=$DIR IMG=$IMAGE SITE=$SITE sh -s" <<'BACK' || { echo "ROLLBACK FAILED: nothing changed, the running site is as it was." >&2; exit 1; }
set -eu
L=/opt/site-deploy/$SITE.last
[ -f "$L" ] || { echo "  no rollback point: $L missing" >&2; exit 1; }
PREV=; PREIMG=; read -r PREV PREIMG < "$L" || true
[ -n "$PREV" ] && [ -d "$PREV" ] || { echo "  previous folder ${PREV:-none} missing" >&2; exit 1; }
[ -n "$PREIMG" ] && docker image inspect "$PREIMG" >/dev/null 2>&1 || { echo "  previous image ${PREIMG:-none} missing" >&2; exit 1; }
T=$(date +%Y%m%d%H%M%S); mkdir -p /opt/_archive
mv "$D" "/opt/_archive/$SITE-site-rolled-back-$T"; mv "$PREV" "$D"
docker tag "$PREIMG" "$IMG:latest"
cd "$D" && docker compose up -d --no-build
echo "  rolled back; the folder that failed: /opt/_archive/$SITE-site-rolled-back-$T"
BACK
  checks || true
  exit 0
fi

[ -n "$REF" ] || { echo "a tag or commit is needed" >&2; exit 1; }
top=$(git rev-parse --show-toplevel)
full=$(git -C "$top" rev-parse --verify "$REF^{commit}")
git -C "$top" cat-file -e "$full:$APP/Dockerfile" || { echo "no $APP in $REF" >&2; exit 1; }
# the site's own tag on that commit (hp-v…, rewize-v…; one release commit carries both), else any tag, else the short hash
LABEL=$(git -C "$top" tag --points-at "$full" | grep "^$SITE-v" | head -1 || true)
[ -n "$LABEL" ] || LABEL=$(git -C "$top" tag --points-at "$full" | head -1 || true)
LABEL=${LABEL:-$(echo "$full" | cut -c1-7)}
echo "$SITE from sites $LABEL ($full) → $HOST:$DIR${EARLY:+ (early: demo data, live off)}"

echo "== preflight (read-only)"
ssh "$HOST" "D=$DIR NEED='$NEED' TNET=$TUNNEL_NET sh -s" <<'PRE'
set -u; bad=0
ok() { echo "  ok   $1"; }; no() { echo "  FAIL $1"; bad=1; }
[ -d "$D" ] && ok "$D exists" || ok "$D will be made"
for nf in $NEED; do
  f=${nf%%:*}; want=${nf#*:}; [ "$want" = "$nf" ] && want=
  if [ -f "$D/$f" ]; then
    if [ -n "$want" ]; then m=$(stat -c %a "$D/$f"); [ "$m" = "$want" ] && ok "$f mode $m" || no "$f mode $m, want $want"; else ok "$f present"; fi
  else no "$f missing in $D"; fi
done
docker network inspect "$TNET" -f '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null | grep -qw ealida-tunnel-1 && ok "$TNET has the tunnel" || no "$TNET missing or without ealida-tunnel-1"
[ -d "$D.new" ] && [ -n "$(ls -A "$D.new" 2>/dev/null)" ] && no "$D.new is not empty (a deploy that stopped half-way: look, then move it to /opt/_archive)"
echo "  free: $(free -m | awk 'NR==2{print $7}') MB available, disk $(df -h / | awk 'NR==2{print $4}') free"
exit $bad
PRE
[ -n "$GO" ] || { echo "Preflight only. Add --yes to deploy."; exit 0; }

echo "== rollback point: running image → $IMAGE:pre-$LABEL"
# The same label deployed again: the running image IS that label, so tagging it would overwrite the real rollback point
# (the image before the first deploy of the label) with the label itself. An existing pre-<label> is kept.
POINT=$(ssh "$HOST" "if docker image inspect $IMAGE:pre-$LABEL >/dev/null 2>&1; then echo kept;
  elif docker image inspect $IMAGE:latest >/dev/null 2>&1; then docker tag $IMAGE:latest $IMAGE:pre-$LABEL && echo tagged;
  else echo none; fi")
case "$POINT" in
  kept) echo "  $IMAGE:pre-$LABEL already exists ($LABEL was deployed before): kept as the rollback point, not re-tagged" ;;
  tagged) echo "  tagged" ;;
  *) echo "  no running image yet (no rollback point: --rollback will refuse)" ;;
esac

echo "== ship the source to $DIR.new"
git -C "$top" archive --format=tar "$full" "$APP" | ssh "$HOST" "set -e; N=$DIR.new; mkdir -p \$N; test -z \"\$(ls -A \$N)\"; tar -x -C \$N --strip-components=2; test -f \$N/Dockerfile"

echo "== carry the server files, archive the old folder, put the new one in place"
ssh "$HOST" "D=$DIR FILES='$FILES' SITE=$SITE EARLY='$EARLY' IMG=$IMAGE LABEL=$LABEL POINT=$POINT sh -s" <<'SWAP'
set -eu; N=$D.new; T=$(date +%Y%m%d%H%M%S)
for f in $FILES; do [ -f "$D/$f" ] && cp -p "$D/$f" "$N/$f" || true; done
if [ "$SITE" = rewize ]; then
  umask 077
  if [ -n "$EARLY" ]; then printf 'COMPOSE_FILE=docker-compose.yml:docker-compose.early.yml\nRW_LIVE=0\n' > "$N/.env"; else printf 'RW_LIVE=1\n' > "$N/.env"; fi
fi
mkdir -p /opt/_archive /opt/site-deploy
A=/opt/_archive/$SITE-site-$T
if [ -d "$D" ]; then mv "$D" "$A"; else A=; fi
mv "$N" "$D"; chmod 700 "$D"
# a kept rollback point keeps its folder too (the one from before the first deploy of this label), while it is still there
L=/opt/site-deploy/$SITE.last; P0=; I0=
[ -f "$L" ] && read -r P0 I0 < "$L" || true
if [ "$POINT" = kept ] && [ "$I0" = "$IMG:pre-$LABEL" ] && [ -n "$P0" ] && [ -d "$P0" ]; then
  echo "  previous folder: ${A:-none} (archived); rollback point kept: $P0 + $I0"
else
  echo "$A $IMG:pre-$LABEL" > "$L"
  echo "  previous folder: ${A:-none}"
fi
SWAP

echo "== build and start (a few minutes; the other sites are untouched)"
# --pull: the base image (node:22-bookworm-slim) is fresh, never an old cached one. The build's own exit status decides
# (a pipe into tail would hide a failure and start the OLD image from the new folder, sites #542).
# one log per site: two sites deployed at the same time must not write into one file
BUILD_LOG=/tmp/site-deploy-build-$SITE.log
if ! ssh "$HOST" "cd $DIR && docker compose build --pull > $BUILD_LOG 2>&1"; then
  ssh "$HOST" "tail -25 $BUILD_LOG" || true
  echo "BUILD FAILED: nothing was started; the running container is the old one, untouched." >&2
  echo "The folder $DIR already holds the new code: put the old one back with  $0 $SITE --rollback --yes" >&2
  exit 1
fi
ssh "$HOST" "tail -3 $BUILD_LOG; cd $DIR && docker compose up -d --no-build 2>&1 | tail -2"

echo "== checks"
sleep 10
if checks; then
  # Retention (ops-site-standard: 3 rollback images per site). Only after the checks pass, so a failed deploy keeps
  # every rollback point. The build cache is capped at 4 GB (it had grown to 11 GB, disk 83 %, 2026-12-22).
  ssh "$HOST" "docker images --format '{{.Tag}} {{.CreatedAt}}' $IMAGE | grep '^pre-' | sort -k2 -r | tail -n +4 | cut -d' ' -f1 | while read -r t; do docker rmi $IMAGE:\$t >/dev/null && echo \"  removed old rollback image $IMAGE:\$t\"; done; docker builder prune -f --keep-storage 4GB >/dev/null 2>&1 || true" || true
  # HP's dark production container (/opt/hp-site-prod, no public hostname, plan-domain-readiness B1) runs the same
  # image: move it to the new one too, and check it says «index» with the production canonical.
  if [ "$SITE" = hp ]; then
    ssh "$HOST" 'set -e; [ -f /opt/hp-site-prod/docker-compose.yml ] || exit 0
      cd /opt/hp-site-prod && docker compose up -d 2>&1 | tail -1; sleep 15
      IP=$(docker inspect -f "{{(index .NetworkSettings.Networks \"edge_hp\").IPAddress}}" hp-site-prod-hp-site-prod-1)
      H=$(curl -s -H "Host: www.halkidikiproperties.com" "http://$IP:4331/en")
      echo "$H" | grep -q "content=\"index, follow" && echo "$H" | grep -q "rel=\"canonical\" href=\"https://www.halkidikiproperties.com/en\"" \
        && echo "  ok   production container (dark): /en index, production canonical" \
        || { echo "  FAIL production container (dark): /en is not indexable with the production canonical"; exit 1; }' \
      || { echo "Production container check FAILED (the preview is fine). Fix it before the domain move."; exit 1; }
  fi
  echo "Done: $SITE $LABEL is live and to the standard."; else
  echo "Checks FAILED. Roll back with: packages/front-edge/bin/site-deploy.sh $SITE --rollback --yes"; exit 1; fi
