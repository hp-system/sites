// The figures line of /llms.txt (llms.ts), in Theo's words: «Catalogue on <date>: N listings (S for sale, R for rent)
// in P prefectures; most in A (n), B (n) and C (n).» Pure (no server state), so
// scripts/test-llms.mjs imports it.
import { idOf } from './crm-listing.ts';
import { PREFECTURE_EN } from './prefectures-en.ts';

const n = (x: number) => x.toLocaleString('en-US');
const dayOf = (s: unknown) => { const d = s ? new Date(String(s)) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
const longDay = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export interface Figures { total: number; sale: number; rent: number; prefectures: [string, number][]; day: Date | null }

/** The catalogue's figures: listings with a public number, by deal and by prefecture (most first, then by name). */
export function figuresOf(ds: { reference?: unknown; createdAt?: unknown; updatedAt?: unknown; attributes?: Record<string, any> }[], at: string | null): Figures {
  let sale = 0, rent = 0, total = 0;
  const by = new Map<string, number>();
  let newest: Date | null = null;
  for (const d of ds) {
    if (!idOf(d as any)) continue;
    total++;
    const a = d.attributes || {};
    if (a.sale_or_rent === 'sale') sale++;
    else if (a.sale_or_rent === 'rent') rent++;
    const p = String(a.prefecture ?? '').trim();
    if (p) by.set(p, (by.get(p) || 0) + 1);
    const t = dayOf(d.updatedAt) ?? dayOf(d.createdAt);
    if (t && (!newest || t > newest)) newest = t;
  }
  const prefectures = [...by].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'el'));
  return { total, sale, rent, prefectures, day: dayOf(at) ?? newest };
}

/** The figures line in his words, or the Greek names that have no English one among the three named. */
export function figuresLine(f: Figures): { line: string } | { unknown: string[] } {
  const top = f.prefectures.slice(0, 3);
  const unknown = top.map(([p]) => p).filter((p) => !PREFECTURE_EN[p]);
  if (unknown.length) return { unknown };
  const named = top.map(([p, c]) => `${PREFECTURE_EN[p].en} (${n(c)})`);
  const most = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0];
  const P = f.prefectures.length;
  return { line: `- Catalogue on ${longDay(f.day!)}: ${n(f.total)} listings (${n(f.sale)} for sale, ${n(f.rent)} for rent) in ${n(P)} prefecture${P === 1 ? '' : 's'}; most in ${most}.` };
}
