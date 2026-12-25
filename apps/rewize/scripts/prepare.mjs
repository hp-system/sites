// prepare.mjs — builds public/ from theo/ (Theo's files, unchanged) and bridge/ (ours).
// Theo's HTML pages, robots.txt and llms.txt are left out: the server serves those (src/pages), so it can add the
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
    // HTML, robots.txt and llms.txt: served by src/pages. The listing data: served by src/pages/data from the CRM (or, with no
    // public DB, from theo/data itself), so it must not shadow those routes as static files.
    return !(/^\/[^/]+\.html$/.test(rel) || rel === '/robots.txt' || rel === '/llms.txt' || rel === '/data/listings.json' || rel === '/data/est.json' || rel === '/data/demo-user.json' || rel.startsWith('/data/property'));
  },
});
cpSync(join(root, 'bridge'), join(pub, '_rw'), { recursive: true });
// extra/: our own files for paths Theo's pages name but his folder lacks (e.g. assets/img/og-rewize.jpg, plan §7 Q11).
// Never over a file of his: a file in theo/ always wins (force: false).
cpSync(join(root, 'extra'), pub, { recursive: true, force: false, errorOnExist: false });
console.log(`public/ ready: ${readdirSync(pub).length} entries from theo/ + bridge/`);
