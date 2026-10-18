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
- **Git local sin remoto.** El "CI verde" se valida corriendo `make lint typecheck test` en local, que es exactamente lo que corre el workflow. (Después reemplazada: el repo pasó a GitHub con CI en cada PR; ver 2026-10-17, "Decisiones que faltaba registrar".)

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
- **Valores por defecto en `.env.example`.** Rate limits: API 300 cada 10 s, auth 10 cada 60 s, reset 3 cada 300 s (después subido a 10 cada 300 s; ver Fase 4). `BATCH_MAX_REQUESTS=200`, `BATCH_TIMEOUT=10`.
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

## 2026-10-14 — Fase 3 (UI base)

Spec completa en `docs/ui-ux.md`. API de componentes en `src/ui/README.md`.

- **Origen de la fuente de íconos `wxi`: el CDN de SVAR, no el repo `svar-widgets/wxi-font`.**
  - El repo tiene un solo commit (`5a6a81d`, 2023), con una fuente vieja de 88 íconos y otros codepoints. Le faltan `wxi-flag`, `wxi-link`, `wxi-triangles-out-h` y `wxi-menu-left`, que usa react-gantt 2.8.1.
  - Se vendoreó el set coherente de `cdn.svar.dev` (CSS + woff2 + woff del mismo build), fijado por sha256 (EXTENSIONS E-01).
  - AGENTS §8.1 se actualizó: "fijada por sha256".
- **Atributos de accesibilidad sobre el markup de SVAR Core** (EXTENSIONS E-02).
  - `useDomPatch` agrega lo que SVAR 2.6.1 no expone:
    - `type` en botones (dentro de un `<form>` todos enviaban);
    - `name`, `autocomplete`, `inputmode` y `aria-*` en inputs;
    - roles de pestañas y de menú;
    - teclado del menú.
  - Solo agrega atributos: no toca clases ni estructura. Tiene criterio de retiro.
  - Es menos invasivo que un parche (escalón 6) y se registró como extensión.
- **Tipos que faltan en los `.d.ts` de SVAR 2.6.1:** `context`, `children` como función en `Combo`/`MultiCombo` y `disabled` en las opciones del menú. `core-locales` tampoco trae tipos. Se resolvieron con declaraciones y casts acotados (EXTENSIONS E-04).
- **Tema.** `Willow`/`WillowDark` nativos con `fonts={false}`; cambiar de tema re-monta la UI. Las reglas de tema usan `html .wx-willow-theme`, así también alcanzan a los Portal.
- **Sesión al arrancar.** Se cierra solo ante 401/403/404. Con la red caída, 5xx o 429 se conserva el usuario guardado, para que un corte no desloguee. 502, 503 y 504 se tratan como "sin conexión".
- **Guards con `redirect({ ..., throw: true })`.** Es API documentada de TanStack Router y evita `throw redirect()`, que choca con la regla `only-throw-error` de ESLint.
- **Convención ruta → pantalla.**
  - El schema Zod de cada pantalla vive en `src/features/<x>/search.ts`.
  - La pantalla recibe los path params, `search` y `onSearchChange(patch, {replace?})` (`ScreenProps<S>` de `src/features/screen.ts`).
  - Las features no importan `src/routes`.
- **`Select` de SVAR solo toma `value` al montar.** El wrapper lo re-monta cuando el valor cambia desde afuera.
- **Verificación a mano en el punto de integración** (`make dev` + seed + navegador):
  - login y logout;
  - reset completo vía Mailpit, con el mail en español y el link al frontend;
  - avatar con thumbs `40x40` y `100x100`;
  - el guard de admin, que a un member le muestra "No tenés acceso";
  - claro y oscuro, en escritorio y en celular.

## 2026-10-14 — Fase 4 (sync y capa de datos)

Contrato en `core/sync/README.md`. API de los stores en `src/store/README.md`.

- **Versiones optimistas.** Al aplicar, cada entidad queda en el store con `version + 1`. Una acción encolada sobre la misma entidad manda `+2`.
- **Un solo commit en vuelo.**
  - Cada acción se calcula en el momento sobre el estado más reciente, incluido lo optimista.
  - Si un commit falla, se descartan todas las acciones encoladas detrás, porque se calcularon sobre un estado que no existió. Se deshacen de la más nueva a la más vieja y se avisa una sola vez.
  - Si el error es `version-conflict`, además se recargan las entidades afectadas.
