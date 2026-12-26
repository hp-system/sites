// check-theo.mjs — theo/ and redirects/ must be exactly Theo's files (D-20261211-SS-1: copy, never edit).
//   node scripts/check-theo.mjs           fails when a file differs from theo.sha256 / redirects.sha256, is missing or was added
//   node scripts/check-theo.mjs --write   rewrites both manifests (only sync-theo.sh calls this)
// redirects/ is his old-address map (docs/REDIRECTS.md, docs/redirects/*; sites #644), checked once it is there.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const commit = () => readFileSync(join(root, 'THEO_COMMIT'), 'utf8').trim();

/** sha256 lines of every file under dir, sorted by path. */
function lines(dir) {
  const files = [];
  (function walk(d) {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(relative(dir, p).split('\\').join('/'));
    }
  })(dir);
  return files.map((f) => `${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}  ${f}`);
}

const SETS = [['theo', 'theo.sha256', true], ['redirects', 'redirects.sha256', false]];   // [dir, manifest, required]
let failed = false;
for (const [name, file, required] of SETS) {
  const dir = join(root, name), manifest = join(root, file);
  if (!existsSync(dir)) {
    if (required || existsSync(manifest)) { console.error(`${name}/ missing: run scripts/sync-theo.sh`); failed = true; }
    continue;
  }
  const have = lines(dir);
  if (process.argv.includes('--write')) { writeFileSync(manifest, have.join('\n') + '\n'); continue; }
  if (!existsSync(manifest)) { console.error(`${file} missing: run scripts/sync-theo.sh`); failed = true; continue; }
  const want = new Set(readFileSync(manifest, 'utf8').trim().split('\n'));
  const got = new Set(have);
  const bad = [...want].filter((l) => !got.has(l)).map((l) => 'changed or missing: ' + l.slice(66))
    .concat([...got].filter((l) => !want.has(l)).map((l) => 'changed or added: ' + l.slice(66)));
  if (bad.length) {
    console.error(`${name}/ differs from Theo's commit ${commit()}:\n  ` + bad.join('\n  '));
    console.error(`Never edit ${name}/. Ask Theo to change his repo, then run scripts/sync-theo.sh <commit>.`);
    failed = true;
    continue;
  }
  console.log(`${name}/ ok: ${have.length} files = THEO_COMMIT`);
}
process.exit(failed ? 1 : 0);
