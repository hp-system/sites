// The old rewize.com addresses that move (plan readiness-20261218-plan-rewize-ssr §5 phase 7, sites #644). The map is
// Theo's, copied unchanged into redirects/ by scripts/sync-theo.sh (hashes in redirects.sha256, checked like theo/):
//   redirects/old-sitemap-2026-11-11.csv   old_url,status,new_url,note    the rows with status 301 (REDIRECTS.md §1)
//   redirects/additions-2026-12-16.csv     old_url,status_today,new_url,note   the rows whose note starts with 301
//                                          (the T6 duplicates /el/indication-order …, /akinita/athina)
// A row whose old address is a pattern («…», «N», «*», another host) is not a redirect of one address: the list's
// ?page&limit&order is a form routes.ts normalises, ?ids= is a filtered view (noindex, canonical /akinita), and an
// agent's subdomain is still undecided (Theo §7.2). Those rows are left out here and listed by patternRows().
// Listing numbers (/akinito/<id>) are not in the map: the CRM keeps the old rewize.com numbers or not (D-20261221-SS-1
// §3, open); until that is decided a listing's address answers 200 when the number is in the catalogue, else 404.
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DIR = resolve(process.env.REDIRECTS_DIR || 'redirects');
export const FILES = ['old-sitemap-2026-11-11.csv', 'additions-2026-12-16.csv'];

/** One CSV line → its fields (quotes as in RFC 4180). */
export function csvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export interface Row { file: string; old: string; status: string; target: string; note: string }
export function rows(): Row[] {
  const out: Row[] = [];
  for (const file of FILES) {
    const p = join(DIR, file);
    if (!existsSync(p)) continue;
    const lines = readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const l of lines.slice(1)) {
      const [old, status, target, note] = csvLine(l);
      out.push({ file, old, status, target, note: note ?? '' });
    }
  }
  return out;
}

const isMove = (r: Row) => (r.file.startsWith('old-sitemap') ? r.status.trim() === '301' : /^301\b/.test(r.note.trim()));
const isPattern = (r: Row) => /[…*]|[?&][a-z]+=N\b/.test(r.old) || !/^https:\/\/rewize\.com\//.test(r.old);
// the old path as routes.ts normalise() has it by then: decoded, lower case, no trailing slash
const pathOf = (u: string) => { const x = new URL(u); let p = x.pathname; try { p = decodeURIComponent(p); } catch { /* as is */ } return (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p).toLowerCase(); };

let MAP: Map<string, string> | null = null;
/** decoded old path → new path (the moves of one address each). */
export function moves(): Map<string, string> {
  if (MAP) return MAP;
  MAP = new Map();
  for (const r of rows()) {
    if (!isMove(r) || isPattern(r)) continue;
    const to = new URL(r.target);
    MAP.set(pathOf(r.old), to.pathname + to.search);
  }
  return MAP;
}

/** The rows that are patterns, not addresses (reported by the test, never redirected here). */
export function patternRows(): Row[] { return rows().filter(isPattern); }

/** The new address of an old one (`path` decoded, normalised by routes.ts), or null. */
export function moved(path: string): string | null { return moves().get(path) ?? null; }
