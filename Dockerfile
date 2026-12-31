# Butuh package.json dan next.config dengan output: "standalone" (dibuat di Fase 0).
# Pakai Debian slim, bukan alpine: runtime model embedding lokal butuh glibc.
FROM node:22-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:22-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/harness ./harness
RUN mkdir -p uploads workspaces .cache && chown -R node:node /app
USER node
EXPOSE 3000
CMD ["node", "server.js"]
