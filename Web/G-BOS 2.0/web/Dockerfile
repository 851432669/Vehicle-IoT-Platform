# 在 Linux 构建三套前端，避免把 Windows node_modules 带入生产。
FROM node:24-alpine AS build
WORKDIR /build
COPY portal/package*.json portal/
COPY workspace/package*.json workspace/
COPY globe/package*.json globe/
RUN npm ci --prefix portal --no-audit --no-fund  && npm ci --prefix workspace --no-audit --no-fund  && npm ci --prefix globe --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN node scripts/build.mjs

FROM node:24-alpine
# 运行镜像不需要包管理器，缩小体积和依赖攻击面（强制拉取最新 OpenSSL 修复包避免命中旧构建缓存）。
RUN apk update && apk upgrade --no-cache && apk add --no-cache 'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0' && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0     NODE_OPTIONS=--max-old-space-size=320 NEXT_TELEMETRY_DISABLED=1     GBOS2_AVATAR_DIR=/app/data/avatars GBOS2_SIMULATION_DIR=/app/data/simulation GBOS2_AI_DIR=/app/data/ai-sessions GBOS2_BGE_SOCKET=/app/data/bge129.sock
COPY --from=build --chown=node:node /build/workspace/.next/standalone ./
COPY --from=build --chown=node:node /build/workspace/.next/static ./.next/static
COPY --from=build --chown=node:node /build/workspace/public ./public
COPY scripts/production-entry.mjs ./web-entry.mjs
RUN mkdir -p /app/data/avatars /app/data/simulation /app/data/ai-sessions /app/data/ai-config /app/data/ai-knowledge && chown -R node:node /app/data
USER node
EXPOSE 3000
CMD ["node","web-entry.mjs"]

