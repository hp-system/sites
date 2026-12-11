// prepare.mjs — builds public/ from theo/ (Theo's files, unchanged) and bridge/ (ours).
// Theo's HTML pages and robots.txt are left out: the server serves those (src/pages), so it can add the
// robots guard and the bridge script without editing his files.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pub = join(root, 'public');
rmSync(pub, { recursive: true, force: true });
mkdirSync(pub);
cpSync(join(root, 'theo'), pub, {
  recursive: true,
  filter: (src) => {
    const rel = src.slice(join(root, 'theo').length).split('\\').join('/');
    return !(/^\/[^/]+\.html$/.test(rel) || rel === '/robots.txt');
  },
});
cpSync(join(root, 'bridge'), join(pub, '_rw'), { recursive: true });
console.log(`public/ ready: ${readdirSync(pub).length} entries from theo/ + bridge/`);