- **Rollback por identidad.** Solo se restaura una entidad si en el store sigue el objeto que puso lo optimista; si llegó algo más nuevo por realtime, se respeta.
- **Realtime.**
  - Un evento de task o link se aplica solo si su `version` es mayor que la local. Eso también ordena los eventos de un batch, que PocketBase 0.40.5 despacha sin orden garantizado.
  - El eco de un changeset propio se ignora por id.
- **Carga sin huecos.** El engine se suscribe antes de cargar y aplica al final los eventos que llegaron durante la carga. Al reconectar, recarga.
- **`dispose`.** Cierra las suscripciones, pero los commits encolados se terminan de mandar: cerrar justo después de editar no pierde el cambio.
- **Proyectos y usuarios se escriben con create/update directo, no por batch.** No tienen `version` ni dependen de la transacción. La regla "todo por batch" aplica a tasks, links y changesets.
- **`EventSource` en los tests de integración.** El proyecto `integration` de Vitest corre con `--experimental-eventsource` (Node 22.3+), sin dependencias nuevas.
- **Rate limit de reset: 10 cada 5 minutos por IP** (antes 3). Cada alta de usuario dispara un reset como invitación. Con 3, un admin que invitaba a un cuarto usuario dentro de esos 5 minutos lo creaba sin mandarle el mail (`invitationSent: false`). La pantalla de admin ofrece "Reenviar invitación".
- **Riesgo conocido.** Un 404 en un update puede venir de que al usuario lo sacaron del proyecto mientras editaba, no de un conflicto. Se trata igual que un conflicto: la recarga no trae nada. Es raro y no tiene consecuencias de seguridad.

## 2026-10-14 — Fases 6a y 6c (pantallas)

El detalle de UX de cada pantalla está en `docs/ui-ux.md`: §6.5 Proyectos, §6.8 Historial, §6.9 Mis tareas y §6.10 Admin de usuarios. Lo que conviene tener a mano:

- **Proyectos.**
  - Editar (nombre y descripción) y Miembros son modales separados; el de alta sí incluye miembros.
  - Al crear un proyecto, se abre.
  - Archivar pide confirmación; desarchivar no.
- **Admin de usuarios.**
  - Uno mismo no puede quitarse el admin ni desactivarse desde la UI. Es solo una protección de la interfaz, porque las rules lo permiten; lo hace otro admin.
  - El cambio de rol y "Reenviar invitación" piden confirmación. La de reenviar avisa que PocketBase 0.40.5 ignora en silencio un segundo reset dentro de 2 minutos.
  - Si el alta no pudo mandar la invitación, el modal lo dice y ofrece reenviarla.
- **Avisos.** `NotificationsBridge`, montado una sola vez en el shell, muestra los avisos de `useNotifications` y los saca de la cola en el acto, así no se repiten al re-montar.
- **Revertir.**
  - Antes de confirmar, la pantalla corre `revert` de `/core` en seco: si no se puede o no cambia nada, muestra el motivo en vez de pedir confirmación.
  - Los conflictos se separan en lo que se pisa y lo que se conserva, porque el revert es por campos. Solo si algo se pisa aparece "Revertir igual" en rojo.
- **Historial.** Las reversiones enlazan a su original. "Revertido" se calcula desde la reversión vigente, así que una reversión revertida deja de contar.
- **Mis tareas.** Orden: vencidas, vencen hoy, el resto de las abiertas, y las completadas al final. Cada fila lleva un glifo con los colores del Gantt.
- **Bugs de `/src/ui` arreglados en la 6a**, con test de regresión:
  - el tono `danger` del menú no pintaba el texto;
  - el modal se desbordaba en celular;
  - `ConfirmAction` conservaba un error viejo.
- **Primera corrida de tests de UI en el host después de un merge.** Falla en masa porque Vite descubre dependencias nuevas y recarga; la segunda corrida pasa. En Docker no pasa. Se estabiliza con `optimizeDeps.include` antes de la QA.

## 2026-10-14 — Fase 5a (adapter de SVAR Gantt)

Contrato en `src/gantt/README.md`. Las extensiones E-05 a E-11 están en `EXTENSIONS.md`.

- **Patrón de AGENTS §8.3.** Cada handler despacha al store (que calcula con `/core` y persiste), re-emite `result.updated` con `__fromCore` y devuelve `false`.
  - Pasan sin persistir: lo marcado con `__fromCore`, los `update-task` internos de SVAR (`eventSource`) y el arrastre del avance en curso (`inProgress`).
  - `no-changes` no avisa.
- **Fases.** A una fase con hijas nunca se le mandan fechas. Si se le manda un `start` nuevo, SVAR mueve a todas sus hijas por su cuenta, incluso las que `/core` no movió.
  - En pantalla manda el min/max que deriva SVAR de las tareas que le dio `/core`: es la misma regla, y 9 tests de contrato lo verifican.
