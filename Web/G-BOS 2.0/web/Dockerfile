# 在 Linux 构建三套前端，避免把 Windows node_modules 带入生产。
FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY portal/package*.json portal/
COPY workspace/package*.json workspace/
COPY globe/package*.json globe/
RUN npm ci --prefix portal --no-audit --no-fund  && npm ci --prefix workspace --no-audit --no-fund  && npm ci --prefix globe --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN node scripts/build.mjs

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0     NODE_OPTIONS=--max-old-space-size=320 NEXT_TELEMETRY_DISABLED=1     GBOS2_AVATAR_DIR=/app/data/avatars GBOS2_SIMULATION_DIR=/app/data/simulation
COPY --from=build --chown=node:node /build/workspace/.next/standalone ./
COPY --from=build --chown=node:node /build/workspace/.next/static ./.next/static
COPY --from=build --chown=node:node /build/workspace/public ./public
COPY scripts/production-entry.mjs ./web-entry.mjs
RUN mkdir -p /app/data/avatars /app/data/simulation && chown -R node:node /app/data
USER node
EXPOSE 3000
CMD ["node","web-entry.mjs"]

