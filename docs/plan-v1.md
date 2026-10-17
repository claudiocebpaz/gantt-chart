# Plan — Gantt PM v1

> Plan histórico del 2026-10-14. El estado vivo de cada fase está en [`estado.md`](estado.md), que regenera `/gantt-chart-docs-sync`.

## Contexto
El repo está vacío: solo tiene `AGENTS.md` y todavía no es git. Hay que construir desde cero la app interna estilo
TeamGantt del prompt inicial. `AGENTS.md` manda; donde el prompt choca con él o con la realidad de las librerías, la
decisión ya está tomada con el humano y se refleja abajo.

Este plan cubre el Paso 0 (herramientas AI, después **stop** para reiniciar) y las fases 0 a 7 más QA. Lo ejecuto como
orquestador con subagentes.

## Decisiones confirmadas con el humano (2026-10-14)
| Tema | Decisión | Se refleja en |
|---|---|---|
| Versiones SVAR | No existen "todas iguales". Se fija exacto el set que declara react-gantt 2.8.1 | AGENTS §8.5 |
| Settings desde env | La migración los aplica en el primer arranque. Además, **un hook mínimo `pb_hooks/settings_from_env.pb.js` (onBootstrap)** los re-aplica en cada boot. Pura infraestructura | AGENTS §3, §5, §6.3 |
| Íconos SVAR (wxi) | Se vendorea **solo el asset** (css + woff/woff2, MIT) del repo `svar-widgets/wxi-font`, fijado por commit, en `src/ui/assets/wxi/`, con `fonts={false}`. Queda en EXTENSIONS.md con criterio de retiro: cuando SVAR lo publique en npm | AGENTS §8.1, §12 |
| Dependencias extra | Aprobadas: `@fontsource-variable/inter`, tooling de test, tooling de lint/tipos, router-plugin + zod, menu/toolbar/core-locales | AGENTS §4 |
| Fecha fin | Dominio, PB y SVAR guardan `end` **exclusivo**. La UI lo muestra **inclusivo** (tarea de 1 día: "2–2 mar") | `core/README.md` |
| Modelos | Opus 5.5 para la lógica crítica (dominio, sync, rules/concurrencia, handlers SVAR, QA) y para **todo el diseño gráfico y de UI/UX completo**, diseño e implementación (fases 3, 5b y 6). **Lo manual no visual, con Sonnet 5.5** (0, 2b, 7). **Haiku solo para lo mecánico de solo lectura**: triage de salidas de tests, chequeo de registros antes de cada commit de fase y la parte mecánica de la QA | AGENTS §16 |
| Git | Solo git local, commit por fase. "CI verde" = `make lint typecheck test` local, idéntico al workflow | docs/decisiones.md |

Decisiones mías, que también van a `docs/decisiones.md`:
- **users.disabled + authRule.** `users` suma `disabled` (bool) para la desactivación que pide 7.4, con `authRule: "disabled = false"`. `authRule` no invalida tokens ya emitidos, así que todas las rules llevan además `@request.auth.disabled = false`.
- **Rol por defecto.** PB no tiene valores por defecto en `select`. `role` es requerido y el default `member` lo pone el formulario del admin.
- **Tarea "done"** = `progress = 100` (filtro de Mis tareas).
- **IDs generados en el cliente.** `newId` se inyecta en `/core`, así el changeset y los links de un mismo batch referencian tareas nuevas.
- **Link restaurado.** Recrear un link borrado lógicamente restaura el existente: el índice único `source+target` no permite crear uno nuevo.
- **TypeScript ~6.0.3.** TS 7 no es compatible con typescript-eslint.
- **Tests de componentes.** Corren en Vitest browser mode con `@testing-library/react`, no en jsdom: jsdom 30 no soporta Node 24.14 y SVAR necesita un DOM real.
- **TZ de tests: `America/Santiago`.** El cambio de horario es a medianoche, así que hay días sin 00:00: es el peor caso para date-only.
- **Fuente de datos de las pantallas.** `/features` no importa `/src/pb`: todo pasa por acciones del store (AGENTS §3).
- **Guard de `role` en users.** Uso `@request.body.role:changed = false` (PB ≥0.34) en vez de `:isset = false`: bloquea igual el cambio de rol y permite reenviar el mismo valor.
- **PB efímero de test.** En `compose.test.yml` la integración no usa un servicio fijo: el runner lanza un PB efímero por suite, con `pb_data` en tmpfs. El servicio `app` (imagen de prod, también en tmpfs) queda para e2e.

