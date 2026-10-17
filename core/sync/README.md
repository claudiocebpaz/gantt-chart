# `/core/sync` — sync engine

TypeScript puro: no importa PocketBase, React ni nada de `src/`. Orquesta el dominio
(`core/domain`), el store y el transport; **no decide nada de negocio** (cascadas, ciclos y
conflictos los calcula el dominio). Se importa desde `@core/sync`.

| Archivo | Qué tiene |
|---|---|
| `types.ts` | Contrato: `Transport`, `Write`, `CommitBatch`/`CommitResult`/`CommitError`, `StoreAdapter`, `StateChange`, `DispatchResult`, `CommitOutcome`, `RevertPreview`, `ChangesetEntry`, `ProjectSnapshot`, `UserSummary`… |
| `engine.ts` | `SyncEngine` |
| `writes.ts` | `prepareCommit` (resultado del dominio → escrituras + entidades optimistas) y `writtenIds` |
| `messages.ts` | Textos en español de los avisos |
| `undo.ts` | Pila de deshacer / rehacer (pura): `recordAction`, `settleStep`, `unsettleStep`, `dropEntries`, `peek`, `canUndo`, `canRedo`. La mantiene el store |

Implementaciones: el `Transport` es `PbTransport` (`src/pb/transport.ts`); el `StoreAdapter` lo arma
`createProjectStore` (`src/store/project.ts`). Los tests usan dobles en memoria
(`tests/core/sync/fakes.ts`).

## `Transport`

```ts
interface Transport {
  loadProject(projectId): Promise<ProjectSnapshot>;          // info, miembros, tareas y links (con borrados), historial reciente
  commit({ writes, changeset }): Promise<CommitResult>;      // UN batch atómico; no tira
  fetch(entity: 'task' | 'link', ids): Promise<Task[] | Link[]>;
  getChangeset(id): Promise<ChangesetEntry | null>;
  loadChangesets(projectId, { user?, page?, perPage? }): Promise<Page<ChangesetEntry>>;
  subscribe(projectId, { task, link, changeset, reconnect? }): Promise<Unsubscribe>;
}
```

- **`Write`**: `create` lleva el registro completo con `version: 0`; `update` lleva solo los campos
  que cambiaron más `version = versión_leída + 1`. El borrado es lógico: un `update` con
  `deleted: true`. El orden es el del changeset (padres antes que hijas, tareas antes que links), y
  el changeset va último en el batch.
- **Changesets leídos** (`loadProject`, `getChangeset`, `loadChangesets` y el realtime): sus
  snapshots llegan con el contrato del dominio (`TaskData` / `LinkData`): sin `version`, `null`
  en las relaciones vacías y fechas date-only. El `PbTransport` normaliza al leer
  (`toChangesetEntry`), así un changeset viejo o escrito por fuera de la app no da conflictos
  falsos en `detectConflicts`.
- **`CommitError.code`**: `version-conflict` (404 en un update: la update rule exige
  `@request.body.version > version`), `forbidden` (401/403), `validation` (400: campo inválido,
  índice único, create rule), `network` (sin respuesta) o `unknown`. `index` es la escritura que
  falló (`writes.length` si fue el changeset).

## `SyncEngine`

```ts
const engine = new SyncEngine({ projectId, transport, store, ctx: { calendar, newId, userId }, notify });
await engine.start();                       // suscribe, carga y deja el estado en el store
const r = engine.dispatch(action);          // DispatchResult: ActionResult del dominio, sincrónico, + committed
await engine.previewRevert(changesetId);    // { ok, changeset, conflicts, result }: detectConflicts + dry-run de revert (ctx.calendar, sin consumir ids)
await engine.revert(changesetId);           // DispatchResult (revert del dominio + commit)
engine.rememberChangesets(entries);         // suma changesets ya conocidos (páginas del historial): revertir no los vuelve a pedir
await engine.whenIdle();                    // resuelve cuando no queda ningún commit en vuelo ni en cola
await engine.dispose();
```

### Reglas

1. **`dispatch`** calcula con `applyAction` sobre el estado actual del store, aplica en forma
   optimista (`StateChange.origin = 'local'`) y encola el commit. Devuelve **sincrónico** el
   resultado del dominio (`updated` = las entidades como quedaron en el store) y `committed`, una
   promesa con el `CommitOutcome`: `committed` | `rejected` | `discarded` | `skipped`. Los errores
   del dominio no se notifican: los maneja quien llama (el adapter de SVAR, la pantalla).
2. **Versiones optimistas.** Al aplicar, cada entidad actualizada queda con `version + 1` (las
   nuevas con 0). Así una acción encolada sobre la misma entidad manda `version + 2`, y el eco
   propio llega con una versión que ya está en el store.
