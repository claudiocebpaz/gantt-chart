# Estado del proyecto

> Generado por `/gantt-chart-docs-sync` el 2026-12-06 sobre `main` @ `9f7c479`. No editar a mano: se reescribe en cada sincronización que encuentra cambios.
> Lo histórico está en [`plan-v1.md`](plan-v1.md) y [`decisiones.md`](decisiones.md).

## Resumen

El alcance de v1 está completo: las fases 0 a 7 y la QA final están mergeadas en `main`. Desde la sincronización anterior (`e2d04a4`) no cambió código de la app (`src/`, `core/`, `pb_migrations/`, `scripts/`): entraron la sincronización #9 y el PR #8, que mueve las reglas de orquestación de AGENTS a la skill `gantt-chart-orquestacion` y agrega la configuración de Claude Code del proyecto (`.claude/settings.json`, `.worktreeinclude`, `.claude/launch.json`) con diez decisiones registradas. Siguen pendientes al humano las capturas del README, dos comportamientos de realtime de la spec, el procedimiento de upgrade de la skill de SVAR renombrada y definir la regla de cálculo del avance de fase.

## Plan v1

| Fase | Estado | Evidencia |
|---|---|---|
| 0 — Fundaciones | hecha | Dockerfile, compose, Makefile, CI (`.github/workflows/ci.yml`) |
| 1 — Dominio (`/core/domain`) | hecha | merge `66a96ef` |
| 2a — Schema, API rules, settings y concurrencia | hecha | merge `45cd983` |
| 2b — Matriz de permisos, seed e infraestructura | hecha | merge `5f278ae` |
| 3 — UI base (spec, tema, `/src/ui`, layout, rutas, auth) | hecha | merge `d827ef1` |
| 4 — Sync engine, transport y store | hecha | merge `9f0a326` |
| 5a — Adapter de SVAR Gantt | hecha | merge `6f5bcf0` |
| 5b — Gantt y Lista visual | hecha | merge `ed19610` |
| 6a — Proyectos, admin de usuarios, avisos | hecha | merge `2023ee4` |
| 6b — Pantalla del proyecto y TaskDrawer | hecha, con 2 pendientes de realtime (ver abajo) | merge `a46280a` |
| 6c — Historial con revertir y Mis tareas | hecha | merge `95d600f` |
| 7 — E2E y docs | hecha | merges `27b44d8` y `c51a72a` |
| QA final y correcciones | hecha | merges `ad7e7e7`, `24f07a3` y `5eb090b` |

## Después del plan

