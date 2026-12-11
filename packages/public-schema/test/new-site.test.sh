#!/bin/sh
# Test of bin/new-site.sh on a throw-away postgres:17-alpine set up like public-db on rw-front-web
# (/opt/hp-public-db/docker-compose.yml): TLS, --auth-local=peer, hba_file = one file bind-mounted read-only from the
# host, local connections only for postgres by peer. Run by hand:
#   sh packages/public-schema/test/new-site.test.sh
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=pubdb-newsite-test; T=$(mktemp -d); F=0
ok() { if [ "$1" = 0 ]; then echo "OK   $2"; else echo "FAIL $2"; F=$((F+1)); fi; }
P() { docker exec -i -u postgres $C psql "$@"; }   # admin psql as on the server (peer)
docker rm -f $C >/dev/null 2>&1
( cd "$T" && MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -keyout server.key -out server.crt >/dev/null 2>&1 )
mkdir "$T/conf"
# the server's hba, with 127.0.0.1 in place of the subnets
cat > "$T/conf/pg_hba.conf" <<'HBA'
local    all       postgres                                             peer
local    all       all                                                  reject
hostssl  pubdb     sync_writer                                          127.0.0.1/32   scram-sha-256
hostssl  pubdb     site_hp_guest,site_hp_member,site_hp_exclusive       127.0.0.1/32   scram-sha-256
host     all       all                                                  0.0.0.0/0      reject
host     all       all                                                  ::/0           reject
HBA
W=$(cygpath -m "$T" 2>/dev/null || echo "$T")
MSYS_NO_PATHCONV=1 docker create --name $C -e POSTGRES_PASSWORD=test -e POSTGRES_DB=pubdb \
  -e POSTGRES_INITDB_ARGS='--auth-local=peer --auth-host=scram-sha-256' \
  -v "$W/conf/pg_hba.conf:/etc/postgresql/pg_hba.conf:ro" postgres:17-alpine sh -c \
  'cp /certs/server.* /tmp/ && chown postgres /tmp/server.* && chmod 600 /tmp/server.key && exec docker-entrypoint.sh postgres -c hba_file=/etc/postgresql/pg_hba.conf -c ssl=on -c ssl_cert_file=/tmp/server.crt -c ssl_key_file=/tmp/server.key' >/dev/null
mkdir "$T/certs" && cp "$T/server.crt" "$T/server.key" "$T/certs/" && docker cp "$T/certs" $C:/certs >/dev/null && docker start $C >/dev/null
i=0; until P -d pubdb -c 'select 1' >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && break; sleep 1; done
sleep 2; i=0; until P -d pubdb -c 'select 1' >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 30 ] && break; sleep 1; done
docker exec $C psql -U postgres -d pubdb -c 'select 1' >/dev/null 2>&1; [ $? != 0 ]; ok $? "as on the server: root cannot use psql as postgres (peer)"
# HP as on the server: pubdb with 001 and the site_hp_* roles
P -q -d pubdb >/dev/null <<SQL
create role sync_writer login password 'w'; create role site_hp_guest login password 'hp';
create role site_hp_member login; create role site_hp_exclusive login;
SQL
P -q -d pubdb < "$HERE/sql/001_public_v1.sql" >/dev/null
P -q -d pubdb -c "insert into pub.property values ('7001',1,'guest',true,'{}')" >/dev/null
export HBA_FILE="$T/conf/pg_hba.conf" SITE_GATEWAY=127.0.0.9
ENVF="$T/rewize.env"
PUBLIC_DB_CONTAINER=$C sh "$HERE/bin/new-site.sh" rewize 127.0.0.1/32 "$ENVF" >/dev/null
P -tAc "select 1 from pg_database where datname='pubdb_rewize'" | grep -q 1; [ $? = 1 ]; ok $? "without --yes nothing changes"

