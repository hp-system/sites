#!/bin/sh
# Test of bin/lead-inbox.sh and sql/002_lead_inbox.sql on a throw-away postgres:17-alpine set up like public-db on rw-front-web
# (TLS, peer for local, hba bind-mounted read-only). Run by hand: sh packages/public-schema/test/lead-inbox.test.sh
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=pubdb-leadinbox-test; T=$(mktemp -d); F=0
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
MSYS_NO_PATHCONV=1 docker create --name $C -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=test -e POSTGRES_DB=pubdb \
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
ENVF="$T/hp.env"; echo "PUBLIC_DB_PASSWORD=keep-me" > "$ENVF"
q() { docker exec -e PGPASSWORD="$3" $C psql "host=127.0.0.1 sslmode=require dbname=$1 user=$2" -tAc "$4" 2>&1; }

PUBLIC_DB_CONTAINER=$C sh "$HERE/bin/lead-inbox.sh" hp 127.0.0.1/32 "$ENVF" >/dev/null
r=$(P -d pubdb -tAc "select count(*) from information_schema.schemata where schema_name='inbox'"); [ "$r" = 0 ]; ok $? "without --yes nothing changes"
PUBLIC_DB_CONTAINER=$C WRITER_ADDR=127.0.0.1/32 sh "$HERE/bin/lead-inbox.sh" hp 127.0.0.1/32 "$ENVF" --yes >/dev/null; ok $? "--yes runs"
grep -qx 'PUBLIC_DB_PASSWORD=keep-me' "$ENVF"; ok $? "the env file's other lines are kept"
LP=$(grep '^LEAD_DB_PASSWORD=' "$ENVF" | cut -d= -f2); [ -n "$LP" ]; ok $? "the leads password is in the env file"
grep -qx 'LEAD_DB_USER=site_hp_leads' "$ENVF" && grep -qx 'LEAD_DB_NAME=pubdb' "$ENVF"; ok $? "LEAD_DB_USER and LEAD_DB_NAME written"
P -q -d postgres -c "alter role lead_reader login password 'lr'" >/dev/null   # on the server the CRM holds this password

B='{"name":"A","email":"a@b.gr","message":"x","lang":"en"}'
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body, client_ip, origin) values ('inquiry', '$B', '203.0.113.5', 'https://hp.rewize.app')"); echo "$r" | grep -q "INSERT 0 1\|^$"; ok $? "the site inserts a lead over TLS ($r)"
r=$(q pubdb site_hp_leads "$LP" "select count(*) from inbox.lead"); echo "$r" | grep -q "permission denied"; ok $? "the site cannot read the inbox, not even its own row"
r=$(q pubdb site_hp_leads "$LP" "update inbox.lead set result='x'"); echo "$r" | grep -q "permission denied"; ok $? "the site cannot change a row"
r=$(q pubdb site_hp_leads "$LP" "delete from inbox.lead"); echo "$r" | grep -q "permission denied"; ok $? "the site cannot delete a row"
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body, taken_at) values ('inquiry', '{}', now())"); echo "$r" | grep -q "permission denied"; ok $? "the site cannot set taken_at"
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body) values ('other', '{}')"); echo "$r" | grep -q "violates check"; ok $? "an unknown kind is refused"
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body) values ('inquiry', '[1]')"); echo "$r" | grep -q "violates check"; ok $? "a body that is not an object is refused"
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body) values ('inquiry', jsonb_build_object('m', repeat('x', 40000)))"); echo "$r" | grep -q "violates check"; ok $? "a body over 32 KB is refused"
r=$(q pubdb site_hp_leads "$LP" "select count(*) from public_v1.property"); echo "$r" | grep -q "permission denied"; ok $? "the leads role cannot read the listings either"
r=$(q pubdb site_hp_guest hp "insert into inbox.lead (kind, body) values ('inquiry', '{}')"); echo "$r" | grep -q -i "permission denied"; ok $? "the guest role cannot write the inbox"
r=$(q pubdb site_hp_leads "$LP" "show statement_timeout"); [ "$r" = 5s ]; ok $? "statement_timeout 5s ($r)"

