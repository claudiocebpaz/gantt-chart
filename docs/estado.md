# Estado del proyecto

> Generado por `/gantt-chart-docs-sync` el 2026-10-17 sobre `main` @ `f1017a3`. No editar a mano: se reescribe cada noche.
> Lo histórico está en [`plan-v1.md`](plan-v1.md) y [`decisiones.md`](decisiones.md).

## Resumen

El alcance de v1 está completo: las fases 0 a 7 y la QA final están mergeadas en `main`. Después del plan entraron los
colores del Gantt por responsable (#1), deshacer y rehacer (#2), la sincronización nocturna de la documentación (#3) y el
prefijo `gantt-chart-` para las skills del proyecto (#4). Hay pendientes al humano: las capturas del README son anteriores
a #1 y #2, y quedan dos comportamientos de realtime de la spec sin implementar.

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
| Modelos de subagentes por tipo de trabajo | vigente | AGENTS §16 |
| Git local sin remoto; "CI verde" = `make` local | **en duda**: el repo está en GitHub y el CI corre en cada PR, sin una decisión que lo registre | `.github/workflows/ci.yml:6` |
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

## Decisiones sin registrar

- **Paso a GitHub con CI en cada PR.** La decisión del 2026-10-14 decía "Git local sin remoto" y el "CI verde" era
  correr `make` en local. Hoy el repo está en GitHub, `.github/workflows/ci.yml` corre en cada PR y los cambios entran por
  PR (#1 a #4). No hay una entrada que registre el cambio.
- **Renombre de una skill de terceros** (#4): `svar-react`, que se instala con `npx skills add`, quedó como
  `gantt-chart-svar-react`. Está en AGENTS §14.1 pero no tiene entrada en `decisiones.md`. Falta definir el procedimiento
  de upgrade de SVAR (§8.5) con el nombre nuevo. No está verificado qué hace `npx skills add` con una skill renombrada.

## Pendientes y deuda

- **Capturas desactualizadas:** las 10 de `.github/assets/` son del 2026-10-14. No muestran los colores por responsable
  ni los botones Deshacer y Rehacer, y la UI cambió el 2026-10-17. Las hay que regenerar a mano.
- **Realtime del proyecto:** falta el `Tag` "Sin conexión" y el resaltado de la fila que cambió otra persona (spec §11).
- **Avance de una fase:** la regla de cálculo está sin definir.
- **Días corridos fuera de `/core`:** `dragPatch`, `addTask` y la columna de duración de la Lista. Es para v2, con días
  hábiles.
- **Upstream:** queda reportar el bug de los editores `datepicker` y `richselect` de react-grid 2.7.6 (E-16).
- **`TODO` / `FIXME` en el código:** ninguno.

## Backlog v2

[`v2-backlog.md`](v2-backlog.md) tiene 9 ítems, los de AGENTS §5. En esta corrida no se agregó ninguno.

## Avisos

- `skills-lock.json` declara `gantt-chart-svar-react` con el `computedHash` previo al renombre, aunque el `name` de su
  `SKILL.md` cambió. No pude verificar si el instalador lo va a dar por modificado.
- Los subagentes de `.claude/agents/` solo se cargan en una sesión que arranca con el repo ya actualizado. Esta primera
  corrida los emuló con sus mismas definiciones.
