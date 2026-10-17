# AGENTS.md — Gantt PM (herramienta interna de equipo)

Instrucciones para cualquier agente de código (Claude Code, OpenCode, Cursor, etc.) que trabaje en este repo. Este proyecto se construye con vibecoding: este archivo es la memoria permanente de las decisiones. **Leelo completo al empezar cada sesión** y seguilo aunque un pedido puntual no lo mencione.

## 1. Contexto

App interna de gestión de proyectos estilo TeamGantt base, para un equipo de trabajo. No es un SaaS: sin multi-tenant ni billing.

- Usuarios con login, rol `admin` o `member`.
- Proyectos con miembros. Todos los miembros ven el Gantt completo y pueden editar cualquier tarea.
- Gantt, vista de lista, "Mis tareas" e historial de cambios con revertir.
- Dependencias finish-to-start con cascada automática de fechas.
- Realtime entre usuarios.

## 2. Principios de arquitectura

1. **Negocio en el cliente.** Las reglas de cómo funcionan proyectos y tareas (cascada, ciclos, fases, changesets, revertir, conflictos) viven en `/core`, en TypeScript puro, y corren en el navegador.
2. **PocketBase como plataforma.** Todo lo que es infraestructura (auth, permisos, realtime, archivos, mail, backups, rate limiting, logs) lo resuelve PocketBase con sus features nativas. No se reimplementa en el cliente ni en servicios aparte.
3. **SVAR se consume, nunca se modifica.** Se envuelve y se extiende por su API pública (sección 8).
4. **UI desacoplada de la librería.** Las pantallas usan nuestro design system (`/src/ui`), nunca SVAR Core directo (sección 9).
5. **Autocontenido y dockerizado.** Todo lo necesario para correr, testear y deployar está en el repo. Sin servicios externos obligatorios.
6. **Todo se testea automáticamente.** Ninguna fase ni cambio se da por terminado con tests faltantes o en rojo.

## 3. Mapa de decisión: ¿dónde va esto?

Antes de escribir código, ubicá el pedido en esta tabla. Si no encaja en ninguna fila, detenete y preguntá.

| Si el pedido es… | Va en… | Ejemplos |
|---|---|---|
| Una regla de cómo se comportan tareas, fechas, dependencias o el historial | `/core/domain` (TS puro, tests primero) | cascada, ciclos, recálculo de fases, revertir, días hábiles |
| Cómo se cargan, guardan o sincronizan datos | `/core/sync` + transport en `/src/pb` | batch, concurrencia, eventos realtime |
| Quién puede ver o hacer qué | API rules en una migración de `/pb_migrations` | permisos por proyecto, log append-only |
| Estructura de datos | Migración en `/pb_migrations` | colección, campo, índice, view collection |
| Infraestructura que PocketBase ya trae | Configuración de PocketBase vía migración + variables de entorno | mail, backups, rate limiting, archivos, OAuth |
| Infraestructura que PocketBase no puede expresar con configuración ni rules | `pb_hooks`, **solo con aprobación explícita** (ver 6.3) | en v1 solo `settings_from_env.pb.js` (aprobado 2026-10-14) |
| Algo visual o de interacción del Gantt o la grilla | `/src/gantt`, siguiendo la escalera de extensión (8.2) | templates de barra, interceptar drag |
| Un control o componente de UI genérico | `/src/ui` | botón, selector de usuario, modal |
| Una pantalla | `/src/features`, usando solo `/src/ui`, `/src/gantt`, `/src/store` y `/core` | proyecto, mis tareas, historial |
| Estructura general de la app | `/src/layout` | header, sidebar |
| Navegación o estado en la URL | `/src/routes` (TanStack Router, search params con Zod) | `?view=gantt` |
| Mantener la documentación al día con el código | `/gantt-chart-docs-sync` (sección 17); a mano solo lo que el sincronizador no toca | README, docs técnicas, `docs/estado.md` |
| Dejar GitHub y el checkout local en un main limpio (PRs, ramas, worktrees) | `scripts/repo-cleanup.mjs` + `/gantt-chart-repo-cleanup` (sección 18) | mergear PRs listos, borrar ramas mergeadas |
| Algo de la lista de v2 (sección 5) | **No se implementa.** Avisar y dejarlo anotado en `docs/v2-backlog.md` | OAuth, stats por proyecto |

Reglas de desempate:
- **Primero lo nativo.** Si PocketBase o SVAR (MIT) ya lo hacen, se usa eso antes que escribir código.
- **Si es negocio, no va en el servidor**, aunque sea "más fácil" en un hook.
- **Si es infraestructura, no va en el cliente**, aunque sea "más rápido" en React.

## 4. Stack