## Versiones fijadas (verificadas en npm/GitHub hoy)
- **Plataforma:** PocketBase **0.40.5** (sha256 linux amd64 `1dbea1b01eb3dfe64953513859d01e759c96650c4e3264fa4eecd54b769382e4`, arm64 `570baa1c45d2fb92fc0073582b945ca0ece03cbf9837ccabf49a222f99dd02e3`) · SDK `pocketbase` 0.28.1 · Mailpit v1.31.5.
- **SVAR (exacto):** `@svar-ui/react-gantt` 2.8.1, `react-grid` 2.7.6, `react-core` 2.6.1, `react-menu` 2.6.1, `react-toolbar` 2.6.1, `core-locales` 2.6.1. Editor, ContextMenu y Toolbar del Gantt se importan desde react-gantt. **No** instalar react-editor 2.7.0.
- **App:** React/react-dom 19.3.0 · Vite 8.3.4 · @vitejs/plugin-react 6.1.2 · TS ~6.0.3 · @tanstack/react-router 1.170.44 + router-plugin 1.168.45 (sin zod-adapter) · zod 4.6.7 · zustand 5.0.15.
- **Test:** vitest, @vitest/browser-playwright y @vitest/coverage-v8 5.0.4 · playwright y @playwright/test 1.64.1 · @testing-library/react 16.3.3.
- **Lint:** eslint 10.12.0 · typescript-eslint 8.71.2 · eslint-plugin-react-hooks 7.1.1 · @fontsource-variable/inter 5.3.0.
- **Runtime y contenedores:** Node 22 en las imágenes de build; el runner usa `mcr.microsoft.com/playwright:v1.64.1-noble` (Node 24). pnpm 10.34.6.

---

## Paso 0 — Herramientas AI (lo primero que ejecuto con tu OK)
1. `git init -b main`, `.gitignore` (node_modules, dist, pb_data, .env, .vitest, test-results…).
2. `CLAUDE.md` con una línea: `@AGENTS.md`.
3. `.mcp.json` exactamente como en el prompt (context7 + svar-mcp, HTTP).
4. Skill: `npx -y skills@1.7.2 add svar-widgets/skills --skill svar-react -a claude-code --copy -y` → verificar `.claude/skills/svar-react/SKILL.md` y renombrarla a `gantt-chart-svar-react` (carpeta y `name`). Uso `--copy` y no symlink para poder commitearla.
5. Context packs a `docs/ai/svar/` desde `https://docs.svar.dev/skills/guides/` (fallback: raw de GitHub `svar-widgets/skills/guides/`):
   - gantt (~38 KB), grid (~37 KB) y core (~107 KB).
   - Además menu (~21 KB) y toolbar (~21 KB), porque también los usamos.
6. Actualizar `AGENTS.md` con las decisiones de criterio de la tabla. Crear `docs/decisiones.md` (con lo de arriba) y `docs/v2-backlog.md`.
7. Commit `chore: herramientas AI y decisiones iniciales`.
8. **STOP.** Te paso las instrucciones exactas: reiniciar la sesión en el proyecto y aprobar `context7` y `svar-mcp` cuando Claude Code lo pida.
   - Context7 ya funciona hoy vía conector de claude.ai, así que el que falta de verdad es svar-mcp.
   - Al volver hago dos consultas de prueba: Context7 `resolve-library-id pocketbase`, y svar-mcp "interceptar update-task en React Gantt".
   - Si alguno falla, te aviso y uso los context packs.

Nota: Context7 indexa PocketBase solo hasta 0.35. Para PB la verdad es el código y la doc del tag v0.40.5 (AGENTS §14.4); se instruye así a cada subagente.

---

## Contratos compartidos (fijados antes de paralelizar 1, 2 y 3)

**Schema** (todo en `/pb_migrations`, JS). Las colecciones base agregan `created`/`updated` autodate a mano.
- **users** (auth existente) agrega:
  - Campos: `name` (text, req), `avatar` (file, imágenes, thumbs `40x40` y `100x100`), `role` (select admin|member, req), `disabled` (bool).
  - Rules:
    - list/view: autenticado y no deshabilitado.
    - create/delete: admin.
    - update: admin, o uno mismo con `@request.body.role:changed = false && @request.body.disabled:changed = false`.
    - `manageRule`: admin (así el admin ve emails).
    - `authRule`: `disabled = false`.
  - Se cierra el signup abierto (`createRule ""` por defecto).
  - `resetPasswordTemplate` en español con el nombre de la app, link `{APP_URL}/reset-password?token={TOKEN}`.
