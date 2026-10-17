# syntax=docker/dockerfile:1
#
# Imagen única de Gantt PM: PocketBase (versión fija, checksum verificado) + migraciones + hooks
# + frontend compilado en pb_public. Stages:
#   base         Node 22 + pnpm (sin corepack)
#   deps         node_modules instalados desde el lockfile (también es la imagen del `web` de dev)
#   web          build de Vite -> /app/dist
#   pb           descarga y verifica el binario de PocketBase
#   runtime      imagen de producción (alpine, usuario no root)
#   test-runner  deps + Chromium (Playwright) + binario de PB, para lint/typecheck/tests en Docker

ARG NODE_IMAGE=node:22-bookworm-slim
ARG ALPINE_IMAGE=alpine:3.24.2
ARG PNPM_VERSION=10.34.6
ARG PB_VERSION=0.40.5
ARG PB_SHA256_AMD64=1dbea1b01eb3dfe64953513859d01e759c96650c4e3264fa4eecd54b769382e4
ARG PB_SHA256_ARM64=570baa1c45d2fb92fc0073582b945ca0ece03cbf9837ccabf49a222f99dd02e3

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS base
ARG PNPM_VERSION
ENV CI=true \
    PNPM_STORE_DIR=/pnpm/store
RUN npm install -g "pnpm@${PNPM_VERSION}" && pnpm --version
WORKDIR /app

# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=gantt-pm-pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --store-dir "$PNPM_STORE_DIR"

# ---------------------------------------------------------------------------
FROM deps AS web
COPY . .
RUN pnpm build

# ---------------------------------------------------------------------------
FROM ${ALPINE_IMAGE} AS pb
ARG PB_VERSION
ARG PB_SHA256_AMD64
ARG PB_SHA256_ARM64
ARG TARGETARCH
RUN apk add --no-cache curl
WORKDIR /tmp/pb
RUN set -eu; \
    case "${TARGETARCH}" in \
      amd64) sha="${PB_SHA256_AMD64}" ;; \
      arm64) sha="${PB_SHA256_ARM64}" ;; \
      *) echo "Arquitectura no soportada: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o pocketbase.zip \
      "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip"; \
    echo "${sha}  pocketbase.zip" | sha256sum -c -; \
    mkdir -p /out; \
    unzip -q pocketbase.zip pocketbase -d /out; \
    chmod 0755 /out/pocketbase; \
    /out/pocketbase --version

# ---------------------------------------------------------------------------
FROM ${ALPINE_IMAGE} AS runtime
# curl y jq quedan disponibles para el healthcheck y scripts operativos (backup-now).
RUN apk add --no-cache ca-certificates tzdata curl jq \
 && addgroup -S -g 10001 pocketbase \
 && adduser -S -D -H -u 10001 -G pocketbase -h /pb -s /sbin/nologin pocketbase \
 && mkdir -p /pb/pb_data \
 && chown 10001:10001 /pb/pb_data
WORKDIR /pb
COPY --from=pb /out/pocketbase /pb/pocketbase
COPY pb_migrations /pb/pb_migrations
COPY pb_hooks /pb/pb_hooks
COPY --from=web /app/dist /pb/pb_public
COPY --chmod=0755 docker/entrypoint.sh /pb/entrypoint.sh
COPY --chmod=0755 docker/backup-now.sh /pb/backup-now.sh
USER 10001:10001
VOLUME ["/pb/pb_data"]
EXPOSE 8090
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8090/api/health > /dev/null || exit 1
ENTRYPOINT ["/pb/entrypoint.sh"]

# ---------------------------------------------------------------------------
# Runner de tests sobre `deps`: reutiliza la capa de node_modules (Linux) y suma solo
# Chromium headless shell con sus dependencias de sistema, en la versión exacta que pide
# el paquete `playwright` del lockfile. Se descarga en build, nunca en runtime.
# (Alternativa más pesada, ~3 GB: mcr.microsoft.com/playwright:v1.64.1-noble con todos los navegadores.)
FROM deps AS test-runner
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PB_BIN=/usr/local/bin/pocketbase
# git: los tests de tests/scripts arman repos temporales y docs-check lee el historial.
RUN pnpm exec playwright install --with-deps --only-shell chromium \
 && apt-get update \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/*
COPY --from=pb /out/pocketbase /usr/local/bin/pocketbase
# En compose.test, /app/node_modules es un volumen que Docker inicializa con el contenido
# de esta imagen: el node_modules de macOS del bind mount nunca se usa adentro.
