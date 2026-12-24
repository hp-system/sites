// build-worker.mjs — bundles the render worker (src/lib/ssr/worker.ts with renderer.ts, shims.ts, transplant.ts) into
// dist/server/ssr-worker.mjs, after `astro build` (sites #641). jsdom stays a package (node_modules, prod deps).
// The server finds the file from its working directory (src/lib/ssr/pool.ts workerFile); without it, renders run in
// the server's own thread.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [join(APP, 'src/lib/ssr/worker.ts')],
  outfile: join(APP, 'dist/server/ssr-worker.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node22', external: ['jsdom'],
  logLevel: 'warning', legalComments: 'none',
});
console.log('dist/server/ssr-worker.mjs built');