| Fecha | Qué | PR |
|---|---|---|
| 2026-10-17 | Sesiones de Claude Code más livianas: AGENTS §16 a la skill `gantt-chart-orquestacion`, configuración del proyecto y 10 decisiones | [#8](https://github.com/claudiocebpaz/gantt-chart/pull/8) |
| 2026-10-17 | Sincronización de la documentación (merge de `docs-sync`) | [#9](https://github.com/claudiocebpaz/gantt-chart/pull/9) |
| 2026-10-17 | Criterio del paso 0 ("fuera del allowlist") y decisiones que faltaba registrar | [#7](https://github.com/claudiocebpaz/gantt-chart/pull/7) |
| 2026-10-17 | Paso 0 de la sincronización: `scripts/docs-sync-needed.sh` y subagente `docs-sync-precheck` (Haiku) | [#6](https://github.com/claudiocebpaz/gantt-chart/pull/6) |
| 2026-10-17 | Primera sincronización de la documentación | [#5](https://github.com/claudiocebpaz/gantt-chart/pull/5) |
| 2026-10-17 | Prefijo `gantt-chart-` para las skills del proyecto: `svar-react` pasa a `gantt-chart-svar-react` | [#4](https://github.com/claudiocebpaz/gantt-chart/pull/4) |
| 2026-10-17 | Sincronización nocturna de la documentación (`/gantt-chart-docs-sync`, `docs-check`, gate) y fallback de tipografía sin Roboto | [#3](https://github.com/claudiocebpaz/gantt-chart/pull/3) |
| 2026-10-17 | Deshacer y rehacer en la toolbar del proyecto, con atajos | [#2](https://github.com/claudiocebpaz/gantt-chart/pull/2) |
| 2026-10-17 | Colores del Gantt por responsable, con leyenda de tareas por persona | [#1](https://github.com/claudiocebpaz/gantt-chart/pull/1) |
| 2026-10-15 | README en inglés de vidriera, con banners y capturas | merge `e041e11` |

## Decisiones

Una fila por decisión principal de `decisiones.md`, agrupadas por la sección en que aparecen.

Estados:
- **vigente:** el código la cumple.
- **reemplazada:** otra decisión la cambió.
- **pendiente:** está decidida pero todavía no está en el código.
- **en duda:** el código parece contradecirla.

### 2026-10-14 — Iniciales y planificación

| Decisión | Estado | Evidencia |
|---|---|---|
| Versiones SVAR fijadas al set que declara react-gantt 2.8.1 | vigente | `package.json` (react-gantt 2.8.1, react-grid 2.7.6, react-core 2.6.1…) |
| Hook `settings_from_env.pb.js` en `onBootstrap` | vigente | `pb_hooks/settings_from_env.pb.js:14` |
| Íconos `wxi` vendoreados, temas con `fonts={false}` | vigente | EXTENSIONS E-01, `src/ui/README.md:20` |
| Fecha de fin exclusiva en el dominio, inclusiva en la UI | vigente | `core/domain/calendar.ts:14` |
| Modelos de subagentes por tipo de trabajo | vigente | AGENTS §16 (ahora detallado en la skill `gantt-chart-orquestacion`) |
| Git local sin remoto; "CI verde" = `make` local | reemplazada por "repo en GitHub con CI por PR" (2026-10-17) | `.github/workflows/ci.yml:6`, `docs/decisiones.md` (2026-10-17) |
| `users.disabled` + `@request.auth.disabled = false` en todas las rules | vigente | `pb_migrations/1760400100_users.js:8` |
| Guard de rol con `@request.body.role:changed = false` | vigente | `pb_migrations/1760400100_users.js:19` |
| `manageRule` de users = admin | vigente | `pb_migrations/1760400100_users.js:44` |
| IDs generados en el cliente, 15 caracteres `[a-z0-9]` | vigente | `src/pb/ids.ts:10` |
| TypeScript `~6.0.x` | vigente | `package.json` (`"typescript": "~6.0.3"`) |
| Tests en TZ `America/Santiago` | vigente | `package.json` (`test:unit`) |
| PocketBase efímero de test por suite | vigente | `vitest.config.ts` (proyecto `integration`) |

### 2026-10-14 — Fases 0 a 2b

| Decisión | Estado | Evidencia |
|---|---|---|
| Runner de tests sobre `deps`, sin la imagen oficial de Playwright | vigente (ahora también con `git`, #3) | `docker/Dockerfile:87` |
| El servicio de e2e se llama `gantt-pm` | vigente | `docker/compose.test.yml:12` |
| `scripts/fetch-pb.sh` con sha256 para iterar en el host | vigente | `scripts/fetch-pb.sh:3` |
| Rate limit de reset 3 cada 300 s | reemplazada por 10 cada 300 s (Fase 4) | `.env.example:76` |
| Nacer con `version = 0`; todas las escrituras de tasks y links por batch | vigente | `src/pb/transport.ts:91` |
| `authAlert` apagado | vigente | `pb_migrations/1760400100_users.js:54` |
| Token de reset de 24 h | vigente | `pb_migrations/1760400100_users.js:57` |
| `meta.hideControls = true` por migración | vigente | `pb_migrations/1760400000_settings.js:18` |
| Seed "Lanzamiento sitio web", idempotente | vigente | `scripts/seed.ts:22` |

### 2026-10-14 — Fases 1, 3, 4 y 5

| Decisión | Estado | Evidencia |
|---|---|---|
| Reglas de cascada, fases, jerarquía, changesets y revert por campos | vigente | `core/README.md`, `tests/core` |
| El avance de una fase no se deriva de sus hijas en v1 | vigente; la regla de cálculo está **pendiente** de definir | `core/domain/summaries.ts` no toca `progress` |
| `useDomPatch` para accesibilidad sobre SVAR Core (E-02) | vigente | `src/ui/Button.tsx:4` |
| Sesión: se cierra solo ante 401/403/404 | vigente | `src/store/session.ts:66` |
| Versiones optimistas, un solo commit en vuelo, rollback por identidad | vigente | `core/sync/README.md` |
| Reflejo store → SVAR por identidad (`bridge.ts`, E-07) | vigente | EXTENSIONS E-07 |
| Solo links fin → inicio; `copy-task` y portapapeles bloqueados | vigente | `src/gantt/handlers/addLink.ts:3`, `src/gantt/handlers/guards.ts:2` |
| `optimizeDeps.include` con todos los paquetes de la app | vigente | `vitest.config.ts:32` |
| Grilla del Gantt de 4 columnas; `GANTT_COLUMNS_FULL` para la completa | vigente | `src/gantt/README.md:91` |
| Locale completo con `LocaleTexts` | vigente | `src/ui/index.ts:9` |

### 2026-10-14 — Fases 6 y QA

| Decisión | Estado | Evidencia |
|---|---|---|
| `NotificationsBridge` montado una vez en el shell | vigente | `src/layout/AppShell.tsx:6` |
| Revertir con dry-run y conflictos separados (pisa / conserva) | vigente | `src/store/project.ts:102` (`previewRevert`), `src/features/history/model.ts:241` (`overwritten` / `kept`) |
| Changesets normalizados al leerlos (`toChangesetEntry`) | vigente | `src/pb/records.ts:149` |
| Drawer: guarda con Guardar; predecesoras al momento; regla de realtime por campo | vigente | `src/features/project/taskDraft.ts` |
| `Tag` "Sin conexión" del realtime y resaltado de la fila cambiada por otro | **pendiente**: el store no expone el estado de la suscripción | `docs/ui-ux.md` §11 |
| Proyecto archivado de solo lectura en el servidor | vigente | `pb_migrations/1760400600_archived_readonly.js` |
| Producción no arranca con valores de ejemplo (`APP_ENV`) | vigente | `docker/entrypoint.sh:21` |
| `detectConflicts` con borrados colaterales | vigente | `core/domain/conflicts.ts:37` |
| Calendario del store para la aritmética fuera de `/core` | vigente; `dragPatch`, `addTask` y la duración de la Lista siguen con días corridos, a revisar en v2 | `src/store/project.ts:79` (`calendar`), `src/gantt/mapping.ts:174` (`addCalendarDays`) |

### 2026-10-16 y 2026-10-17 — Después del plan

| Decisión | Estado | Evidencia |
|---|---|---|
| Color por posición del miembro, paleta `PERSON_COLORS` de 10 | vigente | `src/ui/Avatar.tsx:13` |
| Modo de color en la URL (`color`, default `type`), por contexto | vigente | `src/features/project/search.ts:11`, `src/gantt/GanttView.tsx:48` |
| La leyenda cuenta tareas e hitos activos (`countTasksByAssignee`) | vigente | `core/domain/assignments.ts:15` |
| Deshacer = revertir el último changeset propio; pila de 50 por sesión | vigente | `core/sync/undo.ts:24` |
| Atajos Ctrl/⌘+Z y Ctrl/⌘+Shift+Z o Ctrl+Y | vigente | `src/features/project/useProjectShortcuts.ts:26` |
| Prefijo `gantt-chart-` para comandos y skills propios | vigente | AGENTS §13, `.claude/skills/gantt-chart-docs-sync/` |
| Sincronización nocturna con gate determinístico | vigente | `scripts/docs-sync-gate.sh`, AGENTS §17 |
| Fallback de tipografía sin Roboto | vigente | `src/ui/theme.css:78` |
| Paso 0: corta si no cambió ningún archivo fuera del allowlist; decide el script, no Haiku | vigente | `scripts/docs-sync-needed.sh:63`, `.claude/agents/docs-sync-precheck.md:17` |
| Sin `--full` automático los domingos | vigente | `.claude/skills/gantt-chart-docs-sync/SKILL.md` (`--full` solo como argumento) |
| Repo en GitHub, cambios por PR con CI | vigente; proteger la rama no es posible en el plan actual, así que es convención | `.github/workflows/ci.yml:6`, `.github/workflows/ci.yml:21` |
| Skill de SVAR renombrada a `gantt-chart-svar-react` | vigente; el procedimiento de upgrade con el nombre nuevo está **pendiente** | `skills-lock.json:4`, `skills-lock.json:7` |
| Invocaciones fijas del precheck (pipe desde `origin/main`) y del gate (`sh`) | vigente; las reglas de permisos viven fuera del repo | `.claude/agents/docs-sync-precheck.md:17`, `.claude/skills/gantt-chart-docs-sync/SKILL.md:152` |

### 2026-10-17 — Sesiones de Claude Code más livianas

| Decisión | Estado | Evidencia |
|---|---|---|
| AGENTS §16 pasa a la skill `gantt-chart-orquestacion`; AGENTS conserva el resumen y los números 16.1–16.3 | vigente | `AGENTS.md:352`, `.claude/skills/gantt-chart-orquestacion/SKILL.md` |
| AGENTS §17 queda como puntero al detalle de la skill de docs-sync | vigente | `AGENTS.md:369` |
| AGENTS §18: la app de escritorio lee la configuración de `.claude/` del checkout principal | vigente | `AGENTS.md:384` |
| `.claude/settings.json` commiteado con permisos de los `make` de uso diario y de los MCP del proyecto | vigente | `.claude/settings.json` |
| Config personal en `.claude/settings.local.json`, ignorado por git | vigente | `.gitignore:38` |
| `.worktreeinclude` copia `.env` y `.claude/settings.local.json` a cada worktree nuevo | vigente | `.worktreeinclude:4` |
| `docker/local/` queda fuera de `.worktreeinclude` (fija una subnet) | vigente | `.worktreeinclude` |
| `.claude/launch.json` apunta el navegador integrado a `http://localhost:5173` | vigente | `.claude/launch.json:6` |
| Descartado `worktree.symlinkDirectories` para `node_modules` | vigente (descartada; no hay cambio en el repo) | `docs/decisiones.md` (2026-10-17) |
| Hasta el final, sin esperar confirmaciones; el CI en verde dispara el paso siguiente | vigente | AGENTS §13 |
| Los conectores de claude.ai no se apagan por proyecto en la app de escritorio | vigente (dato de la app, no del repo) | `docs/decisiones.md` (2026-10-17) |
| `/gantt-chart-docs-sync` no pregunta en la corrida manual | vigente | `.claude/skills/gantt-chart-docs-sync/SKILL.md` ("Sin flags") |

## Decisiones sin registrar

Ninguna. Las decisiones de la última sincronización y del PR #8 están en `docs/decisiones.md`.

## Pendientes y deuda

- **Capturas desactualizadas:** las 10 de `.github/assets/` son del 2026-10-14. No muestran los colores por responsable
  ni los botones Deshacer y Rehacer, y la UI cambió el 2026-10-17. Hay que regenerarlas a mano (`.github/assets/` no está en el allowlist).
- **Realtime del proyecto:** falta el `Tag` "Sin conexión" y el resaltado de la fila que cambió otra persona (spec §11).
- **Avance de una fase:** la regla de cálculo está sin definir.
- **Días corridos fuera de `/core`:** `dragPatch`, `addTask` y la columna de duración de la Lista. Es para v2, con días
  hábiles.
- **Upstream:** queda reportar el bug de los editores `datepicker` y `richselect` de react-grid 2.7.6 (E-16).
- **Upgrade de la skill de SVAR:** definir el procedimiento de AGENTS §8.5 con el nombre `gantt-chart-svar-react`. No
  está verificado qué hace `npx skills add svar-widgets/skills --skill svar-react` con la skill renombrada
  (`docs/decisiones.md`, 2026-10-17).
- **`TODO` / `FIXME` en el código:** ninguno.

## Backlog v2

[`v2-backlog.md`](v2-backlog.md) tiene 10 ítems: los 9 de AGENTS §5 y uno agregado en la sincronización del 2026-10-17:
- Pasar al calendario inyectado la aritmética con días corridos de `src/gantt` (`dragPatch`, `addTask`) y de la columna
  de duración de la Lista. Venía de `docs/decisiones.md` (QA final, "Calendario del store") como "a revisar en v2".

## Avisos

- `SyncEngine.whenIdle` (`core/sync/engine.ts:208`) es API pública y está en `core/sync/README.md`, pero solo la
  usan los tests (`tests/core/sync/engine.test.ts:273`). Queda confirmar si es API a propósito o código muerto.
- La ayuda de atajos del proyecto dice "Ctrl + Enter" (`src/features/project/ProjectScreen.tsx:324`), pero el drawer
  también acepta ⌘ (`src/features/project/TaskDrawer.tsx:216`). Es un detalle de texto en el código.
- AGENTS §13 ahora dice "sin esperar confirmaciones" y conserva la lista de paradas (algo irreversible, hook, parche a SVAR,
  PRO, dependencia nueva). Esa lista depende del criterio del agente en cada caso; conviene que el humano confirme que es lo que quiere.
