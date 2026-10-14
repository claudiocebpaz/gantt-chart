# Decisiones de diseño

Decisiones que no están cubiertas por `AGENTS.md` o que lo ajustan. Cada una lleva fecha y motivo.
Las que cambiaron un criterio de `AGENTS.md` ya se reflejaron allí.

## 2026-10-14 — Decisiones iniciales

### Confirmadas por el humano (cambian criterios de AGENTS.md)

- **Versiones SVAR.**
  - Los paquetes `@svar-ui/*` no comparten número de versión.
  - Cada uno se fija en la versión exacta que declara `@svar-ui/react-gantt` 2.8.1: react-grid 2.7.6, react-core 2.6.1, react-menu 2.6.1, react-toolbar 2.6.1, core-locales 2.6.1.
  - Motivo: tener una sola copia de cada paquete; una segunda copia de react-core rompe los contextos de tema y locale.
- **Hook `settings_from_env.pb.js`.**
  - PocketBase aplica los settings de una migración una sola vez, y no existe forma nativa de releer el entorno en cada arranque. Si no se resuelve, cambiar SMTP o URL en el `.env` no tendría efecto.
  - Solución: un hook `onBootstrap` mínimo, de pura infraestructura, que los re-aplica en cada boot. La migración los aplica igual en el primer arranque.
- **Íconos `wxi` vendoreados.**
  - SVAR carga su fuente de íconos desde `cdn.svar.dev`, y no está en npm.
  - Para cumplir la autocontención (§12) se vendorea solo el asset (css + woff/woff2, MIT), fijado por commit de `svar-widgets/wxi-font`.
  - Los temas van con `fonts={false}` y `--wx-font-family` sobrescrita, porque el CSS de SVAR trae `@font-face` de Open Sans y Roboto apuntando al CDN.
- **Dependencias extra aprobadas.** `@fontsource-variable/inter`, el tooling de test, el de lint y tipos, `@tanstack/router-plugin`, `zod`, `@svar-ui/react-menu`, `react-toolbar` y `core-locales`.
- **Fecha de fin.**
  - El dominio, PocketBase y SVAR guardan `end` **exclusivo**, que es la convención de SVAR.
  - La UI la muestra **inclusiva**: una tarea de 1 día se ve como "2–2 mar".
  - La conversión vive en `calendar.ts`.
- **Modelos de subagentes.** El criterio de origen era: Opus para dominio, sync, permisos, Docker y QA; Sonnet para UI; Haiku para lo mecánico. El humano lo ajustó el mismo día (AGENTS §16):
  - Opus solo para diseño y lógica crítica: dominio, sync, rules y concurrencia, handlers SVAR y QA.
  - Todo lo manual con Sonnet, incluidos Docker y la infraestructura.
  - Sin Haiku.
  - Las fases mixtas se parten: 2a/2b y 5a/5b.
  - La matriz de permisos la escribe un subagente distinto del que escribió las rules, a partir de la especificación.
  - **Todo el diseño gráfico y de UI/UX lo hace Opus, completo** (pedido del humano, el mismo día): diseño e implementación.
    - Opus hace `docs/ui-ux.md`, `/src/ui`, `/src/layout`, las pantallas, las vistas y templates del Gantt y las revisiones visuales.
    - Las fases 3, 5b y 6 son de Opus.
    - Sonnet queda para lo manual no visual (fases 0, 2b y 7) y no escribe código visual.
  - **Haiku vuelve, acotado** (también a pedido del humano) a lo mecánico de solo lectura (AGENTS §16.3):
    - triage de salidas de tests;
    - chequeo de registros antes de cada commit de fase;
    - checklist mecánico de la QA;
    - ubicar cosas, verificar versiones y refrescar context packs.
  - Haiku no escribe código, tests ni docs del repo.
- **Git local sin remoto.** El "CI verde" se valida corriendo `make lint typecheck test` en local, que es exactamente lo que corre el workflow.

### Tomadas durante la planificación

- **Desactivación de usuarios.**
  - Se agrega `users.disabled` (bool), porque la pantalla de admin pide desactivar.
  - `authRule: "disabled = false"` bloquea login y refresh.
  - `authRule` no invalida tokens ya emitidos, así que todas las API rules incluyen `@request.auth.disabled = false`.
- **Rol por defecto.** PocketBase no tiene valores por defecto en campos `select`. `role` es requerido y el default `member` lo pone el formulario de alta.
- **Guard de rol.** En la update rule de users se usa `@request.body.role:changed = false` (PB ≥ 0.34) en lugar de `:isset = false`: bloquea igual el cambio de rol y permite reenviar el mismo valor.
- **`manageRule` de users = admin.** Así el admin puede ver emails y gestionar cuentas.
- **Tarea "done"** = `progress = 100`. Lo usa el filtro de "Mis tareas".
- **IDs generados en el cliente.** `/core` recibe un `newId` inyectado. Así, un changeset y los links creados en el mismo batch pueden referenciar tareas nuevas.
- **Restaurar en vez de recrear links.** Recrear un link borrado lógicamente restaura el existente (`deleted = false`), porque el índice único `source + target` impide crear otro.
- **TypeScript ~6.0.x.** TS 7 no es compatible con typescript-eslint (exige `< 6.1`).
- **Tests de componentes en browser mode.**
  - Corren en Vitest browser mode con `@testing-library/react`, no en jsdom.
  - Motivo: jsdom 30 no soporta Node 24.14 y SVAR necesita un DOM real.