- **projects:** `name` (req), `description`, `owner` (→users), `members` (→users multi), `archived`.
  - list/view: `admin || members.id ?= @request.auth.id`.
  - create/update/delete: admin. Sin cascade hacia tasks.
- **tasks:** `project` (req), `text` (req), `start` y `end` (date req), `progress` (0–100), `type` (task|summary|milestone), `parent` (→tasks), `assignee` (→users), `sort`, `version` (int, 0), `deleted`. Índices por `project` y por `assignee`.
  - Sea **M** = `@request.auth.disabled = false && (@request.auth.role = "admin" || project.members.id ?= @request.auth.id)`.
  - Sea **W** = M `&& project.archived = false`: un proyecto archivado es de solo lectura en el servidor, también para el admin (para editarlo, primero se desarchiva).
  - list/view: M. create: W; además, `parent` del mismo proyecto y distinto de la propia tarea.
  - update: W `&& @request.body.version > version && @request.body.project:changed = false`; un `parent` nuevo es del mismo proyecto y no es la propia tarea.
  - delete: `null`.
- **links:** `project`, `source`, `target`, `type` (select, solo `"e2s"`), `version`, `deleted`. Índice único `source+target`.
  - create: W, source/target del mismo proyecto y `source != target`.
  - update: W, como tasks, sin cambiar source, target ni project.
  - delete: `null`.
- **changesets:** `project`, `user`, `summary`, `changes` (json `[{entity, id, op, before, after}]`), `reverts` (→changesets). Índice `project+created`.
  - list/view: M.
  - create: W `&& @request.body.user = @request.auth.id`.
  - update/delete: `null`.

**Fechas:** `DateOnly = "YYYY-MM-DD"`. `end` exclusivo y `duración = diffDays(end, start)`. Milestone: `end = start`.
- **PB:** se guarda `"YYYY-MM-DD 00:00:00.000Z"` y se lee con `slice(0,10)` en el transport (sin `Date`).
- **SVAR:** se convierte con `new Date(y, m-1, d)` local, **solo** en `src/gantt/mapping.ts`.
- **Display inclusivo:** `calendar.toDisplayEnd`/`fromDisplayEnd`.
- **Calendario inyectable:** `calendar.ts` expone la interfaz `Calendar` (`addDays`, `diffDays`, `nextStart`…) con la implementación `calendarDays`. `propagate` recibe el calendario por parámetro, así v2 enchufa días hábiles sin tocarlo.

**Fronteras (ESLint `no-restricted-imports` con regex):**
- `@svar-ui/*` solo en `src/gantt` y `src/ui`.
- `/core` no importa react, pocketbase ni `src/`.
- `/features` y `/layout` no importan `src/pb` ni `@svar-ui`.

---

## Fases

### Fase 0 — Fundaciones (secuencial) · Sonnet
Es trabajo manual, así que va con Sonnet. La corrida actual se lanzó con Opus antes de este criterio y se deja terminar, porque reiniciarla cuesta más.
- **Scaffold:** Vite + React + TS estricto. Tipos que pide TS 6: `vite/client` en el tsconfig de la app, `node` en el de configs. Alias con `paths` + `resolve.tsconfigPaths`.
- **Estructura:** la de AGENTS §7, con `.gitkeep` donde haga falta.
- **Dependencias:** se instalan **todas** acá (versiones exactas, `packageManager: pnpm@10.34.6`), para que las fases paralelas no toquen `package.json` ni el lockfile.
- **ESLint 10:** flat config con las fronteras de arriba.
- **`make lint`:** suma un chequeo con grep que falla si aparece `--wx-` en `src/features` o `src/layout` (AGENTS §9).
- **Vitest 5:** un config con `test.projects`:
  - `core` (node, `TZ=America/Santiago`, coverage v8 con threshold 90% de líneas y ramas sobre `core/domain/**`).
  - `ui` y `svar-contract` (browser, Playwright chromium headless, `timezoneId: America/Santiago`).
  - `integration` (node, sin paralelismo de archivos).
