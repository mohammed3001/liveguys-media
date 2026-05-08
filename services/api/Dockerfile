FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

# ── builder ──────────────────────────────────────────────────────────────────
FROM base AS builder
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/ ./packages/
COPY services/api/package.json ./services/api/

RUN pnpm install --frozen-lockfile

COPY services/api/ ./services/api/

RUN pnpm --filter @liveguys/api build

# ── runner ────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs && \
    adduser  --system --uid 1001 hono

COPY --from=builder --chown=hono:nodejs /app/services/api/dist ./dist
COPY --from=builder --chown=hono:nodejs /app/services/api/package.json ./package.json
COPY --from=builder --chown=hono:nodejs /app/node_modules ./node_modules

USER hono

EXPOSE 4800

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:4800/health || exit 1

CMD ["node", "dist/index.js"]
