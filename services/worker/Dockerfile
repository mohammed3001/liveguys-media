FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

# ── builder ──────────────────────────────────────────────────────────────────
FROM base AS builder
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/ ./packages/
COPY services/worker/package.json ./services/worker/

RUN pnpm install --frozen-lockfile

COPY services/worker/ ./services/worker/

RUN pnpm --filter @liveguys/worker build

# ── runner ────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs && \
    adduser  --system --uid 1001 worker

COPY --from=builder --chown=worker:nodejs /app/services/worker/dist ./dist
COPY --from=builder --chown=worker:nodejs /app/services/worker/package.json ./package.json
COPY --from=builder --chown=worker:nodejs /app/node_modules ./node_modules

USER worker

CMD ["node", "dist/index.js"]