- **Playwright:** config de e2e.
- **`docker/Dockerfile` multi-stage:**
  - `web`: node:22-bookworm-slim + pnpm, cache mount, build.
  - `pb`: descarga el zip de 0.40.5 según `TARGETARCH` y verifica el sha256 fijado.
  - `runtime`: alpine. Usuario no root, `/pb/{pocketbase,pb_migrations,pb_hooks,pb_public}`, volumen `/pb/pb_data`, `EXPOSE 8090`, `HEALTHCHECK` a `/api/health`, curl+jq para scripts.
  - `test-runner`: imagen de Playwright + pnpm + binario de PB, para los PB efímeros por suite.
- **Entrypoint** (`docker/entrypoint.sh`):
  - `superuser upsert` desde env, si está definido.
  - `exec pocketbase serve --http 0.0.0.0:8090 --dir … --migrationsDir … --hooksDir … --publicDir … --automigrate=false --encryptionEnv=PB_ENCRYPTION_KEY`.
- **`docker/compose.dev.yml`:**
  - `pocketbase`: migraciones y hooks montados, puerto 8090.
  - `web`: Vite con HMR, bind mount + volumen anónimo de `node_modules`, `host: true`, proxy `/api` → `http://pocketbase:8090`, SSE incluido. Puerto 5173.
  - `mailpit`: UI en el puerto 8025.
- **`docker/compose.test.yml`** (sin puertos publicados, para no chocar entre worktrees):
  - `mailpit`.
  - `app`: imagen de prod, `pb_data` en tmpfs, para e2e.
  - `runner`: con `ipc: host` e `init: true`.
- **`docker/compose.yml`** (prod): imagen + volumen + `.env`.
- **Makefile:** `dev down seed test test-unit test-integration test-e2e build up backup-now logs shell-pb lint typecheck`. Todo corre en Docker.
- **`.env.example`** con todas las variables documentadas:
  - APP_NAME, APP_URL.
  - PB_SUPERUSER_EMAIL/PASSWORD, PB_ENCRYPTION_KEY (32 caracteres).
  - SMTP_* y MAIL_SENDER_*.
  - BACKUPS_CRON y BACKUPS_MAX_KEEP.
  - RATE_LIMIT_* (api / auth / reset), TRUSTED_PROXY_HEADERS, BATCH_*.
  - SEED_*.
- **CI:** `.github/workflows/ci.yml` corre `make lint typecheck test`.
- **Smoke tests:**
  - un test por proyecto de Vitest;
  - un test de integración que levanta PB efímero y pega a `/api/health`;
  - un e2e que carga `/` desde la imagen de prod.
- **Terminado cuando:** `make dev` levanta las 3 cosas, `make build` genera la imagen y `make lint typecheck test` da verde.

### En paralelo después de la 0 (cada uno en su git worktree, directorios disjuntos)
**Fase 1 — Dominio · Opus.** Escribe `core/domain/*` y `tests/core/*`.
- Primero los 17 casos de 5.3 más los de bordes, después la implementación.
- API pública con los nombres del prompt:
  - `propagate(state, change)` → `{ok, updated, changeset} | {ok:false, error}`;
  - `wouldCreateCycle(state, source, target)`, `buildChangeset(...)`, `revert(changeset, state)` (pasa por propagate), `detectConflicts(changeset, state)`.
- Archivos: `types`, `calendar`, `graph` (orden topológico), `cycles`, `summaries`, `propagate`, `actions` (create/update/move/delete/link/unlink/reparent/reorder → exactamente un changeset), `changesets` (summary legible en español), `revert`, `conflicts`.
- Borrar una tarea borra lógicamente sus hijas y sus links en el mismo changeset, y revertir lo restaura todo.
- Más `core/README.md` con la convención de fechas y ejemplos.
- **Terminado:** verde y cobertura ≥ 90%.

**Fase 2 — Backend.** Se parte en dos, en el mismo worktree y en secuencia.

**2a · Opus (lo crítico).** Escribe `pb_migrations/*` y `pb_hooks/settings_from_env.pb.js`, y extiende el helper de `tests/integration/helpers`.
- **Migraciones:** settings (appName, appURL, SMTP, batch on, rate limits con reglas propias para `*:auth` y `*:requestPasswordReset`, backups con cron y retención), users, projects, tasks, links, changesets.
- **Helper** que lanza un PB efímero por suite: tmpfs, puerto libre, migraciones, superuser, y fixtures de actores (admin, member, no member).
- **Tests críticos:**
  - Concurrencia: dos escrituras con la misma versión, más N batches **concurrentes** donde exactamente uno pasa.
  - Atomicidad del batch y changesets append-only.
  - Que un member no pueda cambiar `role` ni `disabled`.