- **Si `/core` rechaza un arrastre, la barra vuelve a su lugar** (E-08). Sin esto, SVAR la deja donde se soltó.
- **Reflejo store → SVAR** (`bridge.ts`, E-07).
  - El bridge guarda, por id, el último objeto que le aplicó a SVAR. Compara por identidad, así no re-emite lo que el handler ya emitió.
  - Reconcilia los cambios `local` externos (toolbar, TaskDrawer), `remote`, `rollback` y `reload`.
  - También reconcilia las hijas y los links de cada tarea cambiada, para tolerar eventos realtime desordenados. Había un bug: un link que llegaba antes que su tarea no se dibujaba.
  - Un `load` re-inicializa SVAR sin re-montar: conserva la api, el scroll y las fases abiertas.
- **Ids.** `add-task` y `add-link` se crean con el id del dominio, nunca con el temporal de SVAR.
- **Arrastre de filas.** No se bloquea el cierre del arrastre (`move-task` con `inProgress: false`), porque SVAR limpia su estado en ese handler. En `api.on` se lee dónde quedó la fila y `/core` decide `{parent, sort}`. Si rechaza, la fila vuelve a su lugar (E-09).
- **Rechazos y bloqueos.**
  - Los links que no son fin → inicio (`s2s`, `e2e`, `s2e`) se rechazan con aviso, porque son v2.
  - Se bloquean `copy-task`, `update-link` y Ctrl+C / X / V (E-10).
- **Selección simple.** La de la URL se re-aplica después de cada re-inicialización de SVAR.
- **`locateTask`.** Está exportado y tipado en los `.d.ts` de react-gantt 2.8.1; se usa para el menú contextual y está registrado en SVAR_SURFACE.
- **`markers` está anulado en MIT** (`isCommunity()`): la línea de "Hoy" sale de `highlightDay` o de una capa propia.
- **`optimizeDeps.include` en `vitest.config.ts`.** Lista todos los paquetes que importa la app. Sin eso, en una primera corrida Vite re-optimiza dependencias a mitad de la suite y fallan tests en masa, o quedan dos copias de React. Al agregar un import de un paquete nuevo en `src/`, hay que sumarlo ahí.

## 2026-10-14 — Ajustes entre capas y documentación de operación

- **Changesets normalizados al leerlos.** `toChangesetEntry` (`src/pb/records.ts`) pasa `''` → `null` en `parent`/`assignee`, quita `version` y lleva las fechas a date-only. Así un changeset viejo o externo no da conflictos falsos. El seed ya guarda el formato correcto.
- **`useProject.errorCode`:** `not-found` | `forbidden` | `network` | `unknown`. PocketBase responde 404 tanto si el proyecto no existe como si no hay acceso, así que la UI los muestra igual.
- **Mis tareas muestra la fase** (padre directo) con `expand: 'project,parent'`.
- **Textos del dominio con « ».** Los textos de error (`src/pb/errors.ts`) y el aviso de conflicto del sync son exactamente los de `docs/ui-ux.md` §9.3.
- **Reset de stores al cerrar sesión.**
  - `resetDataStores()` se dispara cuando se va el usuario: logout, cierre en otra pestaña o cambio de cuenta. Se escucha en `authStore.onChange`.
  - Cierra el engine y el realtime.
  - Los commits encolados se terminan de mandar.
- **Operación** (`docs/operacion.md`).
  - El backup no incluye `PB_ENCRYPTION_KEY`: se restaura con la misma clave. Con otra clave o sin clave, PocketBase no arranca, sin dañar datos.
  - Rotar la clave no tiene comando nativo. El procedimiento verificado borra `_params.settings` y la fila de la migración de settings, para que la migración y el hook los regeneren.
  - `make restore BACKUP=x.zip` pide confirmación y guarda el estado actual antes de reemplazarlo.
  - El restore por API funcionó en el host, pero es experimental en PocketBase 0.40.5: el procedimiento documentado es el manual.
  - La retención del cron solo poda los backups automáticos.

## 2026-10-14 — Fase 5b (Gantt y Lista visual)

El detalle está en `src/gantt/README.md`, en `docs/ui-ux.md` §6.7 y §7, y en las entradas E-12 a E-17 de `EXTENSIONS.md`.

- **Zoom.**
  - **Semana** lleva una fila de días: 18 px por día, arriba "12–18 oct" y abajo "L M M J V S D". SVAR aplica `highlightTime` solo a las escalas por día y `markers` está anulado en MIT, así que sin esa fila no había forma documentada de sombrear fines de semana ni de dibujar la línea de hoy en el zoom por defecto.
  - **Mes** no tiene línea de hoy: se resalta el mes actual.
