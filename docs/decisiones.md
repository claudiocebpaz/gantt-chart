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

## 2026-10-14 — Fase 2a (schema, API rules, settings y concurrencia)

- **`@request.auth.id != ""` explícito** al frente de todas las rules (`AUTHED`). No cambia el comportamiento: es defensa en profundidad.
- **Una tarea o un link nace con `version = 0`** (create rule). `version` no es requerido, porque en PocketBase un número requerido no puede valer 0; si no se manda, vale 0.
- **Guardas de mismo proyecto, además del contrato:**
  - tasks: `parent` del mismo proyecto, tanto al crear como al cambiarlo en un update;
  - changesets: `reverts` del mismo proyecto.
  - Sin ellas, un miembro podía colgar una tarea de una fase de otro proyecto.
- **`changesets.user` es requerido.** Un usuario con historial no se borra: se desactiva.
- **`authAlert` apagado.** Son mails en inglés, son notificaciones (v2), y si el SMTP falla PocketBase hace fallar el login desde un dispositivo nuevo.
- **Token de reset de 24 h** (el default es 30 min). El mismo mail sirve de invitación al dar de alta un usuario.
  - Plantilla en voseo: asunto `{APP_NAME}: elegí tu contraseña`, saludo con `{RECORD:name}`, link a `{APP_URL}/reset-password?token={TOKEN}`.
- **`meta.hideControls = true`,** solo por migración (el hook no lo toca): nada se configura a mano en el dashboard.
- **Exactamente tres reglas de rate limit,** todas desde env: `*:auth`, `*:requestPasswordReset` y `/api/`.
  - Se sacaron las de fábrica `/api/batch` (3/s) y `*:create` (20 cada 5 s): frenaban batches concurrentes y a un equipo detrás de la misma IP.
  - `RATE_LIMIT_API_*` también limita, por IP, cada par (colección, acción) de los records, incluidas las sub-requests de un batch.
  - Un batch de 200 operaciones pasa; uno de 201 se rechaza entero.
- **Settings desde env.**
  - La lectura del entorno vive en `pb_hooks/lib/settings_env.js`. Es un módulo CommonJS, no un hook, porque el loader solo carga `*.pb.js`.
  - La migración de settings y el hook lo usan con ``require(`${__hooks}/lib/settings_env.js`)``.
  - Una variable está "definida" si está presente en el entorno; el vacío cuenta como no definida, salvo en `SMTP_USERNAME`, `SMTP_PASSWORD` y `TRUSTED_PROXY_HEADERS`.
  - Un valor inválido hace que PocketBase no arranque, con un error que nombra la variable.
  - El hook solo guarda si algo cambió y loguea nombres de settings, nunca valores.
- **Concurrencia.**
  - **Por batch, es segura:** de N batches concurrentes con la misma versión base pasa exactamente uno. PocketBase tiene una sola conexión de escritura y evalúa la rule dentro de la transacción del batch.
  - **Un PATCH suelto (fuera de batch) tiene carrera:** la rule se evalúa fuera de la transacción, y con 12 PATCH concurrentes pasaron entre 1 y 3.
  - **Decisión:** la app manda **todas** sus escrituras por batch, incluso un update suelto (regla obligatoria para la Fase 4). Así no hace falta el hook de versión de §6.3.
  - Solo un cliente que esquive la app podría pisar versiones por PATCH directo. No es un problema de permisos: igual tiene que ser miembro del proyecto.
- **PocketBase abre el navegador si arranca sin superuser.** `DefaultInstallerFunc` llama a `osutils.LaunchURL` (en macOS, `open`; no respeta `BROWSER`). Por eso el helper de tests y el entrypoint corren `superuser upsert` **antes** de `serve`, y el smoke test falla si el log contiene "Launch the URL below".

## 2026-10-14 — Fase 2b (matriz de permisos, seed e infraestructura)