- Si la concurrencia falla por la carrera entre rule y write, **me detengo y te aviso** antes del hook de versión preaprobado.

**2b · Sonnet (lo manual).** Trabaja a partir de los **contratos del plan, no del código de las rules**, así la matriz sirve como verificación independiente.
- Escribe `scripts/seed.ts` (Node con type stripping, idempotente): 1 admin, 2 members, un proyecto con ~12 tareas, 2 fases, 1 milestone y dependencias encadenadas. Completa los targets `make seed` y `make backup-now`.
- **Tests:**
  - Matriz de permisos completa, table-driven: 4 actores × 5 colecciones × 5 operaciones.
  - Usuario deshabilitado bloqueado.
  - Rate limit de login.
  - Settings aplicados por la migración, y re-aplicados por el hook al reiniciar con otro env.
  - Reset de contraseña leyendo el mail de Mailpit (buscado por destinatario único).
  - Backup por API y thumbs de avatar.
- Más `docs/permisos.md`.
- Si la matriz difiere de las rules, lo reporta y la corrección la hace 2a.

**Fase 3 — UI base · Opus completo** (diseño gráfico y UI/UX de punta a punta).

**Primero el diseño.** Escribe `docs/ui-ux.md`: la especificación visual y de UX de **toda** la app, incluidas las pantallas de la Fase 6 y el aspecto del Gantt.
- **Sistema visual:** tokens de color, tipografía Inter y espaciado, en claro y oscuro, con contraste AA.
- **Layout y navegación:** header y sidebar.
- **Por pantalla:** estructura, acciones, estados (vacío, carga, error, sin permiso), feedback y microcopy en español.
- **Componentes:** la API visual de cada uno de `/src/ui`.
- **Gantt:** template de barra (nombre, avatar, progreso), colores de task, summary y milestone, y TaskDrawer.
- **Responsive y accesibilidad.**

**Después la implementación completa**, por el mismo agente Opus:
- `src/ui/theme.css` (`--app-*` → `--wx-*`, Inter, íconos wxi vendoreados);
- `src/ui/*` (wrappers) y `tests/ui/*`;
- el shell de `src/layout/*`;
- `src/routes/*` (file-based, con `routeTree.gen.ts` commiteado);
- `src/pb/client.ts` y `src/pb/auth.ts`, y `src/store/session`;
- `src/features/{auth,profile}`.

**Cierre:** revisión visual con capturas (claro y oscuro, escritorio y angosto) en el punto de integración.
- **Wrappers** según el mapeo verificado:
  - Text/TextArea/Counter/DatePicker/Select/Combo/Checkbox/Tabs/Modal/SideArea/Avatar.
  - `Globals` para Notify y ConfirmAction.
  - react-menu para Menu/ContextMenu y react-toolbar para Toolbar.
  - HTML propio para AvatarUpload, Tag, EmptyState, Spinner y HistoryTimeline.
- **ThemeProvider:** Willow/WillowDark con `fonts={false}`, `Locale` es, preferencia del sistema + toggle.
- **`theme.css`:** variables `--app-*` → `--wx-*`, Inter self-hosted, íconos wxi vendoreados.
- **`src/ui/README.md`** con la API de cada componente.
- **Registros SVAR:** crea `SVAR_SURFACE.md` (sección Core: componentes y variables CSS) y `EXTENSIONS.md` (entrada del asset wxi).
- **Rutas:** crea **todos** los archivos de ruta con search params Zod; las pantallas de la Fase 6 quedan como placeholders.
  - `/projects/$projectId`: `view` gantt|list (default gantt), `zoom` day|week|month (default week), `task?` (para seleccionar desde Mis tareas).
  - `/projects/$projectId/history`: `user?`.
  - `/my-tasks`: `status` open|done|all (default open), `project?`.
  - Guard de sesión y guard de admin.
  - Así, después, nadie toca el árbol de rutas en paralelo.
- **Terminado:** tests verdes. La verificación de login, logout, reset vía Mailpit y avatar se hace en el punto de integración, porque necesita la Fase 2.