3. **Serialización.** Un commit en vuelo a la vez. Cada acción se calcula en el momento sobre el
   estado más reciente (con lo optimista de las anteriores); su batch espera su turno.
4. **Si un commit falla**, se descartan también **todas** las acciones encoladas detrás
   (`discarded`): se calcularon sobre el estado optimista de la que falló (una cascada pudo leer
   fechas que no existen). Se deshace lo optimista de todas, de la más nueva a la más vieja
   (`origin = 'rollback'`), y se avisa una sola vez, contando las descartadas. Si fue un
   `version-conflict`, además se recarga lo que tocaban (`fetch`, `origin = 'reload'`) y el aviso es
   "Otra persona cambió esta tarea recién. Actualizamos la vista con su versión.". Mientras se recarga, la
   cola sigue bloqueada: una acción nueva espera detrás.
5. **Rollback por identidad.** Se restaura una entidad solo si en el store sigue el mismo objeto que
   puso lo optimista. Si mientras tanto llegó algo más nuevo por realtime, se respeta.
6. **Eventos realtime de tasks y links**: se aplican solo si su `version` es mayor que la local (o la
   entidad no existe localmente); igual o menor es el eco propio o algo viejo, y se ignora
   (`origin = 'remote'`). PocketBase despacha los eventos de un batch sin orden garantizado, así
   que esta regla es la que ordena. Un evento ajeno más nuevo sobre una entidad con un commit propio
   en vuelo se aplica: ese commit va a fallar por versión, el rollback no lo pisa y la recarga no
   cambia nada.
7. **Changesets**: el id de cada changeset propio se conoce desde el `dispatch` (lo genera
   `ctx.newId`), así que su eco se ignora aunque llegue antes que la respuesta del batch. Al
   confirmarse, el changeset (con `created` y el autor) se entrega al historial
   (`StoreAdapter.addChangesets`); los ajenos, cuando llegan.
8. **Carga sin huecos**: `start` se suscribe **antes** de cargar. Los eventos que llegan durante la
   carga se guardan y se aplican al terminar, con la regla de versiones. Si el realtime no conecta,
   avisa ("No hay conexión en tiempo real…") y sigue sin él.
9. **Reconexión**: el transport avisa (`reconnect`) cuando el SDK abre una conexión nueva después de
   un corte. El engine recarga el proyecto e integra lo que sea más nuevo (`origin = 'load'`) y los
   changesets que faltaban.
10. **`dispose`** cierra las suscripciones y deja de tocar el store. Los commits ya encolados se
    siguen mandando (cerrar el proyecto justo después de editar no pierde el cambio); si fallan,
    se avisa.

### `StoreAdapter`

```ts
interface StoreAdapter {
  getState(): ProjectState;
  setState(state: ProjectState, change: StateChange): void;  // change: { origin, tasks: ids, links: ids }
  addChangesets(entries: ChangesetEntry[]): void;
  setSyncStatus?(status: { pending: number }): void;
}
```

`origin`: `load` (carga o resync), `local` (optimista de una acción propia), `remote` (evento de
otro), `rollback` (se deshizo lo optimista), `reload` (recarga tras un conflicto).

## Deshacer y rehacer (`undo.ts`)

Funciones puras e inmutables sobre `UndoStack = { undo: UndoEntry[], redo: UndoEntry[] }` (`UndoEntry = { id, summary }`,
con `id` = el changeset). El engine no la conoce: la mantiene el store (`src/store/project.ts`) y cada paso es un
`engine.revert` más, así que no hay un mecanismo de datos nuevo (cada paso es un changeset, append-only).

| Export | Qué hace |
|---|---|
| `UNDO_LIMIT` (50), `EMPTY_UNDO` | Tope de la pila y pila vacía |
| `canUndo(s)`, `canRedo(s)` | Si hay algo para deshacer / rehacer |
| `peek(s, 'undo' \| 'redo')` | La entrada del tope, o `null` |
| `recordAction(s, entry)` | Acción nueva del usuario: arriba de `undo` (con tope) y **vacía `redo`** |
| `settleStep(s, dir, expectedId, inverse)` | El paso salió bien: saca `expectedId` del tope de `dir` y pone `inverse` (el changeset de la reversión) en la otra pila. Si el tope ya no es `expectedId`, no cambia nada |
| `unsettleStep(s, dir, entry, inverseId)` | El guardado del paso se rechazó: si `inverseId` sigue en el tope de la otra pila, lo saca y devuelve `entry` arriba de `dir`. Si ya no está arriba (hubo otro paso o una acción nueva), solo saca `inverseId` de las pilas y no devuelve `entry` |
| `dropEntries(s, ids)` | Saca de ambas pilas esos changesets (un commit rechazado o que ya no se puede revertir) |

Solo entran los changesets propios de la sesión. Deshacer revierte el tope de `undo`; rehacer revierte esa reversión.
