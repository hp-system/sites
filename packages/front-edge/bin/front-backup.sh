#!/bin/sh
# front-backup.sh — the nightly backup of rw-front-web's own data (sites #537, Sergei 2026-12-17).
# What only this server has (the site mirror databases can be rebuilt from the CRM, but they are dumped too, small):
#   - volumes: hp-site_consent-stats, hp-site_lead-outbox (HP's queue while the CRM is down)
#   - public-db: globals (roles) + pg_dump of every pubdb* database (the lead inbox lives there once REQ-013 Q2 is live)
#   - files: site env and key files, compose overrides, /etc/site-egress.conf, /etc/hp-alerts, /opt/hp-public-db (TLS, compose)
#   - kaek-tool (George's app, REQ-017 D2): its SQLite database every night, a consistent copy through the backup API
#     (the database runs in WAL mode); its documents/ (~1.5 GB) in their own archive kaek-docs-YYYYMMDD.tar, made only
#     when a document changed, the newest 2 kept. Its pagecache/ is left out (it is rebuilt).
# Not here: Docker images (rebuilt from git tags).
# Output: /var/backups/front/nightly/front-YYYYMMDD.tar.gz, mode 640 root:site-backup; the newest 7 stay.
# Sergei's PC pulls them with the list/get-only key (front-backup-serve) and keeps 30. Not encrypted (Sergei 2026-10-21).
set -eu
OUT=/var/backups/front/nightly
DAY=$(date -u +%Y%m%d)
T=$(mktemp -d /var/backups/front/.work.XXXXXX)
trap 'rm -rf "$T"' EXIT
mkdir -p "$OUT" "$T/volumes" "$T/db" "$T/files"
chmod 750 "$OUT"; chgrp site-backup "$OUT"

for v in hp-site_consent-stats hp-site_lead-outbox hp-site-prod_consent-stats hp-site-prod_lead-outbox; do
  src=/var/lib/docker/volumes/$v/_data
  [ -d "$src" ] && tar -C "$src" -cf "$T/volumes/$v.tar" .
done

docker exec -u postgres public-db pg_dumpall --globals-only > "$T/db/globals.sql"
for d in $(docker exec -u postgres public-db psql -Atc "select datname from pg_database where datname like 'pubdb%'"); do
  docker exec -u postgres public-db pg_dump -Fc "$d" > "$T/db/$d.dump"
done

for f in /opt/ealida/hp-site/.env /opt/ealida/hp-site/site.env /opt/ealida/hp-site/public-db.env \
         /opt/ealida/hp-site/docker-compose.override.yml /opt/rewize-site/.env /opt/rewize-site/site.env \
         /opt/rewize-site/public-db.env /etc/site-egress.conf /etc/hp-alerts /opt/hp-public-db /opt/hp-site-prod /opt/ealida/infra/docker-compose.yml \
         /opt/site-deploy /etc/systemd/system/site-egress.service /etc/systemd/system/site-net-guard.timer; do
  [ -e "$f" ] && cp -a --parents "$f" "$T/files/"
done

# kaek-tool: a failure here is written to the log line and README, and does not stop the rest of the backup
K=/var/lib/docker/volumes/ealida_kaek_data/_data
KAEK=none
if [ -f "$K/kaek.sqlite3" ]; then
  mkdir -p "$T/kaek"
  if python3 - "$K/kaek.sqlite3" "$T/kaek/kaek.sqlite3" <<'PY'
import sqlite3, sys
src = sqlite3.connect("file:%s?mode=ro" % sys.argv[1], uri=True)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
ok = dst.execute("pragma integrity_check").fetchone()[0]
dst.close(); src.close()
sys.exit(0 if ok == "ok" else 1)
PY
  then KAEK=db-ok; else KAEK=db-FAILED; fi
  for f in "$K"/kaek.sqlite3.old_*; do [ -f "$f" ] && cp -a "$f" "$T/kaek/"; done
fi
if [ -d "$K/documents" ]; then
  last=$(ls -1t "$OUT"/kaek-docs-*.tar 2>/dev/null | head -1 || true)
  if [ -z "$last" ] || [ -n "$(find "$K/documents" -newer "$last" -print -quit)" ]; then
    if tar -C "$K" -cf "$OUT/.kaek-docs-$DAY.tar.part" documents; then
      chmod 640 "$OUT/.kaek-docs-$DAY.tar.part"; chgrp site-backup "$OUT/.kaek-docs-$DAY.tar.part"
      mv "$OUT/.kaek-docs-$DAY.tar.part" "$OUT/kaek-docs-$DAY.tar"
      ls -1t "$OUT"/kaek-docs-*.tar | tail -n +3 | xargs -r rm -f
      KAEK="$KAEK docs-new"
    else rm -f "$OUT/.kaek-docs-$DAY.tar.part"; KAEK="$KAEK docs-FAILED"; fi
  else KAEK="$KAEK docs-unchanged"; fi
fi

{ echo "rw-front-web nightly backup $(date -u +%FT%TZ)"; docker ps --format '{{.Names}} {{.Image}} {{.Status}}'; echo "kaek-tool: $KAEK"; } > "$T/README.txt"
tar -C "$T" -czf "$OUT/.front-$DAY.tar.gz.part" .
chmod 640 "$OUT/.front-$DAY.tar.gz.part"; chgrp site-backup "$OUT/.front-$DAY.tar.gz.part"
mv "$OUT/.front-$DAY.tar.gz.part" "$OUT/front-$DAY.tar.gz"
ls -1t "$OUT"/front-*.tar.gz | tail -n +8 | xargs -r rm -f
echo "front-backup: $OUT/front-$DAY.tar.gz $(stat -c %s "$OUT/front-$DAY.tar.gz") bytes"
# a kaek-tool failure logs «partial», not «ok»: the watcher then alerts within 26 h (backup max_age_h)
ST=ok; case "$KAEK" in *FAILED*) ST=partial ;; esac
echo "$(date -u +%Y-%m-%d_%H:%M:%S) $ST front-$DAY.tar.gz $(stat -c %s "$OUT/front-$DAY.tar.gz") kaek: $KAEK" >> /var/log/front-backup.log