- **La matriz de permisos la escribió un subagente distinto del que hizo las rules,** a partir de la spec. Tiene 150 celdas: 6 actores (admin, member, nonMember, anon, admin y member deshabilitados con token vigente) × 5 colecciones × 5 operaciones, más 19 casos borde. No hubo discrepancias con las rules.
- **Seed** (`scripts/seed.ts`).
  - Usuarios: Laura Gómez (admin, `SEED_ADMIN_EMAIL`), `mateo.rojas@example.com` y `valentina.diaz@example.com` (members, con `SEED_MEMBER_PASSWORD`).
  - Proyecto "Lanzamiento sitio web": 12 tareas (2 fases, 1 milestone), 10 links `e2s` y un changeset inicial, todo en un batch.
  - Arranca hace dos semanas, para que "hoy" caiga dentro.
  - Es idempotente: si el proyecto ya tiene tareas, no crea nada.
  - No setea `verified`, porque es v2.
- **`make backup-now`** ejecuta `docker/backup-now.sh` dentro del contenedor `app` de producción. Autentica como superuser y crea `gantt-pm-manual-AAAAMMDD-HHMMSS.zip`.
- **Los tests de reset leen `MAILPIT_URL`/`SMTP_HOST`/`SMTP_PORT` del entorno.** Si `MAILPIT_URL` no está, la suite se saltea con un aviso: en el host hace falta un Mailpit local, y en Docker lo provee `compose.test`.

## 2026-10-14 — Fase 1 (dominio)

API y reglas completas en `core/README.md`. Las decisiones de comportamiento:

- **Cascada.**
  - Una sucesora movida antes del fin de su predecesora vuelve a la fecha mínima. Si queda donde estaba, el resultado es `no-changes`.
  - La cascada recorre solo lo alcanzable desde lo que cambió el usuario: no arregla violaciones que ya existían en otras partes.
- **Links con fases.**
  - Se permiten links desde y hacia fases. Una fase predecesora termina con su última hija.
  - Si la fase es sucesora, la restricción la heredan sus descendientes (como en MS Project): al empujarla, se mueven solo las hijas que arrancarían antes de la fecha mínima.
  - El link entre una tarea y una fase que la contiene, a cualquier nivel, se rechaza con `link-to-ancestor`.
  - Para detectar ciclos que pasan por fases, cada tarea tiene dos nodos en el grafo, inicio y fin.
- **Mover fases.**
  - Mover una fase hacia atrás frena el bloque entero en su fecha mínima, sin comprimir las hijas.
  - Cambiar solo el `end` de una fase con hijas da `invalid-dates`.
- **Jerarquía.**
  - Solo una `summary` puede contener tareas (si no, `invalid-parent`).
  - Meter una tarea en sí misma o en una descendiente da `hierarchy-cycle`.
  - Al reparentar se recalculan la fase vieja y la nueva.
- **Cambio de tipo.**
  - A milestone, `end = start`. De milestone a tarea, 1 día.
  - Una fase con hijas no puede dejar de ser fase (`invalid-type`).
- **Edición.**
  - Cambiar solo el `start` mueve la tarea y conserva la duración; cambiar el `end` la alarga o acorta.
  - `parent: ''` y `assignee: ''` se toman como `null`.
- **Changesets.**
  - Nunca hay changeset vacío: sin cambios, el resultado es `{ ok: false, error: { code: 'no-changes' } }`.
  - Orden estable, el mismo en que se puede mandar el batch:
    1. tareas creadas, padres antes que hijas;
    2. el resto de las tareas, por id;
    3. los links, por id.
- **Revert por campos.** Vuelve atrás solo los campos que cambió el changeset original, así que conserva lo que otros cambiaron después en otros campos.
  - Revertir una creación la borra lógicamente, con sus descendientes y links.
  - No restaura links hacia tareas que siguen borradas.
  - `revert` no se niega si hay conflictos: la UI llama antes a `detectConflicts` y pide confirmación.
- **El avance de una fase no se deriva de sus hijas** en v1.
- **Firmas.**
  - `propagate`, `revert` y `applyAction` reciben `ctx` (calendario, `newId`, `userId`).
  - `wouldCreateCycle` devuelve el `DomainError`, o `null` si el link es válido.
  - `updated` es `{ tasks, links }`; el ejemplo de AGENTS §8.3 ya está actualizado.
- **IDs.** `ctx.newId()` tiene que generar ids de 15 caracteres `[a-z0-9]` (formato por defecto de PocketBase).
