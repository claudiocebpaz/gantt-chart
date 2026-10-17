# `src/store` — estado del cliente (Zustand 5)

Contrato para el adapter de SVAR (Fase 5) y las pantallas (Fase 6). Las pantallas no importan
`src/pb`: todo pasa por estos slices (AGENTS §3).

Un archivo por slice; no hay `index.ts`. Cada slice exporta un hook singleton (`useX`) y una
fábrica (`createXStore(deps)`) para tests. Fuera de React: `useX.getState()` y `useX.subscribe()`.

| Archivo | Hook | Qué tiene |
|---|---|---|
| `project.ts` | `useProject` | Proyecto abierto: info, miembros, `ProjectState`, sync engine, `dispatch`, revertir |
| `history.ts` | `useHistory` | Historial (changesets) con filtro por usuario, carga incremental y realtime |
| `projects.ts` | `useProjects` | Lista de proyectos y su gestión (admin) |
| `users.ts` | `useUsers` | Admin de usuarios: alta con invitación, rol, desactivar |
| `myTasks.ts` | `useMyTasks` | "Mis tareas" con filtros |
| `notifications.ts` | `useNotifications` | Cola de avisos |
| `result.ts` | — | `MutationResult<T>` y `LoadStatus` compartidos |
| `session.ts` | `useSession` | Sesión (Fase 3) |
| `reset.ts` | — | `resetDataStores()`: limpia todos los slices de datos al cerrar sesión (abajo) |

**Selectores estables.** Zustand 5 compara por referencia: un selector que arma un array nuevo en
cada llamada produce un loop de renders. Los selectores exportados acá devuelven la misma referencia
mientras no cambie lo que leen (memoizados por el `state`, `members` o `items`). Para combinar
varios campos en un objeto, usar `useShallow` de `zustand/react/shallow`.

`LoadStatus = 'idle' | 'loading' | 'ready' | 'error'`.

---

## `project.ts` — `useProject`

### Estado

| Campo | Tipo | |
|---|---|---|
| `projectId`, `userId` | `string \| null` | Proyecto abierto y autor de los cambios |
| `status` | `LoadStatus` | |
| `error` | `string \| null` | Error de carga en español |
| `errorCode` | `ProjectErrorCode \| null` | Causa del error de carga: `'not-found' \| 'forbidden' \| 'network' \| 'unknown'` (abajo) |
| `project` | `ProjectInfo \| null` | `{ id, name, description, owner, archived }` |
| `members` | `UserSummary[]` | `{ id, name, avatarUrl (40x40), avatarLargeUrl (100x100) }` |
| `state` | `ProjectState` | Todas las tareas y links, **incluidos los borrados**. Inmutable: cada cambio es un objeto nuevo |
| `lastChange` | `StateChange \| null` | `{ origin, tasks: ids, links: ids }` del último cambio de `state` |
| `pending` | `number` | Commits en vuelo o en cola |
| `undoStack` | `UndoStack` | Pila de deshacer / rehacer (`core/sync/undo.ts`): los changesets propios de esta sesión. Se vacía al abrir y cerrar |
| `calendar` | `Calendar` | Calendario del contexto del dominio (`deps.calendar`, por defecto `calendarDays`): el mismo que usa el sync engine. No cambia al abrir o cerrar |

**`calendar`**: toda aritmética de fechas fuera de `/core` que tenga que coincidir con el dominio (conservar la
duración al cambiar el inicio en el drawer, contar los días de una tarea) usa este calendario, nunca
`addCalendarDays`/`diffCalendarDays` ni `calendarDays` directo. Así, en v2, un calendario de días hábiles se
inyecta en `createProjectStore({ calendar })` sin tocar las pantallas. En React: `useProject((s) => s.calendar)`;
fuera: `useProject.getState().calendar`.

**`errorCode`** (con `status: 'error'`; `null` en cualquier otro estado) sale de los errores del SDK y del
transport, para que la pantalla elija qué mostrar sin interpretar `error`:

| Código | Cuándo | Qué muestra la pantalla |
|---|---|---|
| `not-found` | 404: el proyecto no existe **o** el usuario no es miembro (la view rule de PocketBase responde 404 en los dos casos) | "Este proyecto no existe o no tenés acceso" + Ir a proyectos |
| `forbidden` | 401 / 403 | Lo mismo que `not-found` |
| `network` | Sin respuesta del servidor, o 502 / 503 / 504 | "Sin conexión" + Reintentar |
| `unknown` | El resto | "No pudimos abrir este proyecto" + `error` + Ir a proyectos y Reintentar |

