# `/core` — dominio de Gantt PM

TypeScript puro: sin React, sin SVAR, sin el SDK de PocketBase, sin `Date`, sin APIs de Node ni del DOM
(`tsconfig.core.json` lo chequea). Todo lo que decide cómo se comportan las tareas, las fechas, las
dependencias y el historial vive en `core/domain`; el resto de la app lo usa a través de
`core/domain/index.ts` (`import { … } from '@core/domain'`).

| Archivo | Qué tiene |
|---|---|
| `types.ts` | Contrato de tipos: `Task`, `Link`, `ProjectState`, `Change`, `ChangesetDraft`, `Action`, `DomainError`… |
| `calendar.ts` | Fechas date-only, interfaz `Calendar` y `calendarDays`, fin inclusivo para mostrar |
| `graph.ts` | Índices (jerarquía, predecesoras, sucesoras), grafo de planificación y orden topológico |
| `cycles.ts` | `wouldCreateCycle` |
| `summaries.ts` | Rango derivado de las fases |
| `propagate.ts` | Motor de la cascada y `propagate` (editar una tarea) |
| `actions.ts` | `applyAction` (todas las acciones del usuario) y `sortBetween` |
| `changesets.ts` | `buildChangeset`, diff con orden estable, `toTaskData`/`toLinkData` |
| `revert.ts` | `revert` |
| `conflicts.ts` | `detectConflicts` |
| `assignments.ts` | `countTasksByAssignee` (la leyenda "Tareas por persona" del Gantt) |
| `state.ts` | `createState`, `applyUpdated` y el draft interno |
| `describe.ts`, `validate.ts`, `errors.ts` | Internos: textos de los changesets, validaciones, errores |

## Convención de fechas

- Todo es **date-only**: `DateOnly = "YYYY-MM-DD"`. No hay horas ni zonas horarias en el dominio.
- `end` es **exclusivo** (igual que SVAR): es el día siguiente al último día de la tarea.
  - Duración = `calendar.diffDays(end, start)`.
  - Una tarea de 1 día el 2 de marzo: `start: '2026-03-02'`, `end: '2026-03-03'`.
  - **Milestone**: duración 0, `end === start`.
- La UI muestra el fin **inclusivo**. La conversión vive acá:

```ts
import { toDisplayEnd, fromDisplayEnd } from '@core/domain';

toDisplayEnd({ start: '2026-03-02', end: '2026-03-03', type: 'task' });   // '2026-03-02' → "2–2 mar"
toDisplayEnd({ start: '2026-12-30', end: '2027-01-01', type: 'task' });   // '2026-12-31'
toDisplayEnd({ start: '2026-03-05', end: '2026-03-05', type: 'milestone' }); // '2026-03-05'

// El usuario elige "del 2 al 4 de marzo" en un formulario:
fromDisplayEnd('2026-03-02', '2026-03-04', 'task');      // '2026-03-05' (end exclusivo)
fromDisplayEnd('2026-03-02', '2026-03-09', 'milestone'); // '2026-03-02' (un hito ignora el fin)
```

- **Aritmética entera de días civiles** (days-from-civil / civil-from-days de H. Hinnant). Nunca se
  construye un `Date`, así que el horario de verano no existe para el dominio. Los tests corren con
  `TZ=America/Santiago`, donde el cambio de horario es a medianoche (el 2026-09-06 no tiene 00:00,
  y `new Date(2026, 8, 6)` da la 01:00): `addCalendarDays('2026-09-05', 1) === '2026-09-06'` y
  `diffCalendarDays('2026-09-07', '2026-09-05') === 2` igual.
- Bordes cubiertos por tests: fin de mes, fin de año, 29 de febrero (2024, 2028, 2000 sí; 2100 no) y
  los dos cambios de horario de Santiago.
