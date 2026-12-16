// check-theo.mjs — theo/ must be exactly Theo's files (D-20261211-SS-1: copy, never edit).
//   node scripts/check-theo.mjs           fails when a file differs from theo.sha256, is missing or was added
//   node scripts/check-theo.mjs --write   rewrites theo.sha256 (only sync-theo.sh calls this)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = join(root, 'theo');
const manifest = join(root, 'theo.sha256');

const files = [];
(function walk(d) {
  for (const n of readdirSync(d).sort()) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(dir, p).split('\\').join('/'));
  }
})(dir);
const lines = files.map((f) => `${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}  ${f}`);

if (process.argv.includes('--write')) {
  writeFileSync(manifest, lines.join('\n') + '\n');
  process.exit(0);
}
if (!existsSync(manifest)) { console.error('theo.sha256 missing: run scripts/sync-theo.sh'); process.exit(1); }
const want = new Set(readFileSync(manifest, 'utf8').trim().split('\n'));
const have = new Set(lines);
const bad = [...want].filter((l) => !have.has(l)).map((l) => 'changed or missing: ' + l.slice(66))
  .concat([...have].filter((l) => !want.has(l)).map((l) => 'changed or added: ' + l.slice(66)));
if (bad.length) {
  console.error(`theo/ differs from Theo's commit ${readFileSync(join(root, 'THEO_COMMIT'), 'utf8').trim()}:\n  ` + bad.join('\n  '));
  console.error('Never edit theo/. Ask Theo to change his repo, then run scripts/sync-theo.sh <commit>.');
  process.exit(1);
}
console.log(`theo/ ok: ${lines.length} files = THEO_COMMIT`);
