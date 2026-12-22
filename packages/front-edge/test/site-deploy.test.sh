#!/bin/sh
# site-deploy.test.sh — tests site-deploy.sh's rollback point and --rollback with a fake ssh, docker and curl
# (no server, no Docker). Run from a clone of hp-system/sites:  sh packages/front-edge/test/site-deploy.test.sh
#   fake ssh    runs the remote command here, with /opt and /tmp moved under a throw-away folder;
#   fake docker keeps image tags as files (an image = the file's text); the container checks always fail,
#               so every deploy ends «Checks FAILED» (exit 1) — after the steps under test.
#   1. deploy a label: the running image W becomes pre-<label>, .last points at the archived folder;
#   2. the same label again: pre-<label> is kept (still W), .last unchanged, the output says so;
#   3. --rollback --yes: W is latest and running again, the old folder is back;
#   4. --rollback --yes with the previous image missing: fails loudly, no «rolled back», nothing moved.
set -eu
top=$(git rev-parse --show-toplevel)
R=$(mktemp -d)
trap 'rm -rf "$R"' EXIT
ok=0; bad=0
pass() { ok=$((ok+1)); echo "ok   $*"; }
fail() { bad=$((bad+1)); echo "FAIL $*"; }

mkdir -p "$R/bin" "$R/images" "$R/tmp" "$R/opt/ealida/hp-site"
# (one sed pass per path, /tmp first: the throw-away folder itself is under /tmp)
cat > "$R/bin/ssh" <<EOF
#!/bin/sh
shift
cmd=\$(printf '%s' "\$*" | sed "s#/tmp/#$R/tmp/#g; s#/opt/#$R/opt/#g")
case "\$cmd" in
  *"sh -s"*) sed "s#/tmp/#$R/tmp/#g; s#/opt/#$R/opt/#g" | sh -c "\$cmd" ;;
  *) exec sh -c "\$cmd" ;;
esac
EOF
cat > "$R/bin/docker" <<EOF
#!/bin/sh
S=$R/images; n() { echo "\$1" | tr ':' '@'; }
case "\$1 \${2:-}" in
  "image inspect") [ -f "\$S/\$(n "\$3")" ] ;;
  "tag "*) cp "\$S/\$(n "\$2")" "\$S/\$(n "\$3")" ;;
  "compose build") echo "build-\$\$" > "\$S/hp-site-hp-site@latest"; echo built ;;
  "compose up") cp "\$S/hp-site-hp-site@latest" "$R/running"; echo started ;;
  "network inspect") echo ealida-tunnel-1 ;;
  *) exit 1 ;;
esac
EOF
printf '#!/bin/sh\necho 000\n' > "$R/bin/curl"
chmod +x "$R/bin/ssh" "$R/bin/docker" "$R/bin/curl"

# the server before: site W running from its folder
D=$R/opt/ealida/hp-site
echo W > "$D/MARK"; : > "$D/docker-compose.override.yml"; : > "$D/.env"; : > "$D/public-db.env"; chmod 600 "$D/public-db.env"
echo W > "$R/images/hp-site-hp-site@latest"; cp "$R/images/hp-site-hp-site@latest" "$R/running"
img() { cat "$R/images/hp-site-hp-site@$1" 2>/dev/null || echo none; }
run() { (cd "$top" && PATH="$R/bin:$PATH" SITE_HOST=fake-host-not-a-server sh packages/front-edge/bin/site-deploy.sh "$@" </dev/null 2>&1) || true; }

LABEL=$(git -C "$top" tag --points-at HEAD | grep '^hp-v' | head -1 || true)
[ -n "$LABEL" ] || LABEL=$(git -C "$top" tag --points-at HEAD | head -1 || true)
LABEL=${LABEL:-$(git -C "$top" rev-parse --short=7 HEAD)}

# 1. first deploy of the label
out=$(run hp HEAD --yes); [ -n "${DEBUG:-}" ] && echo "$out"
echo "$out" | grep -q "^  tagged" && pass "1. running image tagged" || fail "1. not tagged: $(echo "$out" | grep -A1 'rollback point' | tail -1)"
[ "$(img "pre-$LABEL")" = W ] && pass "1. pre-$LABEL is W" || fail "1. pre-$LABEL is $(img "pre-$LABEL")"
B1=$(img latest); [ "$B1" != W ] && pass "1. a new image was built ($B1)" || fail "1. no build"
[ -f "$R/tmp/site-deploy-build-hp.log" ] && pass "1. build log per site: site-deploy-build-hp.log" || fail "1. no /tmp/site-deploy-build-hp.log"
read -r A1 I1 < "$R/opt/site-deploy/hp.last"
[ "$I1" = "hp-site-hp-site:pre-$LABEL" ] && [ "$(cat "$A1/MARK" 2>/dev/null)" = W ] && pass "1. .last: W's folder + pre-$LABEL" || fail "1. .last: $A1 $I1"

# 2. the same label again
sleep 1   # another archive folder name (seconds)
out=$(run hp HEAD --yes); [ -n "${DEBUG:-}" ] && echo "$out"
echo "$out" | grep -q "kept as the rollback point, not re-tagged" && pass "2. the output says the rollback point is kept" || fail "2. no «kept» line"
[ "$(img "pre-$LABEL")" = W ] && pass "2. pre-$LABEL is still W" || fail "2. pre-$LABEL overwritten: $(img "pre-$LABEL")"
read -r A2 I2 < "$R/opt/site-deploy/hp.last"
[ "$A2 $I2" = "$A1 $I1" ] && pass "2. .last unchanged (W's folder)" || fail "2. .last now $A2 $I2"

# 3. rollback
out=$(run hp --rollback --yes)
echo "$out" | grep -q "rolled back;" && pass "3. rollback ran" || fail "3. rollback: $(echo "$out" | tail -3)"
[ "$(img latest)" = W ] && [ "$(cat "$R/running")" = W ] && pass "3. W is latest and running" || fail "3. latest $(img latest), running $(cat "$R/running")"
[ "$(cat "$D/MARK")" = W ] && pass "3. W's folder is back" || fail "3. folder MARK $(cat "$D/MARK" 2>/dev/null)"

# 4. rollback with the previous image missing
X=$R/opt/_archive/hp-site-x; mkdir -p "$X"; echo X > "$X/MARK"
echo "$X hp-site-hp-site:pre-gone" > "$R/opt/site-deploy/hp.last"
before=$(cat "$R/running")
out=$(cd "$top" && PATH="$R/bin:$PATH" SITE_HOST=fake-host-not-a-server sh packages/front-edge/bin/site-deploy.sh hp --rollback --yes </dev/null 2>&1) && rc=0 || rc=$?
[ "$rc" != 0 ] && pass "4. exit $rc" || fail "4. exit 0"
echo "$out" | grep -q "ROLLBACK FAILED" && echo "$out" | grep -q "previous image hp-site-hp-site:pre-gone missing" && pass "4. says ROLLBACK FAILED, image missing" || fail "4. output: $(echo "$out" | tail -3)"
echo "$out" | grep -q "rolled back;" && fail "4. printed «rolled back»" || pass "4. no «rolled back»"
[ "$(cat "$D/MARK")" = W ] && [ -d "$X" ] && [ "$(cat "$R/running")" = "$before" ] && pass "4. nothing moved" || fail "4. folders or image moved"

# 5. syntax
sh -n "$top/packages/front-edge/bin/site-deploy.sh" && pass "5. sh -n" || fail "5. sh -n"

echo "$ok ok, $bad failed"
[ "$bad" = 0 ]