- **La grilla del Gantt tiene 4 columnas** (Nombre, Responsable, Inicio y Fin inclusivo), como pide la spec §7.1. Con 6 se comía el timeline. Duración y Avance están en la Lista y en `GANTT_COLUMNS_FULL`.
- **Las barras las dibuja nuestro template** (`TaskBar`): tarea de 24 px con avance y avatar, fase como corchete y hito como rombo.
  - La caja de SVAR queda transparente y sigue recibiendo el mouse (E-13).
  - La selección se lee de `getReactiveState().selected`, porque SVAR no marca la barra seleccionada (E-12).
- **La grilla se compacta según el ancho del contenedor**, no según la ventana.
- **Bug de react-grid 2.7.6.** Los editores `datepicker` y `richselect` llaman a `onApply` y a `onSave` en el mismo evento y la elección se descartaba sin guardar. Se resolvió con la acción pública `editor`, sin parches (E-16). Conviene reportarlo upstream.
- **Test intermitente de fases anidadas.** SVAR descarta un arrastre que cae más allá del ancho del timeline, y ese ancho se mide con un `ResizeObserver` un cuadro después de montar. Los helpers de los tests ahora esperan dos cuadros (`layoutSettled`), sin cambiar ninguna aserción.
- **Avance de una fase.** `/core` no lo deriva en v1: el Gantt, la Lista y el TaskDrawer muestran el valor guardado y no dejan editarlo. La regla de cálculo queda pendiente para cuando se defina.
- **Locale.** Todas las claves de `gantt-locales` 2.8.1 y `grid-locales` 2.7.5 están en español, aplicadas con `LocaleTexts`, un `Locale` anidado en `/src/ui`. Un test compara las claves contra los `en.js` instalados.
## 2026-10-14 — Fase 6b (pantalla del proyecto y TaskDrawer)

El detalle de UX está en `docs/ui-ux.md` §6.6 y §6.6.1.

- **El drawer guarda con Guardar, no por campo.** Los campos de la tarea viajan en un solo `update-task` (un changeset, AGENTS §10), con Cancelar y "¿Descartar los cambios?" como pide la spec.
- **Las predecesoras se aplican al momento.** No hay una acción del dominio que combine `update-task` con `create-link` / `delete-link`, y juntarlas en Guardar produciría varios changesets para una sola acción. Cada alta o baja de predecesora es su propio cambio; /core la valida en el acto y su mensaje (ciclo, fase propia) aparece debajo del select. El select ofrece todas las tareas (salvo la propia y las ya vinculadas): se prefirió explicar el rechazo a esconder opciones sin decir por qué.
- **Regla de realtime en el drawer** (`src/features/project/taskDraft.ts`): cada campo muestra lo editado si el usuario lo tocó, o el valor vivo del store si no. Si otra persona cambia un campo que el usuario editó, se avisa y se ofrece "Usar sus valores". Al guardar se manda solo lo que difiere de la versión viva.
- **Fin antes del inicio se valida en el formulario** con el texto inclusivo de la spec ("El fin no puede ser anterior al inicio."). Es forma, no negocio: el mensaje de /core habla del fin exclusivo y confundiría con un fin igual al inicio. El resto de las reglas (fases con tareas, tipo, padre, ciclos) las decide /core y su mensaje va al campo.
- **Cambiar el inicio en el drawer corre el fin** (conserva la duración), igual que /core y el arrastre en el Gantt.
- **Celular:** se abre en Gantt, como dice la URL; no se fuerza la Lista para que un link compartido abra lo mismo en cualquier dispositivo.
- **Abrir y cerrar el proyecto** van en la pantalla (`open` al montar, `close` al desmontar). Volver del Historial lo re-abre.
- **Pendiente:** el indicador "Sin conexión" del realtime y el resaltado de la fila cambiada por otro necesitan el estado de la suscripción en el store (`docs/ui-ux.md` §11).
- **`tests/ui/app.test.tsx`** desmonta antes de restaurar los stores y usa los stores de datos reales sobre dependencias en memoria. Un `afterEach` verifica que ninguna pantalla haya llamado a `/api/`.

## 2026-10-14 — QA final y correcciones

- **Proyecto archivado de solo lectura en el servidor** (migración `1760400600_archived_readonly.js`).
  - Bloquea create y update de tasks y links, y create de changesets, para todos, incluido el admin.
  - Para editar, el admin primero desarchiva el proyecto.
