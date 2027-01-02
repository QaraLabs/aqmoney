# syntax=docker/dockerfile:1
# Build the optional self-hosted Node server from the repository root.
FROM node:24-slim AS deps
# The version the root package.json asks for (devEngines.packageManager).
RUN npm install --global pnpm@11.5.1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
COPY apps/server/package.json ./apps/server/
COPY packages/engine/package.json ./packages/engine/
COPY packages/mcp/package.json ./packages/mcp/
RUN pnpm install --frozen-lockfile --prod --filter @aqmoney/server...

FROM node:24-slim
ENV NODE_ENV=production \
    AQMONEY_HOST=0.0.0.0 \
    AQMONEY_PORT=8080 \
    AQMONEY_DB=/data/aqmoney.db
# pnpm links each package's node_modules into the store under /app/node_modules, and the other packages
# into the server's, so all keep their places. Node runs the TypeScript source directly: there is no build.
WORKDIR /app/apps/server
COPY --from=deps /app/node_modules /app/node_modules
COPY --from=deps /app/apps/server/node_modules ./node_modules
COPY --from=deps /app/packages/engine /app/packages/engine
COPY packages/engine/src /app/packages/engine/src
COPY --from=deps /app/packages/mcp /app/packages/mcp
COPY packages/mcp/src /app/packages/mcp/src
COPY apps/server/package.json ./
COPY apps/server/drizzle ./drizzle
COPY apps/server/src ./src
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
