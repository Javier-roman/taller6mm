# syntax=docker/dockerfile:1
# Imagen del proceso `jobs` como servidor Node (ADR-0013, M3c). Contexto: la RAÍZ del repo.
#   docker build -f apps/jobs/Dockerfile -t taller6mm-jobs:local .
# Sin node_modules en la imagen final (la build empaqueta hono, zod y la capa de plataforma), usuario sin privilegios y
# solo escribe en /datos (jobs.sqlite: cola, estado del cron y claves de la API interna).

ARG NODE_VERSION=26.13.0
ARG PNPM_VERSION=12.16.1

# ── Compilación ──────────────────────────────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS build
ARG PNPM_VERSION
WORKDIR /app
RUN npm install --global --ignore-scripts pnpm@${PNPM_VERSION}
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version ./
COPY apps/jobs/package.json apps/jobs/
COPY packages/platform/package.json packages/platform/
COPY packages/config/package.json packages/config/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --filter @taller6mm/jobs...
COPY apps/jobs apps/jobs
COPY packages/platform packages/platform
COPY packages/config packages/config
RUN pnpm --filter @taller6mm/jobs build:node

# ── Ejecución ───────────────────────────────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS jobs
WORKDIR /app
ENV NODE_ENV=production PORT=8081 HOST=0.0.0.0 DATA_DIR=/datos
COPY --from=build --chown=root:root /app/apps/jobs/dist-node/node.mjs ./node.mjs
RUN mkdir -p /datos && chown -R node:node /datos
USER node
VOLUME ["/datos"]
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8081)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "node.mjs"]
