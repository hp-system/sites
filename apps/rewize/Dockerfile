# rewize-site — Theo's site (theo/, unchanged) served by a small Astro SSR server (D-20261211-SS-1).
# Built from this folder alone with its own lockfile, like apps/hp.
FROM node:22-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# --ignore-scripts: pnpm blocks esbuild/sharp postinstall in non-interactive builds (same trap as apps/hp).
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

# Production dependencies only: the test tools (devDependencies, e.g. playwright-core for the SSR oracle, sites #571)
# never reach the image.
FROM node:22-bookworm-slim AS prod-deps
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=prod-deps /app/node_modules ./node_modules
# Theo's HTML pages and robots.txt are read at run time by the server (src/lib/theo.ts).
COPY --from=build /app/theo ./theo
COPY --from=build /app/THEO_COMMIT ./THEO_COMMIT
# His old-address map (src/lib/redirects.ts; sites #644), read at start.
COPY --from=build /app/redirects ./redirects
ENV HOST=0.0.0.0
# Port 80: the tunnel route is http://rewize-site:80 (REQ-010 S4). The compose file lets the `node` user
# bind it (sysctl net.ipv4.ip_unprivileged_port_start=0); no root in the container.
ENV PORT=80
ENV THEO_DIR=/app/theo
# V8 flags for the 512 MB container (sites #575). The server render (RW_SSR) makes and drops two jsdom windows per
# page: a small young generation and a full collection after each render (--expose-gc: lib/ssr/ssr.ts calls gc() when
# the render queue is idle) keep the process near its floor instead of letting the heap grow to V8's defaults.
# Measured on 600–6,000 renders: see the PR of sites #575. scripts/test-ssr.mjs runs its servers with this same line.
ENV NODE_OPTIONS="--expose-gc --max-semi-space-size=4 --max-old-space-size=320"
EXPOSE 80
# the last public sets, on a volume (site standard, sites #532), like apps/hp
RUN mkdir -p /data/last && chmod 700 /data/last && chown -R node:node /data
USER node
CMD ["node", "./dist/server/entry.mjs"]