- Fuera del dominio (no es responsabilidad de `/core`):
  - PocketBase guarda `"YYYY-MM-DD 00:00:00.000Z"`; el transport lee `slice(0, 10)`.
  - SVAR usa `Date` locales; la conversión vive solo en `src/gantt/mapping.ts`.

Utilidades exportadas: `parseDateOnly`, `formatDateOnly`, `isDateOnly`, `compareDates`, `minDate`,
`maxDate`, `addCalendarDays`, `diffCalendarDays`, `dayOfWeek` (0 domingo … 6 sábado), `durationOf`.
Las que reciben una fecha inválida tiran `RangeError` (es un error de programación: las acciones
validan antes).

## API pública

### Estado

```ts
import { createState, applyUpdated } from '@core/domain';

const state = createState(tasks, links);           // ProjectState (Maps por id)
const next = applyUpdated(state, result.updated);  // estado nuevo; no modifica el anterior
```

### Acciones del usuario: `applyAction(state, action, ctx)`

Cada acción produce **exactamente un changeset** con todos sus cambios (cascada incluida). Todas son
puras: no modifican `state`.

```ts
import { applyAction, calendarDays, type DomainContext } from '@core/domain';

const ctx: DomainContext = { calendar: calendarDays, newId: () => crypto.randomUUID(), userId: me.id };

applyAction(state, { type: 'create-task', task: { project, text: 'Diseño UI', start: '2026-03-02', end: '2026-03-05', parent: phaseId } }, ctx);
applyAction(state, { type: 'update-task', id, fields: { text: 'Diseño', progress: 50, assignee: userId } }, ctx);
applyAction(state, { type: 'update-task', id, fields: { start: '2026-03-04' } }, ctx); // mueve (conserva duración)
applyAction(state, { type: 'update-task', id, fields: { end: '2026-03-10' } }, ctx);   // alarga
applyAction(state, { type: 'update-task', id, fields: { parent: otherPhaseId } }, ctx); // reparent
applyAction(state, { type: 'move-task', id, days: 3 }, ctx);                            // mover en días
applyAction(state, { type: 'delete-task', id }, ctx);
applyAction(state, { type: 'create-link', source: a, target: b }, ctx);
applyAction(state, { type: 'delete-link', id: linkId }, ctx);
```

El resultado:

```ts
type ActionResult =
  | { ok: true; changeset: ChangesetDraft; updated: { tasks: Task[]; links: Link[] } }
  | { ok: false; error: { code: DomainErrorCode; message: string } }; // message en español
```

- `updated`: solo las entidades nuevas o cambiadas (también las borradas lógicamente, con
  `deleted: true`), en el mismo orden que `changeset.changes`.
- **`version`**: el dominio no la toca. Las entidades vuelven con la versión que tenían; las nuevas, con 0.
  El sync engine manda `version + 1` en cada update.
- Los ids nuevos (tareas, links y el propio changeset) salen de `ctx.newId()`, en ese orden: así un
  batch puede referenciar tareas creadas en el mismo changeset.
- Si la acción no cambia nada: `{ ok: false, error: { code: 'no-changes' } }`. No hay changeset vacío.
- Códigos de error: `cycle`, `self-link`, `link-to-ancestor`, `duplicate-link`, `cross-project`,
  `not-found`, `invalid-dates`, `invalid-text`, `invalid-progress`, `invalid-sort`, `invalid-type`,
  `invalid-parent`, `hierarchy-cycle`, `invalid-delta`, `no-changes`.

### `propagate(state, { id, fields }, ctx)`

Es la acción `update-task` (la que usa el adapter al interceptar `update-task` de SVAR):

```ts
const result = propagate(state, { id: 'A', fields: { start: '2026-03-05', end: '2026-03-08' } }, ctx);
if (result.ok) {
  sync.commit(result.changeset);
  for (const t of result.updated.tasks) /* re-emitir a SVAR */;
}
```

### `wouldCreateCycle(state, source, target)`

