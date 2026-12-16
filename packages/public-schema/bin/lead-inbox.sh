#!/bin/sh
# lead-inbox.sh — the lead inbox of one site in its own public database (D-20261216-SS-1, sql/002_lead_inbox.sql).
# Run on rw-front-web as root, next to the `public-db` container, by Sergei or George.
#
#   lead-inbox.sh <key> <site subnet> <env file>            # prints the plan, changes nothing
#   lead-inbox.sh <key> <site subnet> <env file> --yes      # does it
#   e.g. lead-inbox.sh hp     172.30.0.0/24  /opt/ealida/hp-site/public-db.env --yes
#        lead-inbox.sh rewize 172.31.21.0/24 /opt/rewize-site/public-db.env --yes
#
# What it does, idempotent (a second run changes nothing and keeps the password):
#  1. role `site_<key>_leads`: login, connection limit 3, statement_timeout 5 s; its password generated here and
#     written only to <env file> (mode 600) as LEAD_DB_PASSWORD, with LEAD_DB_NAME and LEAD_DB_USER; never printed;
#  2. role `lead_reader` for the CRM puller: created NOLOGIN if it does not exist. Its password is the CRM's
#     business (it lives only in the CRM's env file); this script never sets or prints it;
#  3. the schema of sql/002 in the site's database (`pubdb` for hp, `pubdb_<key>` otherwise), with this site's role;
#  4. pg_hba: the leads role only to its own database, only with TLS, only from <subnet>, anything else rejected;
#     `lead_reader` only from the CRM (WRITER_ADDR, default 10.90.0.1/32); the subnet's gateway stays rejected,
#     above every allow line; then a reload.
# The site writes into the inbox only when its env also has LEAD_INBOX=1 (apps/*/src/lib/lead-inbox.ts); until then
# forms keep the CRM API path, so running this script changes nothing for visitors.
# Undo: `alter role site_<key>_leads nologin` and remove its pg_hba lines (R-001: the table stays).
set -eu
KEY=${1:-}; NET=${2:-}; ENVF=${3:-}; GO=${4:-}
C=${PUBLIC_DB_CONTAINER:-public-db}
HBA=${HBA_FILE:-/opt/hp-public-db/conf/pg_hba.conf}   # on the host, not in the container
WRITER=${WRITER_ADDR:-10.90.0.1/32}   # the CRM (rw-core over WireGuard)
HERE=$(cd "$(dirname "$0")/.." && pwd)
die() { echo "lead-inbox: $*" >&2; exit 1; }
echo "$KEY" | grep -Eq '^[a-z][a-z0-9]{1,19}$' || die "key: lower-case letters and digits, 2-20, e.g. rewize"
echo "$NET" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$' || die "subnet like 172.31.21.0/24"
[ -n "$ENVF" ] || die "env file path missing"
if [ "$KEY" = hp ]; then DB=pubdb; else DB="pubdb_$KEY"; fi
R="site_${KEY}_leads"
GW=${SITE_GATEWAY:-$(echo "$NET" | sed -n 's#^\([0-9]*\.[0-9]*\.[0-9]*\)\.0/24$#\1.1#p')}
[ -n "$GW" ] || die "gateway unknown for $NET: set SITE_GATEWAY (the Docker network's gateway)"
[ -f "$HBA" ] || die "hba file $HBA not found (set HBA_FILE)"
psqlc() { docker exec -i -u postgres "$C" psql -q -v ON_ERROR_STOP=1 -U postgres "$@"; }
psqlc -d postgres -tAc "select 1 from pg_database where datname = '$DB'" | grep -q 1 || die "database $DB does not exist (new-site.sh first)"

echo "Plan for the lead inbox of '$KEY':"
echo "  database $DB: schema inbox, table inbox.lead (sql/002), insert-only for $R"
echo "  role $R: connection limit 3, statement_timeout 5s; password -> $ENVF (mode 600)"
echo "  role lead_reader: kept as it is (created NOLOGIN only if missing); select + mark on inbox.lead"
echo "  pg_hba: hostssl $DB $R $NET scram-sha-256 · host all $R all reject"
echo "  pg_hba: hostssl $DB lead_reader $WRITER scram-sha-256"
echo "  pg_hba: host all all $GW/32 reject kept at the top"
echo "  pg_hba file: $HBA (copy .old_<time> before each change)"
[ "$GO" = "--yes" ] || { echo "Nothing changed. Add --yes to do it."; exit 0; }

umask 077
touch "$ENVF"; chmod 600 "$ENVF"
PW=$(grep -E '^LEAD_DB_PASSWORD=' "$ENVF" | head -1 | cut -d= -f2- || true)
[ -n "$PW" ] || { PW=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'); echo "LEAD_DB_PASSWORD=$PW" >> "$ENVF"; }
grep -q '^LEAD_DB_NAME=' "$ENVF" || echo "LEAD_DB_NAME=$DB" >> "$ENVF"
grep -q '^LEAD_DB_USER=' "$ENVF" || echo "LEAD_DB_USER=$R" >> "$ENVF"

# roles (the password goes in on stdin, never on a command line)
psqlc -d postgres <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = '$R') then create role $R login; end if;
  if not exists (select 1 from pg_roles where rolname = 'lead_reader') then create role lead_reader nologin; end if;
end \$\$;
alter role $R login password '$PW' connection limit 3;
alter role $R set statement_timeout = '5s';
grant connect on database $DB to $R, lead_reader;
SQL
sed "s/site_hp_leads/$R/g" "$HERE/sql/002_lead_inbox.sql" | psqlc -d "$DB"

top() {
  # the line goes to the top (moved there if it is already in the file), written in place (same inode): the server
  # bind-mounts the single file, and `sed -i` would replace it with a new file the container never sees
  [ "$(head -1 "$HBA")" = "$1" ] && return 0
  t=$(mktemp); { echo "$1"; grep -vxF "$1" "$HBA" || true; } > "$t"
  cp -p "$HBA" "$HBA.old_$(date +%Y%m%d%H%M%S%N)"
  cat "$t" > "$HBA"; rm -f "$t"
}
has() { grep -qxF "$1" "$HBA"; }
# reject first, allow above it; the gateway reject last, so it ends up above every allow line
has "host all $R all reject" || top "host all $R all reject"
has "hostssl $DB $R $NET scram-sha-256" || top "hostssl $DB $R $NET scram-sha-256"
has "hostssl $DB lead_reader $WRITER scram-sha-256" || top "hostssl $DB lead_reader $WRITER scram-sha-256"
top "host all all $GW/32 reject"
psqlc -d postgres -tAc "select pg_reload_conf()" >/dev/null
echo "Done: inbox.lead in $DB, role $R, pg_hba lines, LEAD_DB_* in $ENVF."
echo "Next: LEAD_INBOX=1 in the site's env when the CRM pulls from $DB (REQ-013); until then nothing changes for visitors."
