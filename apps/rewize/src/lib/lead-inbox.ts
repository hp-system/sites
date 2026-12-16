// Copy of apps/hp/src/lib/lead-inbox.ts (both move to packages/kit later). The lead inbox (D-20261216-SS-1): a form goes into this site's own public database as one row, insert-only, and the
// CRM pulls it from there (packages/public-schema/sql/002_lead_inbox.sql). The body is exactly what the CRM endpoint
// takes today, so the CRM replays it through the same checks.
// On only when LEAD_INBOX=1 AND LEAD_DB_PASSWORD is set (the server's env file, written by bin/lead-inbox.sh) AND the
// public DB host is known. Otherwise, and whenever a write fails, the caller keeps the CRM API path of today.
// The log never carries a name, an e-mail or a phone: only that a lead went in, or why it did not.
import pg from 'pg';
import { readFileSync } from 'node:fs';

const env = (k: string): string | undefined => process.env[k]?.trim() || undefined;
const HOST = env('PUBLIC_DB_HOST');
const PASSWORD = env('LEAD_DB_PASSWORD');
export const leadInboxOn = env('LEAD_INBOX') === '1' && !!HOST && !!PASSWORD;

/** The CRM endpoint → the inbox kind. Anything else (member-ticket calls, files) never goes to the inbox. */
export const INBOX_KIND: Record<string, 'inquiry' | 'appointment' | 'property_submission'> = {
  '/site/inquiry': 'inquiry', '/site/appointment': 'appointment', '/site/property-submission': 'property_submission',
  'inquiry': 'inquiry', 'appointment': 'appointment', 'property-submission': 'property_submission',
};

let pool: pg.Pool | null = null;
function db(): pg.Pool {
  if (pool) return pool;
  const ca = env('PUBLIC_DB_CA');
  pool = new pg.Pool({
    host: HOST, port: Number(env('PUBLIC_DB_PORT') ?? 5432), database: env('LEAD_DB_NAME'), user: env('LEAD_DB_USER'),
    password: PASSWORD, max: 2, connectionTimeoutMillis: 3_000, query_timeout: 5_000, idleTimeoutMillis: 60_000,
    ssl: ca ? { ca: readFileSync(ca, 'utf8'), servername: HOST, rejectUnauthorized: true } : { rejectUnauthorized: true },
  });
  pool.on('error', (e) => console.error(`[lead-inbox] pool: ${e.message}`));
  return pool;
}

const ipOf = (v: string | undefined): string | null => {
  const s = (v ?? '').split(',')[0].trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(s) ? s : null;
};
const originOf = (v: string | undefined): string | null => (v && /^https?:\/\//.test(v) && v.length <= 200 ? v : null);

/**
 * One lead into the inbox. `path` is the CRM endpoint the body is for; `headers` are the ones the API call would carry
 * (the visitor's IP and the site's origin are kept, nothing else). Returns false when the inbox is off, the endpoint is
 * not an inbox kind, or the write failed: the caller then sends to the CRM API as before.
 */
export async function putLead(path: string, headers: Record<string, string>, body: unknown): Promise<boolean> {
  const kind = INBOX_KIND[path];
  if (!leadInboxOn || !kind || !body || typeof body !== 'object' || Array.isArray(body)) return false;
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  try {
    await db().query('insert into inbox.lead (kind, body, client_ip, origin) values ($1, $2, $3, $4)',
      [kind, JSON.stringify(body), ipOf(h['cf-connecting-ip'] ?? h['x-forwarded-for']), originOf(h.origin)]);
    return true;
  } catch (e) {
    console.error(`[lead-inbox] not written (${kind}): ${(e as Error).message}; the CRM API path is used`);
    return false;
  }
}