- **Integridad mínima en las rules:** `source != target` en links y `parent != id` en tasks.
  - El resto de la integridad lo garantiza `/core`: fechas, ciclos, que el padre sea summary, que el responsable sea miembro. Hacerlo en el servidor duplicaría el dominio o pediría hooks. La tabla está en `docs/permisos.md`.
- **Producción no arranca con valores de ejemplo.**
  - `APP_ENV` (`production` por defecto, `development` o `test`): fuera de development, el entrypoint corta si `PB_ENCRYPTION_KEY` o `PB_SUPERUSER_PASSWORD` son los placeholders de `.env.example`, o si la contraseña tiene menos de 12 caracteres.
  - `make up`, `backup-now` y `restore` no crean `.env`: fallan si falta.
## 2026-10-14 — Correcciones de la QA final (revertir, fases, calendario, CSS)

- **Conflictos colaterales al revertir.** `detectConflicts` suma las entidades activas que no están en el changeset y que revertir borraría por arrastre (hijas y links agregados después a una tarea cuya creación se revierte), con `collateral: true`. Salen de un dry-run de `revert`, así nunca divergen de lo que revert hace. El Historial las muestra entre lo que se pisa, como "se borraría".
- **Redimensionar una fase con hijas se rechaza en /core por los dos bordes.** El pedido era hacerlo en el handler de `update-task`, pero eso ponía una regla de negocio en el adapter (AGENTS §8.3). /core interpreta `{ start: nuevo, end: el actual }` como redimensionar el inicio y lo rechaza con el mismo `invalid-dates` que el fin; el handler ya avisa y restaura la barra por el camino de siempre. En SVAR 2.8.1 MIT una `summary` no tiene bordes de resize (arrastrar el borde la mueve): la regla cubre cualquier otra vía que mande ese payload.
- **Calendario del store.** `useProject` expone `calendar` y `previewRevert` devuelve el dry-run (`result`). Fuera de /core, la aritmética de fechas que tiene que coincidir con el dominio usa ese calendario (drawer: conservar y contar la duración). Quedan con días corridos fijos, a revisar en v2: `dragPatch` y `addTask` en `src/gantt`, y la columna de duración de la Lista.

## 2026-10-16 — Colores del Gantt por responsable

El detalle de UX está en `docs/ui-ux.md` §7.6.

- **El color de cada persona sale de su posición en los miembros del proyecto, no de un hash del id.** Con un hash sobre 10 colores, dos de cuatro personas ya comparten color la mitad de las veces. Por posición no se repite hasta el miembro 11, y un miembro nuevo (va al final) no les cambia el color a los demás.
  - Contra: la misma persona puede tener otro color en otro proyecto. Se aceptó porque el color se lee en un proyecto a la vez, con la leyenda al lado.
- **Paleta propia de 10 colores (`PERSON_COLORS`) y no la de avatares.** La de avatares tiene pares casi iguales (azul / índigo, violeta / uva) que no sirven para distinguir barras. Es la misma en claro y oscuro: blanco ≥ 4.9:1 y ≥ 3:1 contra la superficie oscura.
- **El color vive en JS y no en tokens `--app-*`, igual que la paleta de avatares.** El mismo color pinta las iniciales del avatar, y el `Avatar` de SVAR solo acepta un hex. Con `var(--…)` el texto de las iniciales depende de un cálculo interno de SVAR que no está documentado.
  - En la barra va como variable CSS inline (`--gantt-owner`). Los grises de "sin asignar" y de las fases sí son tokens, porque cambian con el tema.
- **Las iniciales del avatar van en el color de la persona dentro del Gantt** (barra, columna Responsable, leyenda). Con el color propio del avatar, la barra de Mateo era naranja y su avatar azul, y no se entendía cuál era "su" color. Fuera del Gantt el avatar conserva su color de siempre.
- **El modo va en la URL (`color`, default `type`)**, como la vista y el zoom, así un link "mirá la carga de cada uno" abre igual. Llega al template por contexto (`GanttColorContext`): cambiar `taskTemplate` re-inicializaría SVAR.
- **Fases neutras en modo responsable.** Agrupan trabajo de varios y su violeta competía con los colores de las personas.
- **La leyenda cuenta tareas e hitos activos, terminados o no**, lo mismo que se ve pintado (lo eligió el humano). Las fases no cuentan. La regla está en `/core` (`countTasksByAssignee`). Un miembro sin tareas sigue en la leyenda con 0.
- **"Colores por tipo" es el esquema que ya existía** (tarea / fase / hito). Tipos nuevos (bug, reunión, etc.) serían un cambio de schema y de dominio; no se pidieron.