### Acciones

- `open(projectId, userId): Promise<void>` — crea el `SyncEngine` con `PbTransport`, se suscribe
  al realtime y carga. Con el mismo proyecto y usuario ya abierto (o abriéndose) no hace nada; con
  otro, cierra el anterior. Si falla queda `status: 'error'` y volver a llamar reintenta.
  - **`userId`**: el del usuario logueado, `useSession.getState().user?.id` (Fase 3). Se pasa por
    parámetro para que este slice no dependa de la sesión.
- `close(): Promise<void>` — cierra (los commits pendientes se terminan de mandar).
- `dispatch(action: Action): DispatchResult` — ver abajo.
- `previewRevert(changesetId): Promise<RevertPreview>` — `{ ok: true, changeset, conflicts, result }` o
  `{ ok: false, error }`. `result` es el dry-run de `revert` de /core sobre el estado actual, con `calendar`
  (no aplica nada): con `result.ok === false` no se puede revertir (o no cambiaría nada) y la UI explica
  por qué; con `result.ok`, `result.updated` es cómo quedaría cada entidad. Con `conflicts.length > 0`, la
  UI pide confirmación (ConfirmAction). Los conflictos incluyen los colaterales (`collateral: true`: lo que
  revertir borraría por arrastre, ver `core/README.md`). La pantalla no llama a `revert` de /core por su cuenta.
- `revert(changesetId): Promise<DispatchResult>` — revierte (un changeset nuevo con
  `reverts = changesetId`); se commitea como cualquier acción.
- **Deshacer / rehacer** (`undoStack`, pila pura de `core/sync/undo.ts`): `dispatch` y `revert` suman cada acción
  propia que sale bien; se vacía al abrir y cerrar. `previewStep(direction)` devuelve `UndoPreview = { entry, preview }` del tope
  (o `null`) y descarta la entrada si /core ya no puede revertirla. `step(direction, expectedId)` la revierte y la
  pasa a la otra pila; si el guardado de esa reversión se pierde, la entrada vuelve. Un cambio cuyo guardado se
  rechaza sale de la pila. Selectores: `selectNextUndo`, `selectNextRedo`, `selectCanUndo`, `selectCanRedo`.
- `getSnapshot(): ProjectState`.

### `dispatch` y `DispatchResult`

```ts
const r = useProject.getState().dispatch({ type: 'move-task', id, days: 3 });
// Sincrónico: el resultado del dominio, ya aplicado en el store.
if (!r.ok) {
  // Error del dominio (ciclo, fechas inválidas, no-changes…). NO se notifica solo.
  if (r.error.code !== 'no-changes') pushNotification({ kind: 'error', text: r.error.message });
} else {
  r.updated.tasks;  // las tareas como quedaron en el store (con la version ya incrementada)
  r.changeset;      // el changeset que se está guardando
}
// En segundo plano:
const outcome = await r.committed;
// { status: 'committed', changeset } | { status: 'rejected', error } | { status: 'discarded' } | { status: 'skipped' }
```

Si el guardado falla, el engine deshace lo optimista (y, si fue un conflicto de versión, recarga lo
afectado) y **avisa solo** por `useNotifications`. No hace falta mirar `committed` para eso.

### Notas para el adapter de SVAR (Fase 5)

- **Interceptar → dominio → re-emitir** (AGENTS §8.3) con el store como puerta:

  ```ts
  api.intercept('update-task', (ev) => {
    if (ev.__fromCore) return true;
    const r = useProject.getState().dispatch({ type: 'update-task', id: ev.id, fields: fromSvarTask(ev.task) });
    if (!r.ok) { if (r.error.code !== 'no-changes') notify(r.error.message); return false; }
    for (const t of r.updated.tasks) api.exec('update-task', { id: t.id, task: toSvarTask(t), __fromCore: true });
    return false;
  });
  ```

  Si hace falta calcular sin despachar (por ejemplo, validar un link antes de dibujarlo), el
  snapshot es `useProject.getState().getSnapshot()` y se le aplica la función del dominio.
