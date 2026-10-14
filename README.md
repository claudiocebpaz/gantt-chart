# Gantt PM

Herramienta interna de gestión de proyectos estilo TeamGantt: Gantt, lista, "Mis tareas" e historial con revertir,
dependencias finish-to-start con cascada automática y realtime entre usuarios.

- Frontend: React 19 + Vite 8 + TypeScript (SPA), SVAR Gantt/Grid (MIT), TanStack Router, Zustand.
- Backend: PocketBase 0.40.5 (auth, permisos, realtime, mail, backups). El frontend compilado se sirve desde `pb_public`.
- Las reglas del proyecto y de arquitectura están en [`AGENTS.md`](AGENTS.md); el plan, en [`docs/plan-v1.md`](docs/plan-v1.md).

> Estado: Fase 0 (fundaciones). Esta guía la completa la Fase 7 (deploy, restore de backups, todas las variables).

## Requisitos

- Docker con Compose v2 (BuildKit).
- GNU Make (alcanza la 3.81 de macOS).
- Opcional, solo para el editor: Node 22.12+ y pnpm 10.34.6. Nada de lo que corre `make` usa el Node del host.

## Primeros pasos

```sh
make dev     # crea .env desde .env.example si falta y levanta PocketBase, Vite y Mailpit
make down    # baja todo (conserva los datos de desarrollo)
```

Antes de usar `.env` en serio, revisá los puertos y cambiá `PB_SUPERUSER_PASSWORD` y `PB_ENCRYPTION_KEY`
(`openssl rand -hex 16`). Todas las variables están documentadas en [`.env.example`](.env.example).

## Targets del Makefile

Todo corre dentro de Docker. `make help` lista lo mismo.

| Target | Qué hace |
|---|---|
| `make dev` | Crea `.env` si falta y levanta el entorno de desarrollo (PocketBase, Vite con hot reload, Mailpit). |
| `make down` | Baja el entorno de desarrollo y el de producción local. Conserva los datos. |
| `make seed` | Carga el proyecto de ejemplo en el PocketBase de desarrollo (requiere `make dev`). Es idempotente. Ver "Datos de ejemplo". |
| `make logs` | Sigue los logs del entorno de desarrollo. |
| `make shell-pb` | Shell dentro del contenedor de PocketBase de desarrollo. |
| `make lint` | ESLint (con las fronteras de imports de AGENTS.md) + chequeo de `--wx-` en `src/features` y `src/layout`. |
| `make typecheck` | `tsc -b` sobre todo el repo. |
| `make test-unit` | Vitest: `core` (con cobertura, umbral 90% en `core/domain`), `ui` y `svar-contract` (browser mode, Chromium). |
| `make test-integration` | Vitest contra un PocketBase efímero por suite (más Mailpit). |
| `make test-e2e` | Playwright contra la imagen de producción. |
| `make test` | `test-unit` + `test-integration` + `test-e2e`. Es lo que corre CI. |
| `make build` | Construye la imagen de producción `gantt-pm:latest`. |
| `make up` | Levanta la imagen de producción en local (`docker/compose.yml`). Requiere `make build`. |
| `make backup-now` | Backup inmediato de la instancia de producción local (requiere `make up`): `POST /api/backups` con un nombre con fecha, vía `docker/backup-now.sh` dentro del contenedor `app`. Lista los backups al terminar. |

Los targets de calidad y tests usan `docker/compose.test.yml`, que no publica puertos ni lee `.env`, y limpian con
`down -v` al terminar, aunque fallen.

## Datos de ejemplo (`make seed`)

`scripts/seed.ts` se autentica como superuser (`PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD`) y crea, si no existen:

- 3 usuarios: el admin Laura Gómez (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`) y dos members con la contraseña
  `SEED_MEMBER_PASSWORD`: `mateo.rojas@example.com` (Mateo Rojas) y `valentina.diaz@example.com` (Valentina Díaz).
- El proyecto "Lanzamiento sitio web" con los tres como miembros, 12 tareas (2 fases, 1 milestone, fechas relativas a hoy),
  10 dependencias finish-to-start y un changeset inicial "Creó el proyecto de ejemplo".

Es idempotente: busca los usuarios por email y el proyecto por nombre, y si el proyecto ya tiene tareas no toca nada.
`make seed` lo corre dentro del contenedor `web` de desarrollo, que ya recibe `PB_URL` y el `.env`.

## Puertos

Todos los puertos del host salen de `.env` (defaults de `.env.example`):

| Variable | Default | Servicio |
|---|---|---|
| `DEV_WEB_PORT` | 5173 | App en desarrollo (Vite). Hace proxy de `/api` y `/_/` a PocketBase. |
| `DEV_PB_PORT` | 8091 | PocketBase de desarrollo (API y admin en `/_/`). |
| `DEV_MAILPIT_PORT` | 8025 | UI de Mailpit (mails capturados en desarrollo). |
| `HTTP_PORT` | 8090 | Imagen de producción (`make up`). |

## Problemas conocidos del host

- **`all predefined address pools have been fully subnetted`**: Docker se quedó sin rangos para redes nuevas.
  Borrá redes que no uses (`docker network ls`) o pasá un override de Compose con una subnet fija, sin tocar el repo:
  `make test TEST_OVERRIDE=/ruta/override.yml` (también `DEV_OVERRIDE` y `PROD_OVERRIDE`), donde el override define
  `networks.default.ipam.config[0].subnet`.
