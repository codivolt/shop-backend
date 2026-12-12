# Base image with pnpm (installed directly, not via corepack)
FROM node:22-alpine AS base
RUN npm install -g pnpm@11.15.1
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY back/package.json back/pnpm-lock.yaml* ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --config.dangerously-allow-all-builds=true

# Build the application
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY back/ ./
RUN pnpm run build

# Production image
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nestjs

# AppLoggerService writes daily JSON logs here; /app is root-owned otherwise.
RUN mkdir -p /app/logs && chown nestjs:nodejs /app/logs

COPY --from=builder --chown=nestjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nestjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nodejs /app/package.json ./

USER nestjs

EXPOSE 3000
ENV PORT=3000

CMD ["node", "dist/main.js"]