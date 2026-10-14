# Gantt PM

Herramienta interna de gestión de proyectos estilo TeamGantt para un equipo: Gantt, vista de lista, "Mis tareas" e historial
de cambios con revertir, dependencias fin-a-inicio con cascada automática de fechas, y realtime entre usuarios. Usuarios con
login y rol `admin` o `member`; todos los miembros de un proyecto ven el Gantt completo y editan cualquier tarea.

**Stack y arquitectura.** SPA en React 19 + Vite + TypeScript estricto, con TanStack Router, Zustand y SVAR Gantt/Grid
(edición MIT, siempre a través de un adapter y de un design system propio). Las reglas de negocio (cascada, ciclos, fases,
changesets, revertir, conflictos) viven en `/core`, en TypeScript puro, y corren en el navegador. PocketBase 0.40.5 es la
plataforma: auth, permisos por API rules, realtime, archivos, mail, backups y rate limiting, todo definido en migraciones.
Se despliega como una sola imagen Docker que sirve el frontend compilado desde `pb_public`. Las decisiones y reglas del
proyecto están en [`AGENTS.md`](AGENTS.md); el plan de v1, en [`docs/plan-v1.md`](docs/plan-v1.md).

## Requisitos

- Docker con Compose v2 (BuildKit).
- GNU Make (alcanza la 3.81 de macOS).
- Opcional, para el editor y para iterar tests en el host: Node 22.12+ y pnpm 10.34.6 (`pnpm install --frozen-lockfile`).
  Nada de lo que corre `make` usa el Node del host.

## Desarrollo

```sh
make dev     # crea .env desde .env.example si falta y levanta PocketBase, Vite (hot reload) y Mailpit
make seed    # datos de ejemplo (idempotente; requiere make dev)
make down    # baja todo, conserva los datos
```

| Qué | URL (defaults) | Variable del puerto |
|---|---|---|
| App en desarrollo (Vite; hace proxy de `/api` y `/_/` a PocketBase) | http://localhost:5173 | `DEV_WEB_PORT` |
| PocketBase (API y dashboard en `/_/`) | http://localhost:8091 | `DEV_PB_PORT` |
| Mailpit (mails capturados: reset de contraseña, invitaciones) | http://localhost:8025 | `DEV_MAILPIT_PORT` |
| Imagen de producción (`make up`) | http://localhost:8090 | `HTTP_PORT` |

