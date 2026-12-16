import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

// rewize-site: serves Theo's pages (theo/, copied unchanged) and, from stage 2, connects them to the CRM.
// SSR on Node like HP: the site key, the member cookie and the public-DB password stay on this server
// (D-20261211-SS-1, REQ-008 D5). Theo's assets are copied to public/ by scripts/prepare.mjs; his HTML pages
// go through src/pages/[...path].ts, which adds the robots guard and the bridge script.
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  site: process.env.SITE_URL || 'https://rewize-new.rewize.app',
  server: { port: 4340, host: true },
  devToolbar: { enabled: false },
  // Same reason as HP (B-24): behind the tunnel Astro sees https://localhost, so its own Origin check would
  // refuse every form POST. Our own check comes with the first POST route (stage 3).
  security: { checkOrigin: false },
});