- React 19 + Vite + TypeScript estricto. SPA pura: sin SSR, sin Next.js, sin framework mode.
- pnpm, Node 22+.
- TanStack Router (search params tipados y validados con Zod).
- Zustand como store único del cliente.
- SVAR Gantt + SVAR DataGrid, **edición open source (MIT) únicamente**.
- SVAR Core (controles, modales, tabs, sidebar, Menu, Toolbar) para el resto de la UI, **siempre a través de `/src/ui`**.
- CSS propio (grid/flex + CSS variables) para el layout. Sin Tailwind ni shadcn.
- PocketBase (versión fija) como backend. El frontend compilado se sirve desde `pb_public`.
- Vitest (unit, componentes, browser mode para SVAR), integración contra PocketBase real efímero, Playwright e2e.
- Docker multi-stage + Docker Compose (dev, test, prod). `Makefile` como punto de entrada único.
- Mailpit en desarrollo y test para capturar mails.

No agregar dependencias fuera de esta lista sin preguntar, salvo utilidades de desarrollo triviales (tipos, linters).

Dependencias adicionales aprobadas (2026-10-14):
- Runtime: `zod`, `@fontsource-variable/inter` (fuente self-hosted), `@svar-ui/react-menu`, `@svar-ui/react-toolbar` y `@svar-ui/core-locales` (del mismo set que `@svar-ui/react-gantt`).
- Desarrollo: `@tanstack/router-plugin` (routing por archivos), `@vitest/browser-playwright`, `@vitest/coverage-v8`, `playwright`, `@playwright/test`, `@testing-library/react`, `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `globals`, `@types/*`.
- TypeScript fijado en `~6.0.x`: TS 7 no es compatible con typescript-eslint.

## 5. Alcance: v1 y v2

### v1 (se implementa)

Todo lo funcional de la sección 1, más esta infraestructura de PocketBase:
- Schema, API rules, índices y settings **como migraciones**.
- Configuración por variables de entorno (URL pública, SMTP, superuser inicial).
- **Backups automáticos** programados con retención.
- **Rate limiting** activado (especialmente en login y reset de contraseña).
- **Reset de contraseña por mail**, con las plantillas nativas de PocketBase personalizadas con el nombre de la app.
- **Avatares** de usuario con thumbnails nativos.
- **Alta de usuarios por el admin**: el admin crea el usuario y dispara un reset de contraseña; ese mail funciona como invitación. Sin hooks.
- Concurrencia optimista con campo `version` + API rules (ver 6.2).
- **Un solo `pb_hook`**: `settings_from_env.pb.js` (ver 6.3). Además, el fallback de concurrencia de 6.3 si hiciera falta.

### v2 (NO se implementa todavía)

- View collections para estadísticas por proyecto.
- Invitaciones y mails de bienvenida con hooks.
- Verificación de email.
- OAuth (Google u otros).
- MFA / OTP.
- Días hábiles y feriados.
- Notificaciones (mail o in-app).
- Comentarios y adjuntos en tareas.
- Dependencias que no sean finish-to-start, y lag.

### Regla para v2

**No implementar nada de v2, pero no tomar decisiones que lo bloqueen.** Ejemplos:
- `calendar.ts` expone una interfaz donde se pueda enchufar un calendario de días hábiles sin tocar `propagate`.
- El tipo de link es un campo `select`, aunque hoy tenga un solo valor.
- La configuración de auth se lee de variables de entorno, así OAuth se activa sin cambiar código de la app.
- Si un pedido de vibecoding cae en v2, se avisa y se anota en `docs/v2-backlog.md` en lugar de implementarlo.

## 6. PocketBase

### 6.1 Reglas generales

- **Todo** se define en migraciones JS en `/pb_migrations`: colecciones, campos, índices, API rules y settings. Nada configurado a mano en el admin UI. Si alguien lo cambió a mano, se pasa a migración.
- Las migraciones son inmutables una vez commiteadas: un cambio es una migración nueva.
- Secretos y configuración por entorno vía variables. Nunca hardcodeados. `.env.example` documenta todas.
- Verificar siempre las APIs contra la documentación de la versión instalada: PocketBase sigue en 0.x y cambia entre versiones.
- Borrado lógico (`deleted = true`) para tareas y links. Delete físico deshabilitado por API rules.
- El log de changesets es append-only, forzado por API rules (update y delete en null).

### 6.2 Permisos y concurrencia

- Las API rules son la capa de seguridad. La lógica corre en el cliente, pero quién ve y edita qué lo decide el servidor.
- Concurrencia optimista: cada update manda `version = versión_leída + 1` y la update rule exige `@request.body.version > version`. Todas las escrituras de una acción viajan en un **batch atómico** junto con su changeset.

### 6.3 Hooks

- En v1, **un solo hook**: `pb_hooks/settings_from_env.pb.js` (aprobado por el humano el 2026-10-14).
  - Motivo: PocketBase aplica los settings de una migración una sola vez, y no hay forma nativa de releer el entorno en cada arranque.
  - Qué hace: en `onBootstrap` re-aplica los settings que vienen de variables de entorno (URL, SMTP, remitente, rate limits, backups, batch, trusted proxy).
  - La migración de settings los aplica igual en el primer arranque. El hook es pura infraestructura, sin lógica de negocio.
- Excepción preaprobada: si las API rules no pueden expresar la comparación de `version`, un hook mínimo que haga solo eso.
- Cualquier otro hook requiere aprobación explícita del humano, y nunca puede contener lógica de negocio de `/core`.

## 7. Estructura

```
/core                 TS puro. No importa React, SVAR ni el SDK de PocketBase.
  /domain             calendar, propagate, cycles, summaries, changesets, revert, conflicts
  /sync               sync engine (recibe un Transport inyectado)
/src
  /pb                 cliente PocketBase + Transport
  /store              Zustand
  /gantt              adapter de SVAR Gantt + Grid (único lugar que los importa)
  /ui                 design system propio (único lugar que importa SVAR Core)
  /layout             shell de la app
  /features           pantallas
  /routes             TanStack Router
/pb_migrations        schema, rules y settings versionados
/pb_hooks             solo settings_from_env.pb.js (+ su módulo lib/settings_env.js) en v1 (ver 6.3)
/docker               Dockerfile, compose de dev/test/prod
/scripts              seed y utilidades (incluye docs-check.mjs, docs-sync-needed.sh y docs-sync-gate.sh, ver 17, y repo-cleanup.mjs, ver 18)
/tests
  /core               unit de dominio y sync
  /scripts            tests de los scripts de /scripts
  /ui                 tests de componentes
  /svar-contract      contrato contra SVAR (browser mode)
  /integration        contra PocketBase real efímero (rules, concurrencia, backups, mail)
  /e2e                Playwright contra la imagen de producción
/docs                 decisiones, v2-backlog.md, estado.md (generado, ver 17)
  /ai/svar            context packs de SVAR (fallback offline)
/.claude/skills       skills gantt-chart-svar-react (commiteada), gantt-chart-docs-sync (ver 17) y gantt-chart-repo-cleanup (ver 18)
/.claude/agents       subagentes de gantt-chart-docs-sync
.mcp.json             MCP servers del proyecto: context7 y svar-mcp
EXTENSIONS.md         registro de extensiones sobre SVAR
SVAR_SURFACE.md       superficie de SVAR que usamos
Makefile              punto de entrada único
```

## 8. SVAR

### 8.1 Regla de oro

**SVAR se consume, nunca se modifica.** El paquete upstream tiene que poder actualizarse con un cambio de versión en `package.json`, sin merges ni reescrituras.

Prohibido, sin excepción:
- Editar archivos en `node_modules/@svar-ui/*`.
- Forkear, vendorear o copiar el código fuente de SVAR al repo.
  - Única excepción, aprobada el 2026-10-14: la fuente de íconos `wxi`. Es un asset (css + woff/woff2, MIT), no código, y SVAR no la publica en npm, sino que la carga de `cdn.svar.dev`.
  - Se vendorea en `src/ui/assets/wxi/` el set de `cdn.svar.dev` (CSS + woff2 + woff del mismo build), fijado por sha256. El repo `svar-widgets/wxi-font` está desactualizado. Los temas se usan con `fonts={false}`.
  - Está registrada en EXTENSIONS.md; se retira cuando SVAR la publique en npm.
- Copiar, descompilar, adaptar o "inspirarse línea por línea" en código de la **edición PRO**. Las features equivalentes a PRO se implementan desde cero (clean-room) en `/core`, a partir de la especificación funcional.
- Usar props, acciones o componentes que la documentación marque como PRO. Ante la duda, verificar. Si es PRO, no se usa.
- Importar `@svar-ui/*` fuera de `/src/gantt` (Gantt y grilla) y `/src/ui` (Core).

### 8.2 Escalera de extensión (quedarse en el escalón más bajo que alcance)

1. **Configuración por props** (`tasks`, `links`, `scales`, `columns`, `readonly`, `cellWidth`, etc.).
2. **API pública de eventos**: `api.on`, `api.intercept` (`return false` bloquea), `api.exec`, `api.getState`, `api.getReactiveState`, `api.getTask`, `api.detach`.
3. **Reemplazo por puntos previstos**: editor propio interceptando `show-editor`, celdas y columnas custom, templates de barra.
4. **Lógica propia en `/core`**: SVAR solo muestra el resultado. El adapter traduce `intercept` → `/core` → `exec`.
5. **CSS por variables** dentro de un contenedor `.gantt-host`. Clases internas no documentadas solo en `src/gantt/overrides.css` y registradas en EXTENSIONS.md.
6. **Último recurso: parche** con `pnpm patch`, mínimo, con test de contrato, registrado en EXTENSIONS.md con criterio de retiro e issue upstream. **Requiere aprobación del humano.**

Nunca saltar escalones por comodidad.

### 8.3 Patrón obligatorio: interceptar, delegar a /core, re-emitir

```ts
// src/gantt/handlers/cascade.ts
api.intercept("update-task", (ev) => {
  if (ev.__fromCore) return true;              // lo que emite /core pasa directo
  const result = core.propagate(store.getSnapshot(), { id: ev.id, fields: fromSvarTask(ev.task) }, ctx);
  if (!result.ok) { notify.error(result.error); return false; }
  sync.commit(result.changeset);               // batch atómico + log
  for (const t of result.updated.tasks) {        // updated = { tasks, links }
    api.exec("update-task", { id: t.id, task: toSvarTask(t), __fromCore: true });
  }
  return false;                                // la acción original la reemplazamos
});
```

- La decisión de negocio la toma `/core`, nunca el handler.
- Las conversiones SVAR ↔ dominio viven solo en `src/gantt/mapping.ts`.
- Un archivo por handler en `src/gantt/handlers/`, registrados en un único `registerHandlers(api)`.

### 8.4 Registro y superficie

- **EXTENSIONS.md**: cada extensión (escalones 3 a 6) con escalón, qué reemplaza, puntos de SVAR que toca, archivos, tests y **criterio de retiro**. Sin entrada, no se mergea.
- **SVAR_SURFACE.md**: todo lo que usamos de SVAR (props, acciones con payload, métodos, componentes, CSS variables). Se actualiza en el mismo cambio que agrega un uso.

### 8.5 Versiones y upgrade

- Versiones **exactas** de todos los `@svar-ui/*`. Sin upgrades automáticos.
- Los paquetes SVAR no comparten número de versión. Cada `@svar-ui/*` que declaramos se fija en la versión exacta que declara como dependencia `@svar-ui/react-gantt`; así queda una sola copia de cada paquete.
  - Hoy: react-gantt 2.8.1 → react-grid 2.7.6, react-core 2.6.1, react-menu 2.6.1, react-toolbar 2.6.1, core-locales 2.6.1.
  - Nunca instalar un `@svar-ui/*` en una versión distinta de la que declara react-gantt.
- Upgrade en un cambio dedicado: leer changelog → contrastar con SVAR_SURFACE.md → revisar EXTENSIONS.md (**si la versión gratis ahora trae algo que construimos, evaluar retirar lo nuestro**) → verificar parches → `make test` completo → actualizar ambos registros.

### 8.6 Documentación: no adivinar

Cualquier uso de SVAR se verifica según la sección 14 (skill `gantt-chart-svar-react` + MCP `svar-mcp` + tipos instalados). Si no está documentado, no existe para nosotros. La doc mezcla MIT y PRO: confirmar siempre la edición.

## 9. Capa /src/ui: preparada para migrar

La UI general usa SVAR Core, pero **está planeado evaluar una migración a antd** manteniendo SVAR solo para Gantt y grilla. Esta capa existe para que esa migración consista en reescribir `/src/ui` y nada más.

- Cada componente es un wrapper fino con **nuestra propia API**, en términos del dominio.
- Tipos, eventos y nombres de SVAR Core no salen de `/src/ui`. Una pantalla no debe poder saber qué librería hay abajo.
- Sin props de escape (`...rest` hacia SVAR, `svarProps`, `className` sobre internals). Si falta algo, se agrega a nuestra API.
- `/features` y `/layout` solo usan **nuestras** CSS variables (`--app-*`), definidas en `src/ui/theme.css`, que las mapea a las variables de SVAR.
- Lo que el Gantt muestre fuera de barras y grilla (editor, menú contextual, toolbar) se arma con `/src/ui`.
- `src/ui/README.md` lista cada componente con su API: es el inventario a reimplementar en una migración.

## 10. Reglas de /core

- TypeScript puro, sin dependencias de UI, SVAR ni PocketBase.
- Funciones puras siempre que sea posible.
- Tests primero, después la implementación.
- Fechas date-only (`"YYYY-MM-DD"`). Toda la aritmética pasa por `calendar.ts`. Nada de `new Date()` suelto en el dominio.
- Cascada: solo empuja hacia adelante; la sucesora arranca después de la *última* predecesora; conserva su duración; los ciclos se rechazan al crear el link; las summary se recalculan como min/max de sus hijas después de propagar.
- Toda acción del usuario produce exactamente un changeset con todos sus cambios. Revertir crea un changeset nuevo; nunca modifica el original.

## 11. Testing

| Capa | Herramienta | Qué cubre |
|---|---|---|
| Dominio y sync | Vitest | `/core` completo. Cobertura mínima 90% de líneas y ramas en `/core/domain`. Corre con TZ forzada a una zona con horario de verano. |
| Componentes | Vitest browser mode + Testing Library | Cada componente de `/src/ui` con su API pública. Corre en Chromium real, no en jsdom. |
| Contrato SVAR | Vitest browser mode | Cada acción interceptada y cada método usado de SVAR. |
| Integración | Vitest + PocketBase real efímero | Matriz de permisos completa (admin / miembro / no miembro / anónimo × colección × operación), concurrencia con `version`, atomicidad del batch, log append-only, reset de contraseña vía Mailpit, settings aplicados por migración. |
| E2E | Playwright contra la imagen Docker de producción | Flujos completos, realtime con dos navegadores, revertir. |

- Cada cambio llega con sus tests. Un bug arreglado llega con un test que lo reproduce.
- Nunca borrar ni debilitar un test para que pase. Si un test está mal, se explica por qué y se corrige.
- `make test` corre todo dentro de Docker y es lo mismo que corre CI.

## 12. Docker y autocontención

- Una sola imagen de producción: PocketBase (versión fija, checksum verificado) + migraciones + `pb_hooks` + frontend compilado en `pb_public`. Usuario no root, healthcheck en `/api/health`, datos en volumen.
- Compose de **dev** (PocketBase + Vite con hot reload + Mailpit), **test** (PocketBase efímero + Mailpit + runner) y **prod** (solo la imagen + volumen).
- Nada se descarga en runtime: fuentes, íconos y assets van dentro de la imagen.
  - Los temas SVAR se usan con `fonts={false}` y con `--wx-font-family` sobrescrita; si no, SVAR pide fuentes e íconos a `cdn.svar.dev`.
  - Los íconos `wxi` se vendorean (ver 8.1).
- Todo comando de uso diario es un target del `Makefile`. Si agregás un flujo, agregás su target y lo documentás en el README.

## 13. Forma de trabajo (vibecoding)

- Cambios chicos y verificables. Si un pedido es grande, partirlo y decir cómo.
- Antes de codear un pedido nuevo, ubicarlo en el mapa de decisión (sección 3) y decir dónde va.
- Antes de usar cualquier librería, consultar su documentación según la sección 14 (Context7 / SVAR). Nunca de memoria.
- Después de cada cambio: `make test` (o al menos los tests de las capas tocadas), y commit con mensaje descriptivo.
- Si un pedido contradice este archivo, **no lo ejecutes en silencio**: señalá la contradicción y proponé cómo resolverla. Si el humano confirma un cambio de criterio, actualizá este archivo en el mismo cambio.
- Si tomás una decisión de diseño no cubierta acá, anotala en `docs/decisiones.md` con fecha y motivo.
- **Comandos de Claude propios** (skills y slash commands): siempre de **proyecto**, en `.claude/skills/<nombre>/` (o `.claude/commands/`), commiteados, y con el prefijo **`gantt-chart-`** en el nombre (por ejemplo `/gantt-chart-docs-sync`). Así se distinguen de los comandos personales y de los de plugins.
- Detenerse y preguntar ante: algo irreversible (migraciones destructivas, borrado de datos), un hook, un parche a SVAR, algo PRO, o una dependencia nueva.

## 14. Documentación y herramientas AI: nunca de memoria

Las librerías de este proyecto cambian rápido (PocketBase 0.x, TanStack, Vite, React 19, SVAR). **Está prohibido escribir código contra una API "de memoria".** Antes de usar cualquier API externa, se consulta la documentación de la **versión instalada**.

### 14.1 Herramientas instaladas en el proyecto

Versionadas en el repo, para que cualquier sesión las tenga:

- **`.mcp.json`** (scope de proyecto) con dos MCP servers:
  - `context7` → `https://mcp.context7.com/mcp` (HTTP): documentación versionada de cualquier librería.
  - `svar-mcp` → `https://docs.svar.dev/mcp` (HTTP): documentación oficial y actualizada de SVAR.
- **Skill `gantt-chart-svar-react`**, instalada con `npx skills add svar-widgets/skills --skill svar-react` y renombrada en el repo (prefijo `gantt-chart-` para distinguirla de las globales). Se activa sola cuando la tarea toca SVAR; para forzarla, empezar el pedido con `/gantt-chart-svar-react`.
- **Context packs de SVAR** (fallback offline) en `docs/ai/svar/`: `svar-react-gantt.md`, `svar-react-grid.md` y `svar-react-core.md`, descargados de https://docs.svar.dev/skills/guides/. Se refrescan en cada upgrade de SVAR.

### 14.2 Qué fuente usar

| Para… | Fuente principal | Confirmar con |
|---|---|---|
| SVAR (Gantt, Grid, Core, Menu, Toolbar) | Skill `gantt-chart-svar-react` + MCP `svar-mcp` | Tipos instalados en `node_modules/@svar-ui/*` |
| PocketBase (migraciones JS, API rules, settings, SDK JS, batch, realtime) | **Context7** | Docs oficiales de pocketbase.io de la versión fijada |
| React, Vite, TanStack Router, Zustand, Zod, Vitest, Playwright, Testing Library | **Context7** | Tipos instalados |
| Docker, Compose, GitHub Actions | **Context7** | Docs oficiales |

### 14.3 Uso intensivo de Context7

- **Antes de escribir o modificar código que use una librería, consultar Context7.** No solo cuando hay dudas: siempre que se use una API que no se haya verificado en la misma sesión.
- Flujo: leer la versión en `package.json` (o la versión fijada de PocketBase en el Dockerfile) → `resolve-library-id` → `query-docs` con la versión cuando Context7 la ofrezca → escribir el código.
- Si Context7 devuelve documentación de otra versión, decirlo explícitamente y confirmar contra los tipos instalados o la doc oficial de esa versión.
- Al agregar o actualizar una dependencia, consultar Context7 sobre cambios incompatibles de esa versión antes de tocar código.
- Al corregir un error de tipos o de runtime relacionado con una librería, consultar Context7 **antes** de intentar arreglarlo a prueba y error.

### 14.4 Desfase entre documentación y versión fijada

El MCP de SVAR, la skill y Context7 tienden a mostrar la **última** versión, pero en este proyecto las versiones están fijadas. Si la documentación describe algo que no está en la versión instalada:
- **Los tipos instalados (`.d.ts`) y el código de `node_modules` son la verdad** para la versión que usamos.
- No usar features de una versión más nueva. Si una feature nueva sirve, se propone como upgrade (procedimiento de 8.5), no se usa a medias.

### 14.5 Si las herramientas no están disponibles

Si el MCP de Context7 o el de SVAR no responden en una sesión, avisar al humano y usar los context packs de `docs/ai/` y los tipos instalados. No seguir de memoria en silencio.

## 15. Definición de terminado

- [ ] El cambio está en el lugar que indica el mapa de decisión.
- [ ] No implementa nada de v2 ni bloquea v2.
- [ ] No importa `@svar-ui/*` fuera de `/src/gantt` y `/src/ui`.
- [ ] `/features` y `/layout` solo usan componentes de `/src/ui` y variables `--app-*`.
- [ ] Usa el escalón más bajo posible de la escalera y no usa nada PRO.
- [ ] La lógica de negocio está en `/core` con tests.
- [ ] Si toca schema, permisos o settings: migración nueva y matriz de permisos actualizada.
- [ ] Si agrega uso de SVAR: SVAR_SURFACE.md actualizado y test de contrato agregado.
- [ ] Si es una extensión: entrada en EXTENSIONS.md con criterio de retiro.
- [ ] Toda API externa usada se verificó con Context7, el MCP o la skill de SVAR contra la versión instalada.
- [ ] `make test` pasa completo dentro de Docker.

## 16. Orquestación con subagentes

Cuando un agente trabaja como orquestador y delega en subagentes, sigue estas reglas.

### 16.1 Modelo según el tipo de trabajo

| Tipo de trabajo | Modelo | Ejemplos |
|---|---|---|
| Diseño y lógica crítica: definir contratos, resolver ambigüedad, código donde un error es caro y difícil de detectar | El más capaz (hoy **Opus**) | dominio de `/core`, sync engine, API rules y concurrencia, handlers del adapter SVAR, QA final |
| **Todo diseño gráfico y de UI/UX, completo: diseño e implementación** | El más capaz (hoy **Opus**) | `docs/ui-ux.md`, `src/ui/theme.css` y todo `/src/ui`, `/src/layout`, todas las pantallas de `/src/features`, vistas del Gantt y la lista, template de barra, toolbar, menú contextual, TaskDrawer, íconos, microcopy, locale en español, revisión visual con capturas |
| Trabajo manual **no visual**: implementar sobre un contrato ya definido, configurar, escribir tests a partir de una especificación, documentar | Intermedio (hoy **Sonnet**) | scaffolding, Docker, Makefile, CI, seed, tests de integración a partir de la spec, e2e, README |
| Investigar con criterio: comparar versiones, leer documentación y código fuente para responder una duda de API | Agente de exploración con **Sonnet** | qué hace una API en la versión fijada, gotchas de una librería |
| Mecánico, de solo lectura y verificable: ubicar, listar, correr comandos y resumir su salida, chequear consistencia con reglas fijas | El más rápido (hoy **Haiku**) | ver la tabla de 16.3 |

- **Haiku no escribe código, tests ni documentación del repo**, y no toma decisiones. Reporta hechos (qué falla, qué falta, dónde está) con archivo:línea, y otro agente actúa sobre eso.
  - Única escritura permitida: refrescar archivos que se copian tal cual desde una fuente fija, como los context packs de `docs/ai/svar/` en un upgrade.
- Para código y documentación del repo, el modelo mínimo es Sonnet.
- **Ante la duda entre Sonnet y Opus para lo no visual, Sonnet.** Si un subagente Sonnet encuentra una decisión de diseño no cubierta por el contrato, no la resuelve: se detiene y se la devuelve al orquestador.
- **Una fase que mezcla los dos tipos se parte.** Opus hace el contrato y la parte crítica; Sonnet implementa el resto sobre ese contrato.
  - Cuando un test verifica algo crítico (por ejemplo la matriz de permisos), conviene que lo escriba un subagente distinto del que escribió el código, y a partir de la especificación, no del código.
- **Diseño gráfico y UI/UX: Opus de punta a punta.** Es donde más rinde el modelo más capaz.
  - **Diseña:** escribe y mantiene `docs/ui-ux.md` con lo siguiente:
    - tokens de color, tipografía y espaciado, en claro y oscuro;
    - layout y navegación;
    - por cada pantalla: estructura, jerarquía, acciones, estados (vacío, carga, error, sin permiso) y feedback;
    - comportamiento responsive;
    - accesibilidad;
    - microcopy en español.
  - **Implementa:** todo código visual o de interacción (`/src/ui`, `/src/layout`, `/src/features`, las vistas, templates y estilos de `/src/gantt`) con sus tests de componente.
  - **Sonnet no escribe código visual.** Si una tarea manual de Sonnet toca algo visible para el usuario, esa parte pasa a Opus.
  - Toda fase que entrega UI cierra con una **revisión visual** con capturas en el navegador (claro y oscuro, escritorio y ancho angosto). Lo que la revisión marca se corrige antes de cerrar la fase.

### 16.2 Cómo se delega

- **Prompt autocontenido**, con:
  - qué leer: AGENTS.md y la sección del plan;
  - qué directorios le pertenecen;
  - el criterio de terminado;
  - el formato de salida: hecho / decisiones / desvíos / verificación / riesgos.
- **Pasar lo ya verificado** (versiones, APIs, gotchas), así el subagente no re-investiga. Igual confirma con Context7, la skill de SVAR o los tipos instalados cada API que use.
- **Directorios disjuntos.** Los archivos compartidos los edita solo el orquestador: `AGENTS.md`, `docs/decisiones.md`, `package.json` y el lockfile. Las dependencias se instalan antes de paralelizar.
- **Trabajo en paralelo en git worktrees aislados.** El orquestador mergea, verifica con `make` y commitea. Un subagente no commitea en `main`.
- **Las paradas de §13 aplican igual a los subagentes:** hook, parche, algo PRO, dependencia nueva, contradicción. Devuelven el control en vez de improvisar.
- **La QA final la hace siempre un subagente que no escribió el código.**

### 16.3 Cuándo usar Haiku

Haiku rinde donde la tarea es mecánica, de solo lectura y tiene una respuesta verificable: ahorra contexto y costo al orquestador sin riesgo sobre el código.

| Tarea | Por qué Haiku | Qué devuelve |
|---|---|---|
| **Triage de tests:** correr `make test` (o una capa) y resumir | Las salidas son largas y el orquestador solo necesita lo que falló | Solo los tests rojos, con archivo:línea, el error y las primeras líneas del stack. Nada de lo que pasó |
| **Chequeo de registros antes de cada commit de fase** | Es comparar listas con grep | Discrepancias entre: imports de `@svar-ui/*` y `SVAR_SURFACE.md`; componentes exportados de `/src/ui`, `src/ui/README.md` y `tests/ui`; variables de entorno usadas y `.env.example`; targets del `Makefile` y el README |
| **Parte mecánica de la QA final** (checklist §15) | Son greps con reglas fijas | `@svar-ui` fuera de `src/gantt` y `src/ui`; `--wx-` en `features`/`layout`; `new Date(` en `core/domain`; componentes sin test; extensiones sin criterio de retiro; `pb_hooks` fuera de lo aprobado |
| **Ubicar cosas en el repo** (Explore con Haiku) | Búsqueda simple | Rutas y líneas |
| **Refrescar context packs** de `docs/ai/svar/` en un upgrade de SVAR | Copia tal cual desde una URL fija | Los archivos descargados y su tamaño |
| **Verificar versiones** publicadas (`npm view`, releases de GitHub) | Lectura directa | Versión, fecha, checksum |

No usar Haiku para:
- interpretar por qué falla algo complejo;
- decidir entre alternativas;
- escribir o corregir código o tests;
- revisar UI/UX;
- nada de `/core`, permisos ni concurrencia.

Si el resumen de Haiku no alcanza para entender una falla, el orquestador mira la salida él mismo o se la pasa a Opus o Sonnet.

## 17. Documentación viva (`/gantt-chart-docs-sync`)

La documentación se mantiene al día sola. La skill `/gantt-chart-docs-sync` (`.claude/skills/gantt-chart-docs-sync/`) corre todas las noches
como tarea programada en la Mac del humano, y también se puede correr a mano.

- **Primero, si hace falta:** el subagente `docs-sync-precheck` (Haiku) corre `scripts/docs-sync-needed.sh`. Si desde la
  última sincronización no cambió ningún archivo fuera del allowlist, la corrida termina ahí: sin worktree, sin
  escritores y sin PR. Un cambio en un documento que el sincronizador no edita (`AGENTS.md`, `docs/decisiones.md`,
  `docs/plan-v1.md`) igual la hace correr.
- **Qué hace:** toma los commits y PRs mergeados desde la última sincronización (`docs/.sync-state.json`), corre
  `scripts/docs-check.mjs`, lanza en paralelo `docs-tech-writer` (Sonnet) y `docs-product-writer` (Opus), regenera
  `docs/estado.md` y pasa todo por `docs-verifier` (Opus, solo lectura, no escribió nada).
- **Qué puede tocar:** solo las rutas de `.claude/skills/gantt-chart-docs-sync/allowlist.txt`. El mapa de cada documento (fuente de
  verdad, dueño, idioma, tono) está en `.claude/skills/gantt-chart-docs-sync/references/doc-map.md`.
- **Qué no toca nunca:** `AGENTS.md`, `docs/decisiones.md`, `docs/plan-v1.md`, código, migraciones, hooks,
  `.env.example`, capturas. Si están desfasados, lo reporta como `needs-human`.
- **Cómo publica:** rama `docs-sync` y un único PR. `scripts/docs-sync-gate.sh` (determinístico) lo deja auto-mergear
  solo si el diff está dentro del allowlist, `docs-check` da verde, no hay `needs-human` y el CI pasa. Si no, el PR queda
  con la etiqueta `docs-sync:needs-human` y la noche siguiente se actualiza ese mismo PR.
- **`docs/estado.md`** es generado: no se edita a mano. Lo histórico sigue en `docs/plan-v1.md` y `docs/decisiones.md`.
- **Lo que sigue siendo del cambio que toca el código:** registrar decisiones en `docs/decisiones.md`, actualizar
  `SVAR_SURFACE.md` y `EXTENSIONS.md` (8.4) y los tests. El sincronizador es una red, no un reemplazo de la definición
  de terminado (sección 15).

## 18. Limpieza del repo (`/gantt-chart-repo-cleanup`)

Antes de empezar a trabajar, el repo tiene que estar en estado inicial: un `main` limpio con todo lo terminado ya
mergeado. Lo hace `scripts/repo-cleanup.mjs`, que corre cada noche antes de `/gantt-chart-docs-sync` (misma tarea
programada) y a mano con `make repo-clean` (dry-run; `ARGS="--apply"` aplica).

- **El script decide, el modelo no.** La skill lo corre leído de `origin/main` y reporta. Los criterios se cambian en el
  script, con tests en `tests/scripts/repo-cleanup.test.ts`.
- **Qué hace:** mergea los PRs listos, y borra las ramas remotas y locales y los worktrees de `.claude/worktrees/` ya
  mergeados. Pone `main` al día con fast-forward. El criterio exacto está en `docs/decisiones.md` (2026-10-17) y en
  `docs/operacion.md` §7.
- **Qué no hace nunca:** `push --force`, `worktree remove --force`, `stash`, cerrar PRs, tocar un worktree con cambios
  o commits sin mergear. Tampoco mergea el PR de `docs-sync`, que es de su gate (§17).
- **Para frenarlo:** etiqueta `cleanup:hold` o borrador en un PR; `git worktree lock` en un worktree.
- Lo que no puede resolver lo reporta como `HUMAN`. Un PR que se deja abierto a propósito tiene que llevar
  `cleanup:hold`, si no, aparece cada mañana.