PUBLIC_DB_CONTAINER=$C WRITER_ADDR=127.0.0.1/32 sh "$HERE/bin/new-site.sh" rewize 127.0.0.1/32 "$ENVF" --yes >/dev/null; ok $? "--yes runs"
PW=$(grep '^PUBLIC_DB_PASSWORD=' "$ENVF" | cut -d= -f2)
q() { docker exec -e PGPASSWORD="$3" $C psql "host=127.0.0.1 sslmode=require dbname=$1 user=$2" -tAc "$4" 2>&1; }
r=$(q pubdb_rewize site_rewize_guest "$PW" "select count(*) from public_v1.property"); [ "$r" = 0 ]; ok $? "the new site's role reads its own views over TLS ($r)"
r=$(q pubdb_rewize site_rewize_guest "$PW" "select count(*) from pub.property"); echo "$r" | grep -q "permission denied"; ok $? "the new site's role cannot read the base tables"
r=$(q pubdb site_rewize_guest "$PW" "select 1"); echo "$r" | grep -q -i "permission denied\|no pg_hba\|failed"; ok $? "the new site's role cannot connect to HP's pubdb"
r=$(q pubdb_rewize site_hp_guest hp "select 1"); echo "$r" | grep -q -i "permission denied\|no pg_hba\|failed"; ok $? "HP's role cannot connect to the new site's database"
r=$(docker exec -e PGPASSWORD=nope $C psql "host=127.0.0.1 sslmode=disable dbname=pubdb_rewize user=site_rewize_guest" -tAc "select 1" 2>&1); echo "$r" | grep -q -i "failed\|no pg_hba\|password"; ok $? "no plain connection without TLS"
r=$(P -tAc "select rolconnlimit from pg_roles where rolname='site_rewize_guest'"); [ "$r" = 5 ]; ok $? "connection limit 5 ($r)"
r=$(q pubdb_rewize site_rewize_guest "$PW" "show statement_timeout"); [ "$r" = 10s ]; ok $? "statement_timeout 10s ($r)"
r=$(P -d pubdb -tAc "select count(*) from pub.property"); [ "$r" = 1 ]; ok $? "HP's pubdb untouched ($r row)"
case "$(uname -s)" in MINGW*|MSYS*) echo "SKIP env file mode 600 (no POSIX modes on Windows)";; *) [ "$(stat -c %a "$ENVF")" = 600 ]; ok $? "env file mode 600";; esac
B=$(md5sum < "$ENVF"); H1=$(grep -c pubdb_rewize "$HBA_FILE")
PUBLIC_DB_CONTAINER=$C WRITER_ADDR=127.0.0.1/32 sh "$HERE/bin/new-site.sh" rewize 127.0.0.1/32 "$ENVF" --yes >/dev/null
[ "$B" = "$(md5sum < "$ENVF")" ] && [ "$H1" = "$(grep -c pubdb_rewize "$HBA_FILE")" ]; ok $? "a second run keeps passwords and adds no lines ($H1 hba lines)"
r=$(q pubdb_rewize sync_writer w "insert into pub.property values ('5644',1,'guest',true,'{}'); select count(*) from pub.property"); echo "$r" | tail -1 | grep -qx 1; ok $? "the CRM writer can fill the new database"
sh "$HERE/bin/new-site.sh" hp 127.0.0.1/32 "$ENVF" >/dev/null 2>&1; [ $? != 0 ]; ok $? "key hp is refused"
r=$(MSYS_NO_PATHCONV=1 docker exec $C cat /etc/postgresql/pg_hba.conf | grep -c pubdb_rewize); [ "$r" -ge 2 ]; ok $? "the container sees the new hba lines through the read-only mount ($r)"
ls "$HBA_FILE".old_* >/dev/null 2>&1; ok $? "the previous hba file is kept as .old_<time>"
[ -n "${KEEP:-}" ] && { echo "kept $C $T"; exit; }
docker rm -f $C >/dev/null; rm -rf "$T"
[ $F = 0 ] && echo "ALL OK" || { echo "$F FAIL"; exit 1; }
