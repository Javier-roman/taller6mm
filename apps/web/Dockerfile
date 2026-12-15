# syntax=docker/dockerfile:1
# Imagen de la web como servidor Node (ADR-0013, M2). Contexto: la RAÍZ del repo.
#   docker build -f apps/web/Dockerfile --target web      -t taller6mm-web:local .
#   docker build -f apps/web/Dockerfile --target preparar -t taller6mm-web-preparar:local .   (migra y siembra SQLite)
# La web no lleva node_modules (la build empaqueta todo), corre sin privilegios y solo escribe en /datos.

ARG NODE_VERSION=26.13.0
ARG PNPM_VERSION=12.16.1

# ── Compilación ──────────────────────────────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS build
ARG PNPM_VERSION
WORKDIR /app
RUN npm install --global --ignore-scripts pnpm@${PNPM_VERSION}
# Primero lo que define las dependencias: la capa de `pnpm install` solo se rehace si cambian.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/domain/package.json packages/domain/
COPY packages/platform/package.json packages/platform/
COPY packages/ui/package.json packages/ui/
COPY packages/config/package.json packages/config/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --filter @taller6mm/web...
COPY . .
ENV TALLER6MM_TARGET=node ASTRO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1
RUN node scripts/web-node.mjs build

# ── Herramienta de arranque: migra y siembra las bases SQLite del volumen ─────────────────────────────────────
FROM build AS preparar
ENV DATA_DIR=/datos NODE_ENV=production
# La semilla se genera en packages/db/seeds (ignorada por git) antes de aplicarse.
RUN mkdir -p /datos/objetos packages/db/seeds && chown -R node:node /datos packages/db/seeds
USER node
ENTRYPOINT ["node", "scripts/web-node.mjs", "preparar"]

# ── Ejecución ───────────────────────────────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS web
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 DATA_DIR=/datos ASTRO_TELEMETRY_DISABLED=1
# Solo el resultado: cliente estático, servidor de Astro y el envoltorio. Sin código fuente ni dependencias.
COPY --from=build --chown=root:root /app/apps/web/dist-node ./dist-node
RUN mkdir -p /datos/objetos && chown -R node:node /datos
USER node
VOLUME ["/datos"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist-node/servidor-node/node.mjs"]