## 2026-10-17 — Deshacer y rehacer en el proyecto

El detalle de UX está en `docs/ui-ux.md` §4.5 y §6.6.

- **Deshacer = revertir mi último changeset; rehacer = revertir esa reversión.** No hay un mecanismo nuevo de datos: cada deshacer o rehacer es un changeset más (append-only), calculado por `revert` de /core con la cascada. En el Historial se ve como cualquier reversión: deshacer, "revirtió un cambio de …"; rehacer, "deshizo una reversión de …" (el Historial arma ese texto desde `reverts`, no desde el resumen).
- **La pila es por sesión, en memoria y solo de cambios propios** (`core/sync/undo.ts`, pura; el store la mantiene). Entran las acciones del usuario en el proyecto abierto (Gantt, Lista, drawer, revertir desde el Historial), hasta 50. Se vacía al abrir o cerrar el proyecto. Los cambios de otras personas nunca entran: para eso está el Historial.
- **Una acción nueva vacía rehacer.** Un cambio cuyo guardado se rechaza (o se descarta por la cola) sale de la pila: su cambio optimista ya se deshizo. Si lo que se pierde es la reversión de un deshacer o rehacer, la entrada vuelve a su pila, porque el cambio sigue aplicado. Si /core no puede revertir la entrada (ya no cambiaría nada, fase borrada, ciclo), se avisa y se descarta.
- **Conflictos: directo salvo que pise.** Se usa el mismo criterio que Revertir (`detectConflicts` + `describeConflicts`): si deshacer o rehacer pisaría un campo que otra persona cambió después, se pide confirmación ("Deshacer igual"). Si no, se aplica sin modal.
- **Atajos:** Ctrl/⌘+Z deshace; Ctrl/⌘+Shift+Z o Ctrl+Y rehacen. En un campo de texto, un diálogo o con un modal abierto quedan para el navegador.
- **El undo de SVAR no se usa:** es PRO (en MIT `init` fuerza `undo: false`) y saltearía /core. En MIT, Ctrl+Z / Ctrl+Y ni siquiera llegan al `hotkey` de SVAR (solo se registran con `undo`), así que no hace falta bloquearlos. Un test de contrato lo verifica para enterarnos si un upgrade lo cambia.

## 2026-10-17 — Sincronización nocturna de la documentación

Confirmadas por el humano:

- **Prefijo `gantt-chart-` para los comandos propios** (pedido del humano): todo comando o skill que se cree es de proyecto y lleva ese prefijo (AGENTS §13). Por eso la skill es `/gantt-chart-docs-sync`.
- **Skill de proyecto `/gantt-chart-docs-sync` + subagentes, no un plugin.** La skill es el comando y va versionada con el repo. Un
  plugin solo aporta si se reusa en otros repos o se suma una pieza de interfaz; queda como fase opcional.
- **Corre como tarea programada en la Mac del humano**, no en la nube ni en GitHub Actions. Contra: solo corre si la Mac
  está despierta a esa hora.
- **Auto-merge con gate determinístico.** El PR se mergea solo si el diff está dentro de un allowlist, `docs-check` da
  verde, el verificador no deja `needs-human` y el CI pasa. El gate es un script, no una decisión del modelo.
- **Las capturas del README no se regeneran solas:** solo se avisa en `docs/estado.md` cuando quedaron viejas.
- **`docs/estado.md` nuevo y generado:** fases, features posteriores al plan, estado de cada decisión, decisiones sin
  registrar, deuda. `plan-v1.md` y `decisiones.md` quedan como históricos y el sincronizador no los edita.

Tomadas en la implementación:

- **Modelos:** `docs-tech-writer` con Sonnet (documentación técnica sobre código existente, AGENTS §16.1);
  `docs-product-writer` con Opus (README de vidriera y `ui-ux.md`, que es UI/UX); `docs-verifier` con Opus (es la
  última barrera antes de un auto-merge en un repo público).
- **Lo mecánico es un script (`docs-check.mjs`) y no Haiku.** Las mismas comparaciones de §16.3, pero repetibles, gratis
  y usables en CI.
- **Una sola rama `docs-sync` con force-push.** Cada corrida regenera el PR entero desde `origin/main`; así un PR
  trabado no se multiplica.
- **El sincronizador nunca edita `AGENTS.md`**, ni siquiera lo factual (versiones de §8.5): lo reporta. Cambiar el
  reglamento es del humano (§13).

## 2026-10-17 — Fallback de la tipografía sin Roboto

