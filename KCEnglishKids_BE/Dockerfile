# syntax=docker/dockerfile:1
# Build context MUST be the repository root (.) so `shared/` and `client/public/images`
# stay at their expected relative paths.

FROM node:22-alpine AS base
WORKDIR /app/KCEnglishKids_BE
ENV NODE_ENV=production

# 1. Install production dependencies first for optimal layer caching
FROM base AS deps
COPY KCEnglishKids_BE/package.json KCEnglishKids_BE/package-lock.json ./
RUN npm ci --omit=dev

# 2. Final runtime image
FROM base AS runner
COPY --from=deps /app/KCEnglishKids_BE/node_modules ./node_modules

# Shared config/rules consumed by backend via `../../../shared/*`
COPY shared /app/shared

# Static images & manifest consumed by backend via `../../client/public/images`
COPY client/public/images /app/client/public/images

# Backend source code, scripts & seeds
COPY KCEnglishKids_BE/package.json ./
COPY KCEnglishKids_BE/src ./src
COPY KCEnglishKids_BE/scripts ./scripts

# Run as non-root user for security
RUN chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