**Punto de integración.**
1. Mergeo los 3 worktrees. Un Haiku corre `make lint typecheck test` y me devuelve solo lo que falló, con archivo:línea.
2. Verifico a mano con `make dev` + el navegador: login, logout, reset vía Mailpit y avatar.
3. Opus hace la revisión visual de la UI base y lo que marca se corrige.
4. Un Haiku chequea los registros: SVAR_SURFACE, `src/ui/README`, `.env.example` y los targets del Makefile contra el README.
5. Commit y reporte por fase.

El mismo patrón (paso 1: triage con Haiku; paso 4: chequeo de registros con Haiku) se repite en cada cierre de fase.

### Secuenciales
**Fase 4 — Sync + store · Opus.**
- **`core/sync`:** interfaz `Transport` (`loadProject`, `commitBatch(writes, changeset)`, `fetch`, `subscribe` → unsubscribe) y `SyncEngine` con un `StoreAdapter` inyectado.
  - Commit optimista. Si el batch falla por versión (404 en update): revierte lo optimista, recarga lo afectado y notifica.
  - El eco propio se ignora comparando `version`.
  - `dispose()` cierra las suscripciones.
- **`src/pb/transport.ts`:** batch del SDK y realtime con `filter: project = "…"` para tasks, links y changesets.
- **`src/store`:** slices de Zustand para proyectos, proyecto actual, historial y notificaciones.
- **Tests:**
  - Transport fake: commit OK, conflicto, evento remoto y eco ignorado.
  - Integración de `PbTransport` contra PB efímero.

**Fase 5 — Adapter del Gantt · Opus.** Son dos agentes en secuencia, para no cargar un solo contexto con todo.

**5a · Opus (lógica):** `src/gantt/{mapping.ts, GanttView, handlers/*, registerHandlers}` y sus tests de contrato.

**5b · Opus (diseño gráfico y UI), sobre el contrato de 5a y `docs/ui-ux.md`:**
- `ListView` (Grid en árbol + edición inline).
- `templates/TaskBar`.
- `locale-es` de gantt y grid.
- Escalas de zoom.
- Toolbar y menú contextual con `/src/ui`.
- `overrides.css`.
- Completar `SVAR_SURFACE.md` y `EXTENSIONS.md`.

- **Handlers** (5a) según AGENTS §8.3:
  - `update-task` (drag/resize con `diff` en días: `lengthUnit` "day" fijo) → propagate.
  - `add-link` → ciclos.
  - `delete-task` / `delete-link` → borrado lógico.
  - `show-editor` → TaskDrawer.
  - `move-task` y progreso: solo cuando `inProgress` es falso.
  - Los `update-task` internos del store (`eventSource`) pasan sin persistirse.
  - Flag propio `__fromCore`.
- **Props memoizadas** e `init` con `useCallback`. Una config tipada propia que solo expone props MIT.
- **Zoom:** escalas día/semana/mes.
- **Lista:** SVAR Grid en modo árbol con edición inline. Intercepta `update-cell` → core → `sync.commit`.
- **Template de barra:** nombre, avatar del responsable y progreso.
- **Registros:** completar `SVAR_SURFACE.md` (Gantt y Grid) y `EXTENSIONS.md` (templates, editor propio, overrides).
- **Tests de contrato** (browser mode) por cada acción interceptada y cada método. Incluye uno que verifica que la summary derivada por SVAR coincide con la de `/core`, y uno de bordes de DST.
- **Cierre:** revisión visual de Opus del Gantt y la lista (claro y oscuro, zooms, escritorio y angosto).

**Fase 6 — Pantallas · 3 Opus en paralelo** (worktrees, directorios disjuntos):
- Diseñan e implementan cada pantalla partiendo de `docs/ui-ux.md`. Si mejoran o completan la spec, la actualizan en su sección y me lo reportan.
- **Cierre:** revisión visual y de UX de todas las pantallas, con capturas; lo que marca se corrige antes del commit.
- **(a)** Proyectos (admin: crear, editar, archivar, miembros) y admin de usuarios (alta + reset como invitación, rol, desactivar).
- **(b)** Proyecto (header, toggle Gantt/Lista, zoom, toolbar nueva tarea/fase/milestone) y TaskDrawer (nombre, tipo, fechas inclusivas, responsable, avance, fase padre, predecesoras).
- **(c)** Historial (HistoryTimeline, revertir, ConfirmAction si hay conflictos, filtro `user`) y Mis tareas (agrupadas por proyecto, filtros status/project, click → proyecto con la tarea seleccionada).