El `.env` que crea `make dev` trae los valores de ejemplo (`APP_ENV=development` lo fija `compose.dev.yml`). **Producción no arranca con ellos**: ver [Deploy y operación](#deploy-y-operación).

### Datos de ejemplo (`make seed`)

`scripts/seed.ts` se autentica como superuser (`PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD`) y crea, si no existen:

| Usuario | Rol | Email | Contraseña (defaults de `.env.example`) |
|---|---|---|---|
| Laura Gómez | admin | `SEED_ADMIN_EMAIL` (`admin@example.com`) | `SEED_ADMIN_PASSWORD` (`admin-dev-1234`) |
| Mateo Rojas | member | `mateo.rojas@example.com` | `SEED_MEMBER_PASSWORD` (`member-dev-1234`) |
| Valentina Díaz | member | `valentina.diaz@example.com` | `SEED_MEMBER_PASSWORD` |

Y el proyecto "Lanzamiento sitio web" con los tres como miembros, 12 tareas (2 fases, 1 milestone, fechas relativas a hoy),
10 dependencias y un changeset inicial. Si el proyecto ya tiene tareas, no toca nada. Son credenciales de **desarrollo**: no
corras el seed en producción.

## Targets del Makefile

Todo corre dentro de Docker. `make help` lista lo mismo.

| Target | Qué hace |
|---|---|
| `make help` | Lista los targets. |
| `make dev` | Crea `.env` si falta y levanta el entorno de desarrollo (PocketBase, Vite con hot reload, Mailpit). |
| `make down` | Baja el entorno de desarrollo y el de producción local. Conserva los datos. |
| `make seed` | Carga el proyecto de ejemplo en el PocketBase de desarrollo (requiere `make dev`). Idempotente. |
| `make logs` | Sigue los logs del entorno de desarrollo. |
| `make shell-pb` | Shell dentro del contenedor de PocketBase de desarrollo. |
| `make lint` | ESLint (con las fronteras de imports de AGENTS.md) + chequeo de `--wx-` en `src/features` y `src/layout`. |
| `make typecheck` | `tsc -b` sobre todo el repo. |
| `make test-unit` | Vitest: `core` (con cobertura, umbral 90% en `core/domain`), `ui` y `svar-contract` (browser mode, Chromium). |
| `make test-integration` | Vitest contra un PocketBase efímero por suite (más Mailpit). |
| `make test-e2e` | Playwright contra la imagen de producción (servicio `gantt-pm` de `compose.test`). |
| `make test` | `test-unit` + `test-integration` + `test-e2e`. CI corre `make lint typecheck test`. |
| `make build` | Construye la imagen de producción `gantt-pm:latest`. |
| `make up` | Levanta la imagen de producción (`docker/compose.yml`, puerto `HTTP_PORT`). Requiere `make build` y un `.env` propio: **no lo crea** y falla si falta. |
| `make backup-now` | Backup inmediato de producción (`POST /api/backups`), vía `docker/backup-now.sh` en el contenedor `app`. Requiere `make up`. |
| `make restore BACKUP=archivo.zip` | Restaura un backup en producción: para la app, guarda el estado actual en `pb_data/backups/pre-restore-*.tar.gz`, reemplaza `pb_data` y vuelve a levantar. Pide confirmación (o `CONFIRM=1`). Ver [`docs/operacion.md`](docs/operacion.md). |

Los targets de calidad y tests usan `docker/compose.test.yml`, que no publica puertos ni lee `.env`, y limpian con
`down -v` al terminar, aunque fallen.

## Tests

`make test` es la referencia; CI corre `make lint typecheck test`. Por capa:

| Capa | Dónde | Cómo |
|---|---|---|
| Dominio y sync (`/core`) | `tests/core` | `make test-unit` |
| Componentes (`/src/ui`) | `tests/ui` | `make test-unit` |
| Contrato SVAR | `tests/svar-contract` | `make test-unit` (browser mode) |
| Integración (PocketBase real efímero: permisos, concurrencia, batch, backups y restore, mail, settings) | `tests/integration` | `make test-integration` |
| E2E (Playwright contra la imagen de producción) | `tests/e2e` | `make test-e2e` |

**Iterar en el host**, sin construir imágenes (el disco de Docker suele ser el cuello de botella):

```sh
pnpm install --frozen-lockfile
sh scripts/fetch-pb.sh                                   # baja PocketBase 0.40.5 (sha256 fijado) a .cache/pocketbase/
PB_BIN=.cache/pocketbase/pocketbase pnpm test:integration
pnpm test:unit                                           # core, ui y svar-contract (necesita el Chromium de Playwright)
pnpm lint && pnpm typecheck
```

Los tests de reset de contraseña necesitan Mailpit: sin `MAILPIT_URL` se saltean con un aviso (en Docker lo provee
`compose.test`). El test de restore (`tests/integration/backup-restore.test.ts`) usa `node:sqlite` para la rotación de clave.

## Deploy y operación

```sh
cp .env.example .env     # obligatorio y a mano: make up NO lo crea. Editá APP_URL, PB_SUPERUSER_*, PB_ENCRYPTION_KEY y SMTP_*
make build && make up
```

**Seguridad del primer arranque.** Los valores de ejemplo de `.env.example` están publicados en el repo, así que el
entrypoint de la imagen **corta con error** si `PB_SUPERUSER_PASSWORD` es el de ejemplo o tiene menos de 12 caracteres, o
si `PB_ENCRYPTION_KEY` es la de ejemplo (generala con `openssl rand -hex 16`). El chequeo depende de `APP_ENV`
(`production` por defecto): `compose.yml` lo fuerza a `production`, `compose.dev.yml` pone `development` (acepta los
ejemplos) y `compose.test.yml` pone `test` (estricto, con valores propios no-placeholder).

La imagen única trae PocketBase (versión y checksum fijados), las migraciones, el hook de settings y el frontend. Usuario no
root, healthcheck en `/api/health`, datos en el volumen `pb_data`. Backups automáticos con cron y retención, rate limiting
por IP, reset de contraseña por mail. La guía completa está en **[`docs/operacion.md`](docs/operacion.md)**:

- variables obligatorias, primer arranque (superuser, migraciones, primer admin);
- cambiar SMTP o URL (el hook re-aplica el entorno en cada arranque);
- backups: automáticos, `make backup-now`, sacarlos del volumen y **restore paso a paso** (con la advertencia de `PB_ENCRYPTION_KEY`);
- rotar `PB_ENCRYPTION_KEY`;
- detrás de un proxy inverso (`TRUSTED_PROXY_HEADERS`), logs, healthcheck y actualizar la imagen.

## Variables de entorno

Definidas en [`.env.example`](.env.example) (que `make dev` copia a `.env` si falta; `make up` no). `compose.test.yml` no lee `.env`: los tests tienen su entorno fijo.

| Variable | Default | Para qué |
|---|---|---|
| `APP_NAME` | `"Gantt PM"` | Nombre de la app en PocketBase, los mails y el remitente (el título de la interfaz está fijo en el código). |
| `APP_URL` | `http://localhost:8090` | URL pública; va en los links de los mails. En `make dev` se fuerza a `http://localhost:$DEV_WEB_PORT`. |
| `HTTP_PORT` | `8090` | Puerto del host de la imagen de producción (`make up`). |
| `DEV_PB_PORT` | `8091` | Puerto del host de PocketBase de desarrollo. |
| `DEV_WEB_PORT` | `5173` | Puerto del host de Vite. |
| `DEV_MAILPIT_PORT` | `8025` | Puerto del host de la UI de Mailpit. |
| `PB_SUPERUSER_EMAIL` | `superuser@example.com` | Superuser de PocketBase; el entrypoint lo crea o actualiza en cada arranque (si están las dos variables). |
| `PB_SUPERUSER_PASSWORD` | `cambiar-esta-clave` | Contraseña del superuser. En producción, mínimo 12 caracteres y distinta del ejemplo, o el contenedor no arranca. |
| `PB_ENCRYPTION_KEY` | `cambiar-por-32-caracteres-xxxxxx` | Cifra los settings de PocketBase (incluida la clave SMTP). Exactamente 32 caracteres; el ejemplo se rechaza fuera de desarrollo. Vacía: sin cifrar. Perderla o cambiarla con datos ya cifrados impide arrancar y restaurar backups. |
| `SMTP_ENABLED` | `true` | Activa el envío por SMTP. |
| `SMTP_HOST` | `mailpit` | Servidor SMTP. |
| `SMTP_PORT` | `1025` | Puerto SMTP (Mailpit 1025; en producción 587 o 465). |
| `SMTP_USERNAME` | vacío | Usuario SMTP. |
| `SMTP_PASSWORD` | vacío | Contraseña SMTP. |
| `SMTP_TLS` | `false` | TLS implícito (puerto 465). Con `false`, STARTTLS si el servidor lo ofrece. |
| `SMTP_AUTH_METHOD` | `PLAIN` | `PLAIN` o `LOGIN`. |
| `MAIL_SENDER_NAME` | `"Gantt PM"` | Nombre del remitente. |
| `MAIL_SENDER_ADDRESS` | `no-reply@example.com` | Dirección del remitente. |
| `BACKUPS_CRON` | `"0 3 * * *"` | Cron (UTC) de los backups automáticos. |
| `BACKUPS_MAX_KEEP` | `7` | Backups automáticos que se conservan. |
| `RATE_LIMIT_API_MAX` | `300` | Límite general de la API, requests por ventana y por IP. |
| `RATE_LIMIT_API_DURATION` | `10` | Ventana del límite general, en segundos. |
| `RATE_LIMIT_AUTH_MAX` | `10` | Intentos de login por ventana y por IP. |
| `RATE_LIMIT_AUTH_DURATION` | `60` | Ventana del límite de login, en segundos. |
| `RATE_LIMIT_RESET_MAX` | `10` | Pedidos de reset de contraseña por ventana y por IP (también limita las invitaciones del admin). |
| `RATE_LIMIT_RESET_DURATION` | `300` | Ventana del límite de reset, en segundos. |
| `TRUSTED_PROXY_HEADERS` | vacío | Headers de IP real de un proxy inverso (p. ej. `X-Forwarded-For`), separados por coma. |
| `BATCH_MAX_REQUESTS` | `200` | Operaciones máximas por request de `/api/batch`. |
| `BATCH_TIMEOUT` | `10` | Tiempo máximo de un batch, en segundos. |
| `SEED_ADMIN_EMAIL` | `admin@example.com` | Email del admin que crea `make seed`. |
| `SEED_ADMIN_PASSWORD` | `admin-dev-1234` | Contraseña del admin del seed (mínimo 8). |
| `SEED_MEMBER_PASSWORD` | `member-dev-1234` | Contraseña de los members del seed (mínimo 8). |

Variables internas que setean los compose o los scripts (documentadas al final de `.env.example`): `APP_ENV` (`production`/`development`/`test`, chequeo de placeholders del entrypoint), `PB_URL`
(PocketBase para `scripts/seed.ts`), `PB_PROXY_TARGET` (destino del proxy de Vite), `PB_BACKUP_URL` (`docker/backup-now.sh`),
`PB_BIN` (binario de PocketBase de los tests de integración), `MAILPIT_URL` (API de Mailpit en los tests de reset) y
`E2E_BASE_URL` (Playwright).

## Estructura del repo

```
core/                 TS puro (sin React, SVAR ni PocketBase): domain/ (cascada, ciclos, fases, changesets, revertir) y sync/
src/
  pb/                 cliente PocketBase y Transport
  store/              stores Zustand
  gantt/              adapter de SVAR Gantt + Grid (único lugar que los importa)
  ui/                 design system propio (único lugar que importa SVAR Core)
  layout/             shell de la app
  features/           pantallas (proyecto, mis tareas, historial, admin de usuarios, ...)
  routes/             TanStack Router
pb_migrations/        schema, API rules y settings versionados
pb_hooks/             settings_from_env.pb.js (único hook de v1) y lib/
docker/               Dockerfile, compose de dev/test/prod, entrypoint, backup-now.sh, restore.sh
scripts/              seed.ts, fetch-pb.sh, check-css-vars.sh
tests/                core, ui, svar-contract, integration, e2e
docs/                 plan, decisiones, UI/UX, permisos, operación, v2-backlog, context packs de SVAR (ai/svar)
.claude/skills/       skill svar-react
.mcp.json             MCP servers del proyecto (context7, svar-mcp)
```

## Documentación

- [`AGENTS.md`](AGENTS.md): reglas y arquitectura del proyecto.
- [`docs/plan-v1.md`](docs/plan-v1.md): plan de v1 por fases.
- [`docs/decisiones.md`](docs/decisiones.md): decisiones de diseño con fecha y motivo.
- [`docs/operacion.md`](docs/operacion.md): deploy, backups, restore, rotación de clave, proxy.
- [`docs/ui-ux.md`](docs/ui-ux.md): diseño de la interfaz.
- [`docs/permisos.md`](docs/permisos.md): matriz de permisos y API rules.
- [`docs/v2-backlog.md`](docs/v2-backlog.md): lo que queda fuera de v1.
- [`core/README.md`](core/README.md) y [`core/sync/README.md`](core/sync/README.md): API del dominio y del sync engine.
- [`src/store/README.md`](src/store/README.md), [`src/ui/README.md`](src/ui/README.md), [`src/gantt/README.md`](src/gantt/README.md).
- [`SVAR_SURFACE.md`](SVAR_SURFACE.md) y [`EXTENSIONS.md`](EXTENSIONS.md): lo que usamos de SVAR y las extensiones sobre él.

## Problemas conocidos del host

- **`all predefined address pools have been fully subnetted`**: Docker se quedó sin rangos para redes nuevas. Borrá redes
  que no uses (`docker network ls`) o pasá un override de Compose con una subnet fija, sin tocar el repo:
  `make test TEST_OVERRIDE=/ruta/override.yml` (también `DEV_OVERRIDE` y `PROD_OVERRIDE`), donde el override define
  `networks.default.ipam.config[0].subnet`.
- **Overrides locales:** el Makefile toma solos, si existen, `docker/local/compose.dev.override.yml`,
  `docker/local/compose.test.override.yml` y `docker/local/compose.override.yml` (producción). `docker/local/` está en
  `.gitignore`: ahí van las necesidades de tu máquina (subnets, etc.).
- **Disco lleno:** las imágenes de test y de producción pesan; limpiá con `docker system prune` antes de construir.