Devuelve el `DomainError` (truthy) o `null`. Rechaza `self-link`, `link-to-ancestor` (una tarea y su
fase, a cualquier nivel), `cycle` (también ciclos que pasan por fases) y `not-found`.

```ts
const error = wouldCreateCycle(state, 'C', 'A');
if (error) notify.error(error.message); // "«C» ya depende de «A»: el vínculo formaría un ciclo."
```

### Historial: `revert`, `detectConflicts`, `buildChangeset`

```ts
const conflicts = detectConflicts(changeset, state, ctx); // lo que revertir pisaría (ctx: solo usa `calendar`)
// [{ entity: 'task', id: 'C', fields: ['start', 'end'], expected, current },
//  { entity: 'link', id: 'L', fields: ['deleted'], expected: { …, deleted: true }, current, collateral: true }]
if (conflicts.length === 0 || (await confirm(conflicts))) {
  const result = revert(changeset, state, ctx); // changeset nuevo, reverts = changeset.id
}
```

- `detectConflicts` reporta dos clases de conflicto:
  - **Directos**: entidades del changeset cuyo estado actual ya no es su `after` (alguien las cambió
    después). `fields` son los campos que difieren; vacío y `current: null` si la entidad ya no está.
  - **Colaterales** (`collateral: true`): entidades activas que **no** están en el changeset y que
    revertir borraría por arrastre. Ejemplo: U1 crea la fase X; U2 le agrega una hija y un link X→Y;
    revertir la creación de X borra también la hija y el link. Siempre `fields: ['deleted']`,
    `current` como está hoy y `expected` como la deja revertir (`deleted: true`). Salen de un dry-run
    de `revert` (por eso el tercer parámetro opcional con el `calendar`; por defecto `calendarDays`),
    así que coinciden con lo que `revert` hace. Si el dry-run falla, no hay colaterales: la UI muestra
    el error de `revert`.
  - El campo `collateral` es opcional: los conflictos directos no lo traen (forma compatible con la
    anterior).
- `revert` nunca modifica el original. Vuelve a los `before` **solo en los campos que el original
  cambió**; lo que otro usuario cambió después en otros campos se conserva.
- Revertir una creación es un borrado lógico (con sus descendientes y links); revertir un borrado
  restaura (`update` con `deleted: true → false`).
- Pasa por la cascada: si algo restaurado queda antes de lo que permiten sus predecesoras actuales,
  se empuja. Si restaurar cerraría un ciclo: `cycle`. Si la fase de una tarea restaurada sigue
  borrada: `invalid-parent` (primero hay que revertir ese borrado).
- Un link no se restaura si alguna de sus dos tareas sigue borrada.
- El texto es `"Revirtió: <texto original>"`.
- `buildChangeset(original, next, { project, summary, reverts? }, ctx)` arma un changeset a partir de
  dos estados (lo usan las acciones; está exportado por si hace falta).

### Otras

- `topologicalOrder(state)`: ids de las tareas activas en orden de planificación, o `null` si hay ciclo.
- `buildGraph(state)`: índices (`children`, `incoming`, `outgoing`, `ancestors`, `descendants`…).
- `summarySpan(state, id)`: rango derivado de una fase con hijas.
- `sortBetween(prev, next)`: un `sort` para insertar entre dos hermanas (reordenar sin tocar a las demás).
- `countTasksByAssignee(tasks, memberIds)`: `{ byAssignee: Map<userId, n>, unassigned }`. Cuenta las tareas e hitos
  activos (terminados o no) de cada miembro; las fases no cuentan. Un responsable que no está en `memberIds`
  cuenta como sin asignar. Un miembro sin tareas no aparece en `byAssignee` (quien dibuja la leyenda le pone 0).

### Changesets

```ts
interface ChangesetDraft {
  id: string; project: string; user: string;
  summary: string;               // "Movió «Diseño UI» +3 días (afectó 5 tareas)"
  changes: Change[];             // { entity, id, op: 'create'|'update'|'delete', before, after }
  reverts: string | null;
}
```

