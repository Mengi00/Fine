FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

# Dependencias de producción (better-sqlite3 puede necesitar compilar en alpine)
FROM base AS prod-deps
RUN apk add --no-cache python3 make g++
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM base AS build
RUN apk add --no-cache python3 make g++
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 DATABASE_PATH=/app/data/fine.db UPLOAD_DIR=/app/data/uploads
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Scripts de administración (crear/restablecer admin) y sus módulos compartidos
COPY scripts ./scripts
COPY src/db/migrations.mjs ./src/db/migrations.mjs
COPY src/lib/password.mjs ./src/lib/password.mjs
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
VOLUME ["/app/data"]
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:4321/health || exit 1
CMD ["node", "./dist/server/entry.mjs"]