- **Cambios que no vienen del adapter** (`origin` distinto de `local`): otro usuario (`remote`), un
  guardado que falló (`rollback`), una recarga (`reload`) o la carga (`load`). El adapter se
  suscribe y re-dibuja solo los ids de `lastChange`:

  ```ts
  useProject.subscribe((s, prev) => {
    const change = s.lastChange;
    if (!change || change === prev.lastChange || change.origin === 'local') return;
    for (const id of change.tasks) {
      const t = s.state.tasks.get(id);
      // no existe o t.deleted → quitarla de SVAR; si no, agregarla o actualizarla con __fromCore
    }
    // ídem change.links
  });
  ```

  En `load`, `tasks`/`links` traen todos los ids: conviene re-montar el Gantt con
  `selectVisibleTasks` y los links activos.
- Las tareas con `deleted: true` siguen en `state` (el dominio las necesita para revertir): SVAR
  recibe solo las visibles.

### Selectores

```ts
selectVisibleTasks(s): Task[]                          // no borradas, orden jerárquico (DFS; hermanas por sort, id)
selectPredecessors(s, taskId): { link, task }[]        // links activos hacia taskId desde tareas activas, por inicio
selectTask(s, id): Task | undefined                    // también si está borrada
selectMembers(s): UserSummary[]
selectMembersById(s): ReadonlyMap<string, UserSummary>
selectIsSaving(s): boolean                             // pending > 0
selectNextUndo(s): UndoEntry | null                    // lo que revertiría Deshacer ({ id, summary }), o null
selectNextRedo(s): UndoEntry | null                    // lo que revertiría Rehacer
selectCanUndo(s): boolean                              // hay algo para deshacer
selectCanRedo(s): boolean                              // hay algo para rehacer
```

Uso: `const tasks = useProject(selectVisibleTasks)`;
`const preds = useProject((s) => selectPredecessors(s, taskId))`.

---

## `history.ts` — `useHistory`

| Campo | Tipo | |
|---|---|---|
| `projectId` | `string \| null` | |
| `user` | `string \| null` | Filtro por usuario (`null`: todos) |
| `items` | `ChangesetEntry[]` | Del más nuevo al más viejo, sin repetidos |
| `page`, `hasMore` | `number`, `boolean` | Última página cargada |
| `status`, `error`, `loadingMore` | | |

`ChangesetEntry`: `{ id, project, user, summary, changes, reverts, created, author }`. `created` es
UTC de PocketBase (`"YYYY-MM-DD HH:MM:SS.sssZ"`); `author` es `{ id, name, avatarUrl,
avatarLargeUrl }` o `null`. `summary` ya está en español ("Movió «Diseño» +3 días") y no lleva el
nombre del usuario.

- `load(projectId, { user? })` — primera página (reinicia la lista).
- `loadMore()` — página siguiente (sin repetidos aunque hayan llegado cambios nuevos).
- `setUser(user | null)` — cambia el filtro y recarga (`?user=` de la ruta).
- `receive(entries)` — lo llama `useProject` con los changesets nuevos (propios confirmados y
  ajenos por realtime). Solo entran los del proyecto cargado que pasan el filtro. No hace falta
  llamarlo desde las pantallas.
- `reset()`.

**Revertir** desde el historial: `useProject.getState().previewRevert(id)` → si `result` no es ok, explicar
el motivo; si hay conflictos, confirmar → `useProject.getState().revert(id)`. El proyecto tiene que estar
abierto (`useProject.getState().open(projectId, userId)` en la ruta del proyecto, que es idempotente).

---

## `projects.ts` — `useProjects`

Estado: `items: ProjectSummary[]` (por nombre; sin archivados salvo `includeArchived`),
`includeArchived`, `status`, `error`. `ProjectSummary = ProjectInfo & { members: UserSummary[],
created, updated }`.

- `load({ includeArchived? })` — el admin ve todos; un miembro, los suyos.
- Admin: `create({ name, description?, owner, members? })`, `update(id, { name?, description? })`,
  `setArchived(id, archived)`, `setMembers(id, ids)`, `addMember(id, userId)`,
  `removeMember(id, userId)`.

Las mutaciones devuelven `MutationResult<ProjectSummary>` y actualizan `items`. `reset()` vuelve al
estado inicial (lo usa `resetDataStores`).

## `users.ts` — `useUsers` (admin)

