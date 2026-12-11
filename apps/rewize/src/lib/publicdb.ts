// The public DB reader for ReWize: its own database `pubdb_rewize` on `public-db` (D-20261207-SS-2), role
// `site_rewize_guest`, written by `new-site.sh` into public-db.env (REQ-010 S7). Same code as apps/hp/src/lib/publicdb.ts;
// both move to packages/kit when the images build from the workspace. On only when PUBLIC_DB_HOST and PUBLIC_DB_PASSWORD
// are set; off in local dev and tests (the server then serves Theo's demo data).
import pg from 'pg';
import { readFileSync } from 'node:fs';

const env = (k: string): string | undefined => process.env[k];
const HOST = env('PUBLIC_DB_HOST');
const PASSWORD = env('PUBLIC_DB_PASSWORD');
export const publicDbOn = !!HOST && !!PASSWORD;

let pool: pg.Pool | null = null;
function db(): pg.Pool {
  if (pool) return pool;
  const ca = env('PUBLIC_DB_CA');
  pool = new pg.Pool({
    host: HOST, port: Number(env('PUBLIC_DB_PORT') ?? 5432), database: env('PUBLIC_DB_NAME') ?? 'pubdb_rewize',
    user: env('PUBLIC_DB_USER') ?? 'site_rewize_guest', password: PASSWORD,
    max: 2, connectionTimeoutMillis: 3_000, query_timeout: 15_000, statement_timeout: 10_000, idleTimeoutMillis: 60_000,
    ssl: ca ? { ca: readFileSync(ca, 'utf8'), servername: HOST, rejectUnauthorized: true } : { rejectUnauthorized: true },
  });
  pool.on('error', (e) => console.error(`[rewize-site] public DB pool: ${e.message}`));
  return pool;
}

export async function publicChangedAt(): Promise<string | null> {
  const r = await db().query<{ changed_at: Date | null }>('select changed_at from public_v1.sync_state');
  return r.rows[0]?.changed_at?.toISOString() ?? null;
}

/** Both guest sets in feed order: everyone, and Greece (energy-certificate rule: gr_visible). */
export async function publicSets<T>(): Promise<{ all: T[]; gr: T[]; changedAt: string | null }> {
  const [rows, at] = await Promise.all([
    db().query<{ gr_visible: boolean; doc: T }>('select gr_visible, doc from public_v1.property order by ord'),
    publicChangedAt(),
  ]);
  return { all: rows.rows.map((r) => r.doc), gr: rows.rows.filter((r) => r.gr_visible).map((r) => r.doc), changedAt: at };
}