- **`--app-font-family` ya no lista `Roboto`.** El CSS de SVAR declara `@font-face` de Roboto y Open Sans contra
  `cdn.svar.dev`. Mientras Inter carga, Chromium usa el fallback y, si es uno de esos nombres, lo baja del CDN: rompe la
  autocontención (AGENTS §12). `tests/ui/no-cdn.test.tsx` lo detectaba de forma intermitente en CI desde el 2026-10-17.

## 2026-10-17 — Paso 0 de la sincronización: ¿hace falta correr?

- **La corrida nocturna primero verifica si hace falta** (pedido del humano). Un subagente Haiku (`docs-sync-precheck`)
  corre `scripts/docs-sync-needed.sh` y, si desde `docs/.sync-state.json` no cambió ningún archivo fuera del allowlist,
  la corrida termina sin worktree, sin escritores y sin PR.
- **La decisión es del script, no de Haiku.** Haiku solo lo corre y devuelve su línea (AGENTS §16.3: mecánico y de solo
  lectura). El script lee todo de `origin/main`, así no depende de cómo esté el checkout.
- **Sin `--full` automático los domingos.** Si no cambió nada, la documentación no puede haberse desfasado; `--full`
  queda para correrlo a mano.

## 2026-10-17 — Decisiones que faltaba registrar

Las detectó `/gantt-chart-docs-sync` (`docs/estado.md`, "Decisiones sin registrar"). Las confirma el humano en el PR que
las agrega.