Estado: `items: UserAdminRow[]` (por nombre), `status`, `error`.
`UserAdminRow = UserSummary & { email, role: 'admin' | 'member', disabled, created }`.

- `load()`.
- `invite({ email, name, role? })` → `MutationResult<{ user, invitationSent }>`: crea el usuario
  (rol `member` por defecto) con una contraseña aleatoria y manda el mail de reset, que es la
  invitación. Si la cuenta se creó pero el pedido de mail falló (por ejemplo, por el rate limit de
  reset), `invitationSent` es `false` y se puede reintentar con `resendInvitation(email)`.
- `resendInvitation(email)` → `MutationResult<null>`. PocketBase responde OK siempre; si ya mandó un
  mail hace muy poco, no manda otro.
- `setRole(id, role)`, `setDisabled(id, disabled)` → `MutationResult<UserAdminRow>`.
- `reset()` — vuelve al estado inicial (lo usa `resetDataStores`).

## `myTasks.ts` — `useMyTasks`

Estado: `userId`, `filter: { status: 'open' | 'done' | 'all', project: string | null }`,
`items: { task: Task, project: { id, name }, phase: { id, name } | null }[]` (por inicio), `status`,
`error`.

- `load(userId, filter?)` — las tareas asignadas a `userId`, no borradas, de proyectos no
  archivados. `done` = avance 100. Incluye todos los tipos (también fases e hitos asignados).
  - `phase`: la fase que contiene a la tarea (su padre directo, que la query trae con
    `expand: 'project,parent'`). `null` si está en la raíz o si su fase está borrada (igual que
    `selectVisibleTasks`, que la muestra en la raíz).
- `setFilter({ status?, project? })` — cambia el filtro y recarga.
- `reset()`.
- Selector: `selectMyTasksByProject(s): { project, tasks, phases }[]` (proyectos por nombre).
  `phases` es un `ReadonlyMap` de id de tarea → nombre de su fase, solo con las tareas que están
  dentro de una fase: `group.phases.get(task.id) ?? null`.

## `notifications.ts` — `useNotifications`

Estado: `items: { id, kind: 'success' | 'error' | 'info' | 'warning', text }[]` (del más viejo al
más nuevo).

- `push({ kind, text }): string` (devuelve el id), `dismiss(id)`, `clear()`.
- `pushNotification(n)` es el atajo para usar fuera de React (lo usa el sync engine).

El layout (Fase 6) muestra `items` con el `Notify` de `/src/ui` y llama a `dismiss` cuando se
cierran. Los textos ya están en español.

## `result.ts` — `MutationResult<T>`

```ts
type MutationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; fields: Record<string, string> };
```

`error` es un texto en español para un aviso; `fields` trae los errores por campo para el
formulario (`{ email: 'El email ya está en uso.' }`). Los slices **no** avisan solos de estos
errores: la pantalla decide.

## `reset.ts` — al cerrar sesión

`resetDataStores(): Promise<void>` deja todos los slices de datos en su estado inicial, para que otra
cuenta que entra en la misma pestaña no vea, ni por un instante, lo que había cargado la anterior:

- `useProject.close()`: cierra el proyecto abierto y su `SyncEngine` (`dispose`: corta las
  suscripciones realtime);
- `useHistory.reset()`, `useMyTasks.reset()`, `useProjects.reset()`, `useUsers.reset()`: vacían la
  lista y descartan las cargas en curso (una respuesta que llega tarde no vuelve a llenarla; una
  mutación que termina tarde tampoco);
- `useNotifications.clear()`.

El estado queda vacío apenas se llama (sincrónico); la promesa termina cuando el engine se cerró.
`useSession` no se toca.

**Quién la llama:** el singleton `useSession` la recibe como `onSignOut`
(`createSessionStore(api, { onSignOut })`). La sesión la invoca cuando se va el usuario que estaba,
después de actualizar su propio estado: `logout()`, un cierre de sesión en otra pestaña o el
ingreso de otra cuenta (todo llega por `authStore.onChange`). Renovar el token o editar el perfil
no la dispara, y tampoco una sesión vencida al arrancar (todavía no había datos cargados).

Riesgo conocido: los commits que el engine tenía en cola se siguen mandando al cerrarse (regla 10
de `core/sync/README.md`). Si alguno falla después del logout, su aviso aparece en la pantalla de
ingreso.