- `before`/`after` son snapshots completos **sin `version`**. `create` tiene `before: null`;
  `delete` es borrado lógico (`after.deleted === true`).
- **Orden estable**: primero tareas creadas (padres antes que hijas), después el resto de las tareas
  por id, después los links por id. En ese orden se puede mandar el batch.
- Textos: `Creó la tarea|fase|el hito «X»`, `Movió «X» +3 días`, `Cambió la duración de «X» a 5 días`,
  `Cambió las fechas de «X»`, `Renombró «X» a «Y»`, `Cambió el avance de «X» a 50%`,
  `Cambió el responsable de «X»`, `Quitó el responsable de «X»`, `Convirtió «X» en hito`,
  `Movió «X» a la fase «F»`, `Sacó «X» de «F»`, `Reordenó «X»`, `Editó «X»`, `Borró «X» y 3 tareas más`,
  `Vinculó «A» → «B»`, `Desvinculó «A» → «B»`, `Revirtió: …`. El sufijo ` (afectó N tareas)` cuenta las
  tareas tocadas además de la principal. El nombre del usuario no va: la UI lo muestra aparte.
- Los nombres de tareas van entre comillas latinas « » (docs/ui-ux.md §9.1), en los resúmenes y en los
  mensajes de error del dominio (`quote` de `errors.ts`).

## Reglas de cascada

1. **Finish-to-start sin lag**. Una sucesora arranca, como mínimo, en `calendar.nextStart(fin)` de su
   **última** predecesora (con días corridos, el mismo día del `end` exclusivo).
2. **Solo empuja hacia adelante.** Mover una predecesora hacia atrás, acortarla o borrar un link no
   tira a nadie para atrás.
3. **Conserva la duración** de la tarea empujada (en unidades del calendario). Un milestone sigue con
   duración 0.
4. **Una vez cada tarea**: orden topológico sobre el grafo de planificación (abajo).
5. **Solo lo alcanzable** desde lo que cambió el usuario. Lo demás no se toca.
6. **Fases derivadas**: `start`/`end` de una fase con hijas activas = min/max de sus hijas,
   recalculado hacia arriba hasta la raíz. Una fase sin hijas se comporta como una tarea.
7. **Mover una fase** (`move-task`, o cambiar su `start`) mueve a todas sus descendientes con el mismo
   delta y después propaga a las sucesoras de cualquiera de ellas. Hacia atrás, el bloque se frena
   entero en la fecha mínima que le imponen sus predecesoras (no se comprimen las hijas). Redimensionar
   una fase con hijas es `invalid-dates`, por cualquiera de los dos bordes y con el mismo mensaje
   ("Las fechas de «F» se calculan a partir de sus tareas…"): cambiar solo el `end`, o cambiar el
   `start` mandando el `end` actual (`{ start: nuevo, end: span.end }`, lo que manda el adapter al
   soltar el borde de inicio). `{ start }` solo, o con otro `end`, es mover el bloque.
8. **Las tareas y links borrados no participan** (ni como predecesoras ni en el rango de una fase).

### Decisiones

- **Una tarea movida antes del fin de su predecesora vuelve a la fecha mínima** (auto-scheduling).
  El changeset refleja la posición final; si queda donde estaba, es `no-changes`.
- **Links hacia y desde fases: se permiten** (SVAR los dibuja).
  - Fase como predecesora: termina cuando termina su última hija.
  - Fase como sucesora: la restricción **se hereda** a todas sus descendientes (como en MS Project).
    Una fase empujada empuja a las hijas que arrancarían antes de la fecha mínima; las que ya
    arrancan después no se mueven. Una hija nueva o movida dentro de esa fase también respeta la
    fecha mínima.
  - Se rechazan los links entre una tarea y su fase (a cualquier nivel): `link-to-ancestor`.
  - El grafo de planificación tiene dos nodos por tarea, inicio y fin. Aristas: `fin(P) → inicio(X)`
    por cada link; `inicio(F) → inicio(hija)` y `fin(hija) → fin(F)` por cada fase; `inicio → fin` en
    una tarea sin hijas. Un ciclo en ese grafo es un ciclo de dependencias aunque pase por fases
    (por ejemplo, `C1 ∈ F1`, `C2 ∈ F2`, `C1 → F2` y `C2 → F1`), y se rechaza.
