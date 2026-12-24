// sites#488 (D-20261207-SS-2 point 3): the site keeps showing its last guest sets when the public DB is down —
// from memory while it runs, from the copy on disk after a restart — and goes back to the database when it returns.
// Needs Docker and openssl on the machine (a throw-away postgres:17-alpine with TLS on 127.0.0.1:25432) and the BUILT
// site (`pnpm build`). Not in `pnpm test` (it needs Docker); CI runs it as its own step (S8, sites#606). From apps/hp:
//   node scripts/test-last-data.mjs
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStub } from './stub-api.mjs';

// The database port must lie outside Linux's ephemeral range (32768–60999). The tests before this one open thousands of
// local connections, and any of them can leave the port in TIME_WAIT, so Docker cannot bind it (sites #638).
const PG = 'hp-test-lastdata-pg', PGPORT = Number(process.env.HP_TEST_PG_PORT || 25432), PORT = Number(process.env.HP_TEST_SITE_PORT || 4344), SITE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), 'hp-last-'));
const LAST = join(dir, 'last', 'sets.json');
const sh = (cmd, args, o = {}) => execFileSync(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], ...o }).toString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}`); };

// a CA and a server certificate for 127.0.0.1 (the reader checks the certificate: verify-full)
const ossl = (...a) => sh('openssl', a, { cwd: dir });
ossl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=test-ca', '-keyout', 'ca.key', '-out', 'ca.crt');
ossl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=127.0.0.1', '-keyout', 'server.key', '-out', 'server.csr');
writeFileSync(join(dir, 'ext.cnf'), 'subjectAltName=IP:127.0.0.1\n');
ossl('x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '1', '-extfile', 'ext.cnf', '-out', 'server.crt');
mkdirSync(join(dir, 'certs'));
for (const f of ['server.crt', 'server.key']) copyFileSync(join(dir, f), join(dir, 'certs', f));

const pgReady = async () => {
  for (let i = 0; i < 80; i++) {
    try { sh('docker', ['exec', PG, 'psql', '-U', 'postgres', '-d', 'pubdb', '-c', 'select 1']); return; } catch { await sleep(500); }
  }
  throw new Error('postgres did not start');
};
const psql = (sql) => sh('docker', ['exec', '-i', PG, 'psql', '-q', '-U', 'postgres', '-d', 'pubdb', '-v', 'ON_ERROR_STOP=1'], { input: sql });

const stub = await startStub({ port: Number(process.env.HP_TEST_STUB_PORT || 4345), n: 30, variety: true });
// The property page asks the CRM for a property missing from the set (sites #618): here the CRM says «not found» to that,
// so a 200 still means «in the set the site holds» (10005 is in the CRM's list, never in the database's).
stub.ctl.single = 'none';
let site;
const startSite = async () => {
  site = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(PORT), EALIDA_API: stub.base, SITE_ENV: 'preview',
      PUBLIC_DB_HOST: '127.0.0.1', PUBLIC_DB_PORT: String(PGPORT), PUBLIC_DB_NAME: 'pubdb', PUBLIC_DB_USER: 'postgres',
      PUBLIC_DB_PASSWORD: 'test', PUBLIC_DB_CA: join(dir, 'ca.crt'), LAST_DATA_FILE: LAST,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  site.stderr.on('data', (b) => { for (const l of String(b).split('\n')) if (/public DB|last data|last sets/.test(l)) console.log(`     site: ${l.trim().slice(0, 150)}`); });
  for (let i = 0; i < 60; i++) { try { await fetch(SITE + '/robots.txt'); return; } catch { await sleep(250); } }
};
const stopSite = async () => { site?.kill(); await sleep(1000); };
// a property page answers 200 only when the property is in a set the site holds
const page = async (ref) => (await fetch(`${SITE}/en/property/${ref}`, { redirect: 'manual' })).status;

try {
  try { sh('docker', ['rm', '-f', PG]); } catch { /* none */ }
  sh('docker', ['create', '--name', PG, '-p', `127.0.0.1:${PGPORT}:5432`, '-e', 'POSTGRES_PASSWORD=test', '-e', 'POSTGRES_DB=pubdb',
    'postgres:17-alpine', 'sh', '-c',
    'cp /certs/server.* /tmp/ && chown postgres /tmp/server.* && chmod 600 /tmp/server.key && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/server.crt -c ssl_key_file=/tmp/server.key']);
  sh('docker', ['cp', join(dir, 'certs'), `${PG}:/certs`]);
  sh('docker', ['start', PG]);
  await pgReady();

  // three guest properties only the database has (the stub CRM has 10001+): 7771, 7772, 7773
  const items = (await (await fetch(`${stub.base}/site/properties?limit=3`)).json()).items;
  const docs = items.map((p, i) => ({ ...p, id: `pub-${i}`, reference: String(7771 + i), attributes: { ...p.attributes, onsea_id: 7771 + i } }));
  const rows = docs.map((d, i) => `(${i}, true, '${JSON.stringify(d).replace(/'/g, "''")}'::jsonb)`).join(',');
  psql(`create schema public_v1;
create table public_v1.property (ord int, gr_visible boolean, doc jsonb);
create table public_v1.sync_state (changed_at timestamptz);
insert into public_v1.property values ${rows};
insert into public_v1.sync_state values (now());`);

  await startSite();
  await fetch(`${SITE}/en/properties`); await sleep(2500);
  check('database up: the site shows the database\'s properties', await page('7771') === 200 && await page('10005') !== 200, `7771 ${await page('7771')}, 10005 ${await page('10005')}`);
  await sleep(500);
  check('the last sets are kept on disk, mode 600', existsSync(LAST) && (process.platform === 'win32' || (statSync(LAST).mode & 0o777) === 0o600), LAST);

  sh('docker', ['stop', PG]);
  await sleep(500);
  check('database down, site running: still the database\'s properties (memory)', await page('7772') === 200 && await page('10005') !== 200, `7772 ${await page('7772')}`);

  await stopSite();
  await startSite();
  await fetch(`${SITE}/en/properties`); await sleep(3000);
  check('database down, site restarted: the last sets from disk, not the CRM API', await page('7773') === 200 && await page('10005') !== 200, `7773 ${await page('7773')}, 10005 ${await page('10005')}`);

  sh('docker', ['start', PG]); await pgReady();
  psql(`delete from public_v1.property where doc->'attributes'->>'onsea_id' = '7773'; update public_v1.sync_state set changed_at = now();`);
  for (let i = 0; i < 20 && await page('7773') === 200; i++) { await fetch(`${SITE}/en/properties`); await sleep(2000); }
  check('database back: the site reads it again (a removed property goes)', await page('7773') !== 200 && await page('7771') === 200, `7773 ${await page('7773')}`);
} finally {
  await stopSite();
  try { sh('docker', ['rm', '-f', PG]); } catch { /* gone */ }
  stub.server?.close?.(); stub.close?.();
}
console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
