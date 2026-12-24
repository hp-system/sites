#!/bin/sh
# front-backup.sh — the nightly backup of rw-front-web's own data (sites #537, Sergei 2026-12-17).
# What only this server has (the site mirror databases can be rebuilt from the CRM, but they are dumped too, small):
#   - volumes: hp-site_consent-stats, hp-site_lead-outbox (HP's queue while the CRM is down)
#   - public-db: globals (roles) + pg_dump of every pubdb* database (the lead inbox lives there once REQ-013 Q2 is live)
#   - files: site env and key files, compose overrides, /etc/site-egress.conf, /etc/hp-alerts, /opt/hp-public-db (TLS, compose)
# Not here: kaek-tool's data (George's app), Docker images (rebuilt from git tags).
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

{ echo "rw-front-web nightly backup $(date -u +%FT%TZ)"; docker ps --format '{{.Names}} {{.Image}} {{.Status}}'; } > "$T/README.txt"
tar -C "$T" -czf "$OUT/.front-$DAY.tar.gz.part" .
chmod 640 "$OUT/.front-$DAY.tar.gz.part"; chgrp site-backup "$OUT/.front-$DAY.tar.gz.part"
mv "$OUT/.front-$DAY.tar.gz.part" "$OUT/front-$DAY.tar.gz"
ls -1t "$OUT"/front-*.tar.gz | tail -n +8 | xargs -r rm -f
echo "front-backup: $OUT/front-$DAY.tar.gz $(stat -c %s "$OUT/front-$DAY.tar.gz") bytes"
echo "$(date -u +%Y-%m-%d_%H:%M:%S) ok front-$DAY.tar.gz $(stat -c %s "$OUT/front-$DAY.tar.gz")" >> /var/log/front-backup.log