- **TZ de tests `America/Santiago`.** Cambia de horario a medianoche, así que hay días sin 00:00. Es el peor caso para fechas date-only.
- **Las pantallas no hablan con PocketBase.** `/features` no importa `/src/pb`: todo pasa por acciones del store (§3).
- **PB efímero de test por suite.**
  - El runner de tests lanza un PocketBase efímero por suite, con `pb_data` en tmpfs y puerto libre. Así el rate limiting y los datos no se cruzan entre suites.
  - El servicio `app` de `compose.test.yml` (imagen de producción, también en tmpfs) queda para e2e.
- **Context7 y PocketBase.** Context7 indexa PocketBase solo hasta 0.35. Para PB 0.40.5, la verdad es el código y la documentación del tag v0.40.5 (§14.4).

## 2026-10-14 — Fase 0 (fundaciones)

- **Runner de tests sin la imagen oficial de Playwright.**
  - Bajar `mcr.microsoft.com/playwright:v1.64.1-noble` llenó el disco de la VM de Docker de este host.
  - El stage `test-runner` es `deps` (node:22-bookworm-slim) + `playwright install --with-deps --only-shell chromium` (versión exacta del lockfile) + el binario de PB. Comparte la capa de `node_modules` y corre Node 22.
  - Volver a la imagen oficial es cambiar un `FROM`.
- **El servicio de e2e se llama `gantt-pm`, no `app`.** Chromium aplica HSTS al TLD precargado `.app` y forzaba `https://app:8090`. Ningún host que abra el navegador puede llamarse `app` ni `dev`.
- **Overrides de Compose del host en `docker/local/` (gitignored).**
  - En este host Docker se quedó sin address pools.
  - El Makefile toma solos `docker/local/compose.{dev,test}.override.yml` y `compose.override.yml` si existen; acá fijan subnets `10.231.23{1,2,3}.0/24`.
  - En CI no existen.
- **Iteración en el host.**
  - `scripts/fetch-pb.sh` baja PocketBase 0.40.5 para el sistema del host (sha256 fijado) a `.cache/`. Así se corren los tests de integración en macOS con `PB_BIN=.cache/pocketbase/pocketbase pnpm test:integration`.
  - Los tests de browser corren en el host con el Chromium de Playwright instalado en `~/Library/Caches`.
  - La referencia sigue siendo `make test` en Docker.
  - Motivo: el disco del host y el de la VM de Docker están casi llenos, y las fases paralelas no pueden construir imágenes cada una.
- **`tsconfig.core.json` aparte.** Sin DOM y con `types: []`: la pureza de `/core` también se chequea en tipos.
- **Proxy de Vite.** `/api` (con SSE) y `^/_/` van a PocketBase. Se usa regex para no capturar las rutas internas `/__*` de Vite.
- **Vitest.**
  - `test:unit` son dos corridas: `core` con cobertura, y `ui` + `svar-contract` sin cobertura, así la cobertura mide solo `/core`.
  - Con `core/domain` vacío el threshold no matchea archivos; con un archivo sin cubrir falla, como debe.
  - En browser mode hace falta `cleanup` en `afterEach`.
- **Helper de PB efímero.** Usa `--hooksWatch=false` (para que PB no se reinicie a mitad de un test) y expone `logs()`.
- **Entrypoint.**
  - Si `PB_ENCRYPTION_KEY` está vacía, avisa y arranca sin cifrar.
  - Si no tiene 32 caracteres, corta con error.
  - `superuser upsert` recibe también `--migrationsDir` y `--hooksDir`, porque carga el jsvm: el hook de settings va a correr también en el CLI, así que tiene que ser idempotente.
- **Valores por defecto en `.env.example`.** Rate limits: API 300 cada 10 s, auth 10 cada 60 s, reset 3 cada 300 s. `BATCH_MAX_REQUESTS=200`, `BATCH_TIMEOUT=10`.
- **`@testing-library/dom` no se declara.** Lo instala pnpm como peer de `@testing-library/react` (fijado en el lockfile), y RTL re-exporta toda su API, así que no hace falta importarlo directo.
- **`productTrial: true` de react-gantt 2.8.1.** Es solo un dato del `package.json`: el bundle no tiene código de trial y la licencia es MIT. Igual, no se usa nada que la documentación marque como PRO.
- **Copias duplicadas de librerías internas de SVAR.**
  - Hay dos versiones de `@svar-ui/lib-react` (1.2.2 vía react-core, 1.3.0 vía react-gantt), de `lib-dom` y de `lib-state`.
  - Los contextos de tema y locale viven en `react-core`, que hay una sola (2.6.1).
  - Los tests de contrato de las Fases 3 y 5 lo verifican.
