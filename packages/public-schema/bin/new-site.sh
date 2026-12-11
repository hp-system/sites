#!/bin/sh
# new-site.sh — set up the public mirror for one more site with one command (D-20261207-SS-2 point 4,
# REQ-008 C4a / S3). Run on rw-front-web by Sergei or George, as root, next to the `public-db` container.
#
#   new-site.sh <key> <site subnet> <env file>            # prints the plan, changes nothing
#   new-site.sh <key> <site subnet> <env file> --yes      # does it
#   e.g. new-site.sh rewize 172.31.0.0/24 /opt/rewize-site/public-db.env --yes
#
# What it does, idempotent (a second run changes nothing and keeps the passwords):
#  1. database `pubdb_<key>`, owner postgres; nobody may connect but its own roles and `sync_writer`
#     (revoke connect from public), so a broken site cannot even open another site's database;
#  2. roles `site_<key>_guest|member|exclusive`: login, connection limit 5, statement_timeout 10 s,
#     passwords generated here and written only to <env file> (mode 600, R-015), never printed;
#  3. the `pub` tables and `public_v1` views of sql/001_public_v1.sql, granted to this site's roles only;
#  4. pg_hba: the site's roles only to their own database, only with TLS, only from <subnet>; everything else for
#     them rejected; the subnet's gateway rejected (as HP's 172.30.0.1); the CRM writer (WRITER_ADDR, default
#     10.90.0.1/32) to the new database; then a reload.
# On rw-front-web the hba file lives on the host (HBA_FILE, default /opt/hp-public-db/conf/pg_hba.conf, mounted
# read-only into the container as hba_file) and local connections use peer auth, so psql runs as user postgres.
# HP keeps `pubdb` and its `site_hp_*` roles; this script never touches them (it refuses key `hp`).
# Undo: `alter role site_<key>_* nologin` and remove the pg_hba line (R-001: the database stays).
set -eu
KEY=${1:-}; NET=${2:-}; ENVF=${3:-}; GO=${4:-}
C=${PUBLIC_DB_CONTAINER:-public-db}
HBA=${HBA_FILE:-/opt/hp-public-db/conf/pg_hba.conf}   # on the host, not in the container
WRITER=${WRITER_ADDR:-10.90.0.1/32}   # the CRM publisher (rw-core over WireGuard)
HERE=$(cd "$(dirname "$0")/.." && pwd)
die() { echo "new-site: $*" >&2; exit 1; }
echo "$KEY" | grep -Eq '^[a-z][a-z0-9]{1,19}$' || die "key: lower-case letters and digits, 2-20, e.g. rewize"
[ "$KEY" != hp ] || die "hp is set up already (pubdb); this script is for new sites"
echo "$NET" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$' || die "subnet like 172.31.0.0/24"
[ -n "$ENVF" ] || die "env file path missing"
DB="pubdb_$KEY"; R="site_${KEY}"
GW=${SITE_GATEWAY:-$(echo "$NET" | sed -n 's#^\([0-9]*\.[0-9]*\.[0-9]*\)\.0/24$#\1.1#p')}
[ -n "$GW" ] || die "gateway unknown for $NET: set SITE_GATEWAY (the Docker network's gateway)"
[ -f "$HBA" ] || die "hba file $HBA not found (set HBA_FILE)"
psqlc() { docker exec -i -u postgres "$C" psql -q -v ON_ERROR_STOP=1 -U postgres "$@"; }

echo "Plan for site '$KEY':"
echo "  database $DB (connect only for ${R}_guest, ${R}_member, ${R}_exclusive, sync_writer)"
echo "  roles ${R}_guest|member|exclusive: connection limit 5, statement_timeout 10s"
echo "  pg_hba: hostssl $DB ${R}_guest,${R}_member,${R}_exclusive $NET scram-sha-256"
echo "  pg_hba: hostssl $DB sync_writer $WRITER scram-sha-256"
echo "  pg_hba: host all ${R}_* all reject (anything else for these roles)"
echo "  pg_hba: host all all $GW/32 reject (the subnet's gateway)"
echo "  pg_hba file: $HBA (copy .old_<time> before the change)"
echo "  passwords -> $ENVF (mode 600)"
[ "$GO" = "--yes" ] || { echo "Nothing changed. Add --yes to do it."; exit 0; }

