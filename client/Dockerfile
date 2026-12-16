# syntax=docker/dockerfile:1
# Build context MUST be the repository root (.) so `shared/` is available at `../shared`.

FROM node:22-alpine AS builder
WORKDIR /app/client

# Install dependencies first for layer caching
COPY client/package.json client/package-lock.json ./
RUN npm ci

# Copy shared rules/config and frontend source
COPY shared /app/shared
COPY client ./

# Build production bundle (TypeScript check + Vite build)
RUN npm run build

# Serve static SPA + reverse-proxy `/api` via lightweight Nginx
FROM nginx:1.27-alpine AS runner
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/client/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/nginx-health >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