**Fase 7 — E2E y docs · Sonnet ×2 en paralelo.** Uno hace e2e y restore de backup, el otro README y docs. Las docs las reviso yo.
- **E2E** con Playwright contra la imagen de prod (compose.test):
  - login → mover una tarea con dependencias → verificar la cascada → revertir desde el historial → fechas originales;
  - realtime con dos contextos;
  - reset completo vía Mailpit;
  - un member no ve proyectos ajenos.
- Variables de rate limit holgadas pero activas para e2e.
- **Restore de backup:** test de integración del procedimiento manual (backup → PB nuevo con el zip extraído → los datos están).
- **README:** correr, deployar, restaurar backup, todas las variables.

**QA final.** Dos agentes, ninguno participó en el código.
- **Haiku:** corre el checklist mecánico de AGENTS §16.3 (greps de fronteras, `--wx-`, `new Date(` en el dominio, componentes sin test, extensiones sin criterio de retiro, hooks fuera de lo aprobado).
- **Opus:** revisa el repo con criterio contra la definición de terminado de AGENTS §15 y contra el prompt, con el reporte de Haiku como insumo.

Los dos reportan desvíos. Los corrijo y hago `make lint typecheck test` + `make build` antes de cerrar.

---

## Orquestación
- **Yo (Opus, orquestador):**
  - el Paso 0;
  - lanzar cada subagente con un prompt autocontenido: leer AGENTS.md y la sección del plan, directorios que le pertenecen, terminado, formato de salida (hecho / decisiones / riesgos / salida de tests);
  - merges, `make` de verificación, `docs/decisiones.md` (las decisiones las consolido yo, para que dos agentes no escriban el mismo archivo), commits y reportes por fase.
- **Reglas que se le pasan a cada subagente:**
  - Context7 (o skill + svar-mcp para SVAR) antes de cualquier API, con los tipos instalados como verdad.
  - Sin dependencias nuevas.
  - Sin nada PRO.
  - Si algo no se puede expresar, me lo devuelven en vez de improvisar.
- **Paralelismo:** las fases 1, 2 y 3 juntas, las 3 pantallas de la 6 juntas y los 2 subagentes de la 7 juntos, con `isolation: worktree`. El resto es secuencial.
- **Modelos (AGENTS §16):**

  | Opus | Sonnet | Haiku |
  |---|---|---|
  | 1 dominio · 2a rules/concurrencia/hook · **3 UI base completa** · 4 sync · 5a handlers · **5b Gantt/lista visual** · **6 pantallas (×3)** · revisiones visuales · QA | 0 fundaciones · 2b seed/matriz/tests de infraestructura · 7 e2e y docs | triage de `make test` en cada punto de integración · chequeo de registros antes de cada commit de fase · checklist mecánico de la QA |

  Los prompts llevan los hallazgos ya verificados (PocketBase 0.40.5, SVAR 2.8.1, tooling), para no re-investigar.
- **Paradas obligatorias:** rule inexpresable, otro hook, parche a SVAR, algo PRO, dependencia nueva, o contradicción con AGENTS.

## Riesgos y cómo se cubren
- **SVAR recalcula summaries y mueve hijas por su cuenta.** Test de contrato que compara con `/core`; los eventos internos pasan sin persistir.
- **Props PRO que tipan pero no hacen nada.** Config tipada propia en `src/gantt` + SVAR_SURFACE.md.
- **Carrera de versión fuera del batch.** Todas las escrituras van por batch (transacción SQLite serializada), con un test concurrente que lo prueba.
- **Rate limit por IP en tests.** PB efímero por suite, y límites por env.
- **Fechas locales de SVAR con DST a medianoche.** Las conversiones están aisladas en `mapping.ts`, con tests en `America/Santiago`.
- **`--encryptionEnv`.** Se pasa en todo comando del entrypoint.

## Verificación
- **Por fase:** el target de su capa (`make test-unit`, `test-integration`, etc.) más `make lint typecheck`.
- **Al cierre:**
  - `make lint typecheck test` en verde dentro de Docker (lo mismo que CI);
  - `make build && make up`;
  - recorrida a mano en el navegador sobre `http://localhost:8090` con los usuarios del seed (cascada, revertir, realtime con dos pestañas, reset vía Mailpit en `:8025`);
  - `make backup-now` y el restore documentado.