r=$(q pubdb lead_reader lr "select kind, body->>'email', host(client_ip) from inbox.lead where taken_at is null"); [ "$r" = "inquiry|a@b.gr|203.0.113.5" ]; ok $? "the CRM reads the open lead ($r)"
r=$(q pubdb lead_reader lr "update inbox.lead set taken_at = now(), result = 'ok', crm_ref = 'REQ-1'"); echo "$r" | grep -q "UPDATE 1"; ok $? "the CRM marks it taken"
r=$(q pubdb lead_reader lr "update inbox.lead set body = '{\"name\":\"B\"}'"); echo "$r" | grep -q "only empties"; ok $? "the CRM cannot rewrite what the visitor sent"
r=$(q pubdb lead_reader lr "update inbox.lead set kind = 'appointment'"); echo "$r" | grep -q "permission denied\|only taken_at"; ok $? "the CRM cannot change the kind"
r=$(q pubdb lead_reader lr "update inbox.lead set body = '{}', redacted_at = now(); select body::text, client_ip is null from inbox.lead"); echo "$r" | tail -1 | grep -qx '{}|t'; ok $? "redaction empties the body and the IP ($(echo $r | tail -1))"
r=$(q pubdb lead_reader lr "delete from inbox.lead"); echo "$r" | grep -q "permission denied"; ok $? "the CRM cannot delete a row (R-001)"
r=$(q pubdb lead_reader lr "select count(*) from public_v1.property"); echo "$r" | grep -q "permission denied"; ok $? "lead_reader reads nothing but the inbox"

P -q -d pubdb -c "alter table inbox.lead disable trigger lead_guard; insert into inbox.lead (kind, body) select 'inquiry', '{}' from generate_series(1,5000); alter table inbox.lead enable trigger lead_guard" >/dev/null
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body) values ('inquiry', '{}')"); echo "$r" | grep -q "too many open leads"; ok $? "past 5000 open leads new ones are refused"
P -q -d pubdb -c "alter table inbox.lead disable trigger lead_keep; update inbox.lead set taken_at = now() where taken_at is null; alter table inbox.lead enable trigger lead_keep" >/dev/null