- **Solo las fases (`summary`) pueden contener tareas.** Reparent a una tarea o a un hito es
  `invalid-parent`; a sí misma o a una descendiente, `hierarchy-cycle`; si el reparent cerraría un
  ciclo de dependencias (por ejemplo, `F → X` y meter `X` en `F`), `cycle`. Se recalculan la fase
  vieja y la nueva, y la tarea queda al final de sus nuevas hermanas salvo que venga un `sort`.
- **Cambiar el tipo**: a milestone ⇒ `end = start`; de milestone a tarea o fase ⇒ 1 día; una fase con
  hijas no puede dejar de ser fase (`invalid-type`); una fase sin hijas sí.
- **Fechas al editar**: cambiar solo `start` mueve la tarea (conserva la duración); cambiar `end` la
  alarga o acorta; un milestone ignora el `end` que le manden.
- **Crear**: por defecto tarea de 1 día, avance 0, al final de sus hermanas. `parent: ''` y
  `assignee: ''` (lo que manda PocketBase para una relación vacía) se toman como `null`.
- **Borrar** una tarea borra lógicamente sus descendientes y todos los links que tocan a alguna, en el
  mismo changeset. La fase que la contenía se recalcula.
- **Crear un link que existía borrado lo restaura** (`update`, mismo id): la base tiene un índice
  único `source + target`.
- **Sin cambios ⇒ sin changeset**: `no-changes`.
- **El avance de una fase no se deriva** en v1: se guarda el que se edite.

## v2: cómo enchufar un calendario de días hábiles

`propagate`, las acciones y `revert` hacen toda la aritmética a través de `ctx.calendar`:

```ts
interface Calendar {
  addDays(date, days): DateOnly;       // mover una tarea `days` unidades (puede ser negativo)
  diffDays(end, start): number;        // unidades en [start, end): la duración (negativo si end < start)
  snapStart(date): DateOnly;           // primer día >= date en que se puede arrancar
  nextStart(predecessorEnd): DateOnly; // inicio mínimo de una sucesora finish-to-start
  endFor(start, duration): DateOnly;   // fin exclusivo de una tarea de `duration` unidades
}
```

Un calendario de días hábiles (con feriados) es otra implementación de esta interfaz, construida a
partir de la configuración del proyecto, que se pasa en el contexto:

```ts
const ctx = { calendar: workingDays({ weekend: [0, 6], holidays }), newId, userId };
```

Reglas para que todo siga funcionando sin tocar `propagate`:

- `endFor` devuelve **el día civil siguiente al último día hábil** (no el próximo día hábil). Así el
  fin inclusivo para mostrar sigue siendo `end - 1` día civil y `toDisplayEnd` no cambia, y SVAR
  dibuja la barra hasta el último día hábil.
- `nextStart` y `snapStart` saltan fines de semana y feriados.
- `diffDays` cuenta días hábiles y es negativo si `end < start`.
- La "duración que se conserva" pasa a ser en días hábiles sin cambiar nada más.

`tests/core/scheduling.test.ts` tiene un doble de test de lunes a viernes que muestra que la cascada
funciona con otro calendario. **No es la implementación de v2** (días hábiles y feriados están en
`docs/v2-backlog.md`). Para lag u otros tipos de link (también v2), `Link.type` ya es un `select` y
el punto de extensión es `requiredStart` en `propagate.ts`.
