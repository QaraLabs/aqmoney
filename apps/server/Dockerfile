# syntax=docker/dockerfile:1
# The AqMoney server. Build from the repository root, which holds the lockfile, the catalog and
# the patches:
#
#   git submodule update --init --depth 1 contrib/ZenPlugins
#   docker build -f apps/server/Dockerfile -t aqmoney-server .
#
# The submodule holds ZenMoney's bank plugins and receipt fetchers (GPL-3.0), which bank sync and
# receipts run: the build needs it checked out.
#
# Dockerfile.dockerignore, beside this file, decides what of the repository the build sees.

FROM node:24-slim AS deps
# The version the root package.json asks for (devEngines.packageManager).
RUN npm install --global pnpm@11.5.1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
COPY apps/server/package.json ./apps/server/
# The server's production dependencies only. Nothing is compiled: SQLite is Node's own, and
# esbuild, which bundles a bank plugin before it runs, comes as a binary.
RUN pnpm install --frozen-lockfile --prod --filter @aqmoney/server

# What ZenPlugins' plugins import. One of its dependencies comes from git; nothing of it is built
# or run here.
FROM node:24-slim AS plugins
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --force yarn@1.22.22
WORKDIR /app/contrib/ZenPlugins
COPY contrib/ZenPlugins/package.json contrib/ZenPlugins/yarn.lock ./
RUN yarn install --frozen-lockfile --production --ignore-scripts --non-interactive \
    && yarn cache clean

FROM node:24-slim
ENV NODE_ENV=production \
    AQMONEY_HOST=0.0.0.0 \
    AQMONEY_PORT=8080 \
    AQMONEY_DB=/data/aqmoney.db
# pnpm links apps/server/node_modules into the store under /app/node_modules, so both keep their
# places. Node runs the TypeScript source directly: there is no build.
WORKDIR /app/apps/server
COPY --from=deps /app/node_modules /app/node_modules
COPY --from=deps /app/apps/server/node_modules ./node_modules
COPY apps/server/package.json ./
COPY apps/server/drizzle ./drizzle
COPY apps/server/src ./src
# Where the server looks for ZenPlugins unless AQMONEY_ZENPLUGINS names another place.
COPY --from=plugins /app/contrib/ZenPlugins /app/contrib/ZenPlugins
COPY contrib/ZenPlugins/src /app/contrib/ZenPlugins/src
# `docker run <image> <command>` and `docker exec <container> aqmoney-server <command>`.
RUN printf '#!/bin/sh\nexec node /app/apps/server/src/bin.ts "$@"\n' > /usr/local/bin/aqmoney-server \
    && chmod +x /usr/local/bin/aqmoney-server \
    && mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
# The port is read from AQMONEY_PORT: change it there, not with --port.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.AQMONEY_PORT}/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["aqmoney-server"]
CMD ["serve"]
