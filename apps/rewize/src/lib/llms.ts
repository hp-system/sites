// /llms.txt, generated (redirects/REDIRECTS.md §6: «merge the two and keep it generated»). Only with RW_CLEAN_URLS=1,
// like the sitemaps; else Theo's static file, byte for byte (theo/llms.txt).
// Every text is his file's: the catalogue figures and the search links are the only parts drawn from data.
//   - The figures line («Catalogue on <date>: N listings (S for sale, R for rent) in P prefectures; most in A (n), B (n)
//     and C (n).»): the catalogue the sitemaps use (catalog.ts docs, full set; a listing counts when it has a public
//     number, as in sitemap-listings.xml), its day = the catalogue's changedAt (else, on a fixture, its newest
//     listing's day). Prefecture names in English: prefectures-en.ts.
//   - A line that links a rewize.com address is kept only when every such address on it is in the sitemaps (indexable,
//     200). In his file only the search pages (/akinita/<kind>/<place>) can be left out: their indexability is read
//     from the server render, as for sitemap-search.xml (sitemaps.ts).
// With no data (no public DB, no fixture: his demo files), a prefecture with no English name among the three named,
// or a file of his whose figures line is not found: his file as it is, and an error in the log.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { docs, changedAt } from './catalog';
import { NAMES, urls } from './sitemaps';
import { figuresOf, figuresLine } from './llms-figures.ts';

const THEO = resolve(process.env.THEO_DIR || 'theo');
export const theoLlms = (): string => readFileSync(resolve(THEO, 'llms.txt'), 'utf8');

const FIGURES = /^- Catalogue on [^:\n]+: [\d,]+ listings \([\d,]+ for sale, [\d,]+ for rent\) in [\d,]+ prefectures?; most in [^\n]*\.$/m;
// rewize.com addresses on a line; a pattern such as https://rewize.com/akinito/<id> is not an address
const linksOf = (line: string) => [...line.matchAll(/https:\/\/rewize\.com[^\s)<>]*(<?)/g)].filter((m) => !m[1]).map((m) => m[0]);

export async function llmsTxt(): Promise<string> {
  const his = theoLlms();
  const ds = await docs(null);
  if (!ds || !ds.length) return his;
  const f = figuresOf(ds, changedAt());
  const fl = f.day && f.prefectures.length ? figuresLine(f) : null;
  if (!fl || 'unknown' in fl) {
    console.error(`[rewize-site] llms.txt: Theo's file served: ${fl ? `no English name for ${fl.unknown.join(', ')} (prefectures-en.ts)` : 'no catalogue day or prefecture'}`);
    return his;
  }
  if (!FIGURES.test(his)) { console.error("[rewize-site] llms.txt: Theo's file served: his figures line is not found"); return his; }
  const listed = new Set<string>();
  for (const name of NAMES) for (const u of await urls(name)) listed.add(decodeURI(u.loc));
  const lines = his.replace(FIGURES, fl.line).split('\n').filter((line) => linksOf(line).every((u) => listed.has(decodeURI(u))));
  return lines.join('\n');
}