- **El repo está en GitHub y los cambios entran a `main` por PR, con CI.** Reemplaza "Git local sin remoto" de las
  decisiones iniciales del 2026-10-14.
  - El repo es `claudiocebpaz/gantt-chart`, privado, creado el 2026-10-14. Desde #1 (2026-10-17), todo cambio entra por PR.
  - `.github/workflows/ci.yml` corre `make lint typecheck docs-check test` en cada PR y en cada push a `main`. El "CI
    verde" ahora es el check del PR, y el auto-merge de la sincronización de la documentación depende de él (§17).
  - Motivo: el repo va a ser público (PR #3).
  - Contra: con el repo privado y sin plan pago, GitHub no deja proteger la rama (la API de protección responde 403).
    Que todo entre por PR es una convención, no algo que GitHub fuerce.
- **La skill de SVAR se llama `gantt-chart-svar-react`** (#4), por el prefijo de los comandos propios (AGENTS §13).
  - Se renombraron la carpeta, el `name` de su `SKILL.md` y la clave de `skills-lock.json`. El `source` y el `skillPath`
    siguen apuntando a `svar-react/SKILL.md` de `svar-widgets/skills`, y el `computedHash` no cambió.
  - Pendiente: el procedimiento de upgrade (AGENTS §8.5) con el nombre nuevo. No está verificado qué hace
    `npx skills add svar-widgets/skills --skill svar-react` con la skill renombrada (si la vuelve a instalar como
    `svar-react` o actualiza `gantt-chart-svar-react`).
- **Invocaciones fijas del paso 0 y del gate de la sincronización** (`f642e32`).
  - El precheck corre el script leído de `origin/main` por pipe (`.claude/agents/docs-sync-precheck.md`) y el gate se
    invoca con `sh` (`.claude/skills/gantt-chart-docs-sync/SKILL.md`), siempre con la misma forma.
  - Motivo: poder pre-autorizarlas con reglas de permisos acotadas.
  - Las reglas no están en el repo: viven en `~/.claude/settings.json` de la Mac del humano, con rutas absolutas al repo
    y al worktree `docs-sync`.

## 2026-10-17 — Sesiones de Claude Code más livianas

Pedido del humano: que las sesiones del proyecto carguen solo lo que el proyecto usa.

- **AGENTS §16 pasa a la skill `gantt-chart-orquestacion`.** Sus tablas de modelos, delegación y Haiku solo hacen falta
  al delegar, pero se cargaban en cada sesión y en cada subagente. AGENTS conserva un resumen de lo que vale siempre y
  los números 16.1–16.3 siguen existiendo en la skill, así las referencias viejas no se rompen.
- **AGENTS §17 queda como puntero.** El detalle ya estaba en la `SKILL.md` de `/gantt-chart-docs-sync`. Entre los dos
  cambios, AGENTS.md baja de 33 KB a 28 KB.
- **AGENTS §18 nuevo** con lo que no se deduce del código: la app de escritorio lee la configuración de `.claude/` del
  checkout principal y no del worktree.
- **`.claude/settings.json` commiteado:** permite sin preguntar los `make` de uso diario y los MCP del proyecto
  (context7 y svar-mcp), pregunta antes de `make restore` y `make backup-now`, y niega leer `.env`.
- **Lo personal, en `.claude/settings.local.json`** (ignorado por git): el plugin `aira` y el MCP `pencil` del humano no
  tienen nada que ver con este repo y se apagan ahí.
- **Los conectores de claude.ai no se pueden apagar por proyecto en la app de escritorio.** `disableClaudeAiConnectors`
  solo actúa en la terminal y los IDEs. En escritorio se manejan desde el menú de conectores de cada sesión.
- **`.worktreeinclude`** copia `.env` y `.claude/settings.local.json` a cada worktree nuevo. `docker/local/` queda
  afuera: fija una subnet y dos worktrees con `make dev` chocarían.
- **`.claude/launch.json`** apunta el navegador integrado a `http://localhost:5173` para la revisión visual de §16.
- **Descartado: `worktree.symlinkDirectories` para `node_modules`.** Docker monta `..:/app` y tapa `node_modules` con un
  volumen; un symlink a una ruta del host dentro del bind mount es frágil. Además, la doc no confirma que la app de
  escritorio lo aplique.
- **Hasta el final, sin esperar confirmaciones** (AGENTS §13, pedido del humano). Todo chequeo automático que pasa (CI,
  `make test`, `docs-check`) dispara el paso siguiente; con el CI del PR en verde, el agente mergea y sigue. Espera el
  CI con `gh pr checks --watch` en segundo plano, porque el repo no permite el auto-merge de GitHub.
- **Las aprobaciones explícitas de AGENTS se mantienen** (algo irreversible, hook, parche a SVAR, PRO, dependencia
  nueva, y el "detenete y preguntá" de §3), pero ya no frenan el trabajo: esa parte no se hace, el resto se termina y
  queda anotada en el informe. Así se cumple el pedido sin borrar en silencio las reglas de arquitectura del humano.
- **`/gantt-chart-docs-sync` ya no pregunta en la corrida manual**: ante una duda, `needs-human` y seguir, igual que de
  noche.

## 2026-10-17 — Limpieza del repo antes de empezar (`/gantt-chart-repo-cleanup`)

- **Qué:** `scripts/repo-cleanup.mjs` deja GitHub y el checkout local en un `main` limpio: mergea los PRs listos, borra
  las ramas (remotas y locales) y los worktrees de `.claude/worktrees/` ya mergeados, y hace fast-forward de `main`. Lo
  que no puede resolver solo lo reporta como `HUMAN`. Lo corren `make repo-clean` y la skill `/gantt-chart-repo-cleanup`.
- **Cuándo:** cada noche, antes de `/gantt-chart-docs-sync`, en la misma tarea programada. También a mano.
- **Los PRs listos se auto-mergean** (decisión del humano). "Listo" es: base `main`, no es borrador,
  `mergeStateStatus` `CLEAN`, todos los checks en verde (y al menos uno), sin etiqueta `cleanup:hold` ni
  `docs-sync:needs-human`, y "no está en curso".
  - "En curso": el último commit tiene menos de 2 h, o la rama tiene un worktree con cambios sin commitear. Así no se
    mergea el PR de una sesión que sigue trabajando.
  - Se mergea con merge commit (`gh pr merge --merge`), como el resto del historial.
  - No hace falta aprobación: el repo es de una sola persona y GitHub no deja aprobar el PR propio.
  - El PR de la rama `docs-sync` queda fuera: lo mergea su propio gate (§17).
- **Mergeado** quiere decir: la punta está en `origin/main`, o es la `headRefOid` de un PR mergeado. Lo segundo cubre
  los PRs mergeados con squash.
- **Worktrees: solo se borran los limpios y mergeados** (decisión del humano). Tampoco se borran los que tienen PR
  abierto, lock o actividad en las últimas 2 h.
  - La actividad es el mtime de `HEAD`, `index` y `logs/HEAD` del gitdir del worktree. Una sesión recién creada
    todavía no tiene commits y su worktree está en `main`: sin esta regla, se borraría.
  - Para conservar uno a propósito: `git worktree lock`.
- **El script decide, el modelo no.** Por eso es Node sin dependencias, con tests en `tests/scripts` (un `gh` falso
  que el script corre con node vía `--gh-script`, porque en el runner `/tmp` es un tmpfs `noexec`), igual que el paso 0 y el gate de docs-sync. La skill solo lo corre leído de `origin/main` y reporta.
- **Nunca** hace `push --force`, `worktree remove --force`, `stash` ni cierra PRs. Ante la duda, `HUMAN`.