r=$(head -1 "$HBA_FILE"); [ "$r" = "host all all 127.0.0.9/32 reject" ]; ok $? "the gateway reject stays above every allow line"
r=$(P -d pubdb -tAc "select count(*) from pub.property"); [ "$r" = 1 ]; ok $? "the listings are untouched ($r row)"
B1=$(md5sum < "$ENVF"); H1=$(md5sum < "$HBA_FILE")
PUBLIC_DB_CONTAINER=$C WRITER_ADDR=127.0.0.1/32 sh "$HERE/bin/lead-inbox.sh" hp 127.0.0.1/32 "$ENVF" --yes >/dev/null
[ "$B1" = "$(md5sum < "$ENVF")" ] && [ "$H1" = "$(md5sum < "$HBA_FILE")" ]; ok $? "a second run keeps the password and the hba file"
r=$(q pubdb site_hp_leads "$LP" "insert into inbox.lead (kind, body) values ('appointment', '{}')"); echo "$r" | grep -q "INSERT 0 1\|^$"; ok $? "the site still inserts after the second run"
r=$(q pubdb site_hp_leads wrong "select 1"); echo "$r" | grep -q -i "password authentication failed"; ok $? "a wrong password is refused"
r=$(docker exec -e PGPASSWORD="$LP" $C psql "host=127.0.0.1 sslmode=disable dbname=pubdb user=site_hp_leads" -tAc "select 1" 2>&1); echo "$r" | grep -q -i "no pg_hba\|failed\|reject"; ok $? "no plain connection without TLS"
PUBLIC_DB_CONTAINER=$C sh "$HERE/bin/lead-inbox.sh" nosuch 127.0.0.1/32 "$ENVF" --yes >/dev/null 2>&1; [ $? != 0 ]; ok $? "a site without a database is refused"
ls "$HBA_FILE".old_* >/dev/null 2>&1; ok $? "the previous hba file is kept as .old_<time>"
# the sites' own writer (apps/hp/src/lib/lead-inbox.ts, the same file in apps/rewize), end to end over TLS
if command -v node >/dev/null && [ -d "$HERE/../../apps/hp/node_modules/pg" ]; then
  PORT=$(docker port $C 5432/tcp | head -1 | sed 's/.*://')
  # through the published port the client comes from Docker's bridge, so that subnet is the "site subnet" here
  PUBLIC_DB_CONTAINER=$C WRITER_ADDR=127.0.0.1/32 sh "$HERE/bin/lead-inbox.sh" hp 172.16.0.0/12 "$ENVF" --yes >/dev/null
  CA=$(cygpath -m "$T/server.crt" 2>/dev/null || echo "$T/server.crt")
  W() { ( cd "$HERE/../../apps/hp" && env PUBLIC_DB_HOST=localhost PUBLIC_DB_PORT=$PORT PUBLIC_DB_CA="$CA" LEAD_DB_NAME=pubdb LEAD_DB_USER=site_hp_leads LEAD_DB_PASSWORD="$LP" "$@" node --input-type=module -e "
    const { putLead, leadInboxOn } = await import('./src/lib/lead-inbox.ts');
    const a = await putLead('/site/inquiry', { 'X-Forwarded-For': '198.51.100.7', origin: 'https://hp.rewize.app' }, { name: 'W', email: 'w@x.gr', message: 'm' });
    const b = await putLead('member/favorite', {}, { ref: '1' });
    console.log(leadInboxOn, a, b); process.exit(0);" 2>&1 | tee -a "$T/writer.log" | tail -1 ); }
  r=$(W LEAD_INBOX=0); [ "$r" = "false false false" ]; ok $? "the writer is off without LEAD_INBOX=1 ($r)"
  r=$(W LEAD_INBOX=1); [ "$r" = "true true false" ]; ok $? "the writer puts a lead in, and never a non-form call ($r)"
  r=$(q pubdb lead_reader lr "select kind, body->>'email', host(client_ip), origin from inbox.lead where body->>'name' = 'W'"); [ "$r" = "inquiry|w@x.gr|198.51.100.7|https://hp.rewize.app" ]; ok $? "the row has the kind, the body, the IP and the origin ($r)"
  r=$(W LEAD_INBOX=1 LEAD_DB_PASSWORD=wrong); [ "$r" = "true false false" ]; ok $? "a failed write answers false, so the caller uses the API path ($r)"
else echo "SKIP the writer test (node or apps/hp/node_modules missing)"; fi
# a second site: its own database, its own leads role, no way into HP's inbox
P -q -d postgres -c "create database pubdb_rewize" >/dev/null
RENV="$T/rewize.env"
PUBLIC_DB_CONTAINER=$C WRITER_ADDR=127.0.0.1/32 sh "$HERE/bin/lead-inbox.sh" rewize 127.0.0.1/32 "$RENV" --yes >/dev/null; ok $? "a second site (rewize) runs"
RP=$(grep '^LEAD_DB_PASSWORD=' "$RENV" | cut -d= -f2)
r=$(q pubdb_rewize site_rewize_leads "$RP" "insert into inbox.lead (kind, body) values ('property_submission', '{}')"); echo "$r" | grep -q "INSERT 0 1\|^$"; ok $? "rewize inserts into its own inbox"
r=$(q pubdb site_rewize_leads "$RP" "insert into inbox.lead (kind, body) values ('inquiry', '{}')"); echo "$r" | grep -q -i "permission denied\|no pg_hba\|failed"; ok $? "rewize's leads role cannot reach HP's inbox"
r=$(q pubdb_rewize site_hp_leads "$LP" "insert into inbox.lead (kind, body) values ('inquiry', '{}')"); echo "$r" | grep -q -i "permission denied\|no pg_hba\|failed"; ok $? "HP's leads role cannot reach rewize's inbox"
r=$(q pubdb_rewize lead_reader lr "select count(*) from inbox.lead"); [ "$r" = 1 ]; ok $? "the CRM reads rewize's inbox too ($r)"
[ -n "${KEEP:-}" ] && { echo "kept $C $T"; exit; }
docker rm -f $C >/dev/null; rm -rf "$T"
[ $F = 0 ] && echo "ALL OK" || { echo "$F FAIL"; exit 1; }