# passwords: kept if the env file has them already
umask 077
touch "$ENVF"; chmod 600 "$ENVF"
pw() { v=$(grep -E "^$1=" "$ENVF" | head -1 | cut -d= -f2- || true); [ -n "$v" ] || { v=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'); echo "$1=$v" >> "$ENVF"; }; printf '%s' "$v"; }
PG=$(pw PUBLIC_DB_PASSWORD_GUEST); PM=$(pw PUBLIC_DB_PASSWORD_MEMBER); PE=$(pw PUBLIC_DB_PASSWORD_EXCLUSIVE)
grep -q '^PUBLIC_DB_NAME=' "$ENVF" || echo "PUBLIC_DB_NAME=$DB" >> "$ENVF"
grep -q '^PUBLIC_DB_USER=' "$ENVF" || echo "PUBLIC_DB_USER=${R}_guest" >> "$ENVF"
grep -q '^PUBLIC_DB_PASSWORD=' "$ENVF" || echo "PUBLIC_DB_PASSWORD=$PG" >> "$ENVF"

# roles (passwords go in on stdin, never on a command line)
psqlc -d postgres <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = '${R}_guest') then create role ${R}_guest login; end if;
  if not exists (select 1 from pg_roles where rolname = '${R}_member') then create role ${R}_member login; end if;
  if not exists (select 1 from pg_roles where rolname = '${R}_exclusive') then create role ${R}_exclusive login; end if;
end \$\$;
alter role ${R}_guest password '$PG' connection limit 5;
alter role ${R}_member password '$PM' connection limit 5;
alter role ${R}_exclusive password '$PE' connection limit 5;
alter role ${R}_guest set statement_timeout = '10s';
alter role ${R}_member set statement_timeout = '10s';
alter role ${R}_exclusive set statement_timeout = '10s';
SQL
psqlc -d postgres -tAc "select 1 from pg_database where datname = '$DB'" | grep -q 1 || psqlc -d postgres -c "create database $DB owner postgres"
psqlc -d postgres <<SQL
revoke connect, temporary on database $DB from public;
grant connect on database $DB to ${R}_guest, ${R}_member, ${R}_exclusive, sync_writer;
SQL
# the schema of sql/001, with this site's roles in place of HP's
sed "s/site_hp_/${R}_/g" "$HERE/sql/001_public_v1.sql" | psqlc -d "$DB"

hba() {
  # written in place (same inode): the server bind-mounts the single file, and `sed -i` would replace it with a new
  # file the container never sees
  grep -qxF "$1" "$HBA" && return 0
  t=$(mktemp); { echo "$1"; cat "$HBA"; } > "$t"
  cp -p "$HBA" "$HBA.old_$(date +%Y%m%d%H%M%S%N)"
  cat "$t" > "$HBA"; rm -f "$t"
}
# each line goes to the top, so the reject is written first and ends up under the allow line: the site's
# roles get in only to their own database, only with TLS, only from their subnet; anything else is refused
hba "host all ${R}_guest,${R}_member,${R}_exclusive all reject"
hba "hostssl $DB ${R}_guest,${R}_member,${R}_exclusive $NET scram-sha-256"
hba "hostssl $DB sync_writer $WRITER scram-sha-256"
hba "host all all $GW/32 reject"
psqlc -d postgres -tAc "select pg_reload_conf()" >/dev/null
echo "Done: $DB, roles ${R}_*, pg_hba line, passwords in $ENVF."
echo "Next: the CRM publishes into $DB (REQ-008 C4b, websites.attributes.mirror_db = '$DB')."
