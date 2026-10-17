# `src/gantt` — Gantt y Lista sobre SVAR React Gantt 2.8.1 y Grid 2.7.6 (MIT)

Es el único lugar que importa `@svar-ui/react-gantt` y `@svar-ui/react-grid` (AGENTS §8.1). Las pantallas usan
`GanttView`, `ListView` y `GanttToolbar` con props del dominio: ningún tipo de SVAR sale de acá. La superficie de SVAR
está en [`SVAR_SURFACE.md`](../../SVAR_SURFACE.md) y las extensiones en [`EXTENSIONS.md`](../../EXTENSIONS.md) (E-05
a E-17). El aspecto, en [`docs/ui-ux.md`](../../docs/ui-ux.md) §6.6, §6.7 y §7.

```ts
import { GanttToolbar, GanttView, type GanttViewHandle, ListView, newTaskAction, useDeleteTask } from '@/gantt';
```

| Archivo | Qué tiene |
|---|---|
| `GanttView.tsx` | El Gantt: tema, locale, snapshot, suscripción al store, handlers, selección, menú contextual, handle |
| `ListView.tsx` | La Lista (SVAR Grid en árbol) con edición inline que pasa por /core |
| `GanttToolbar.tsx` | Zoom, colores (Tipo / Responsable), Hoy y expandir / colapsar fases (`GanttToolbar` o `useGanttToolbarItems`) |
| `colors.ts` | Colores por responsable: color de cada miembro (`ownerColors`) y clases de la barra (`barColor`) |
| `OwnerLegend.tsx` | Leyenda "Tareas por persona" del modo por responsable (`GanttOwnerLegend`) |
| `taskMenu.tsx` | Menú contextual de tareas (Gantt y Lista) y `useDeleteTask` (borrar con confirmación si tiene tareas) |
| `commands.ts` | Intención del usuario → `Action` (tarea nueva debajo o dentro, meter en / quitar de la fase, convertir) |
| `templates/TaskBar.tsx` | Template de barra: tarea, fase (corchete) e hito (rombo) |
| `columns.tsx` | Columnas de la grilla del Gantt y sus celdas |
| `zoom.ts` | Escalas por zoom en español, fines de semana y hoy (`highlightDay`) |
| `locale-es.ts` | Textos en español de Gantt y Grid (`GANTT_LOCALE_ES`, se aplica con `LocaleTexts` de `/src/ui`) |
| `bridge.ts` | Store → SVAR: espejo, reconciliación por id, snapshot de carga |
| `handlers/` | Un archivo por acción de SVAR, registrados en `registerHandlers(api, deps)` |
| `mapping.ts` | Conversiones SVAR ↔ dominio (también las celdas de la Lista). Único lugar con `Date` |
| `config.ts` | Props MIT (`MitGanttProps`), envoltorios de template, celdas, encabezados y escalas |
| `storeContext.ts` | Store, selección y modo de color del Gantt para templates y celdas (`useGanttStore`, `useMember`, `GanttColorContext`, `useBarColor`, `useOwnerColor`) |
| `useCompact.ts` | Grilla reducida cuando el contenedor mide menos de 600 px |
| `types.ts` | Tipos públicos en términos del dominio |
| `gantt.css` | Contenedor, variables `--wx-*` desde `--app-*` y clases propias (barra, celdas, Lista). Sin clases `.wx-*` |
| `overrides.css` | Clases de SVAR que hace falta tocar (EXTENSIONS E-13 a E-15), también la línea de hoy. Único lugar con `.wx-*` |

## Cómo lo monta la pantalla del proyecto (6b)

```tsx
const gantt = useRef<GanttViewHandle>(null);
const deleteTask = useDeleteTask(useProject);          // confirma si es una fase con tareas (§6.6.1)

<Toolbar ariaLabel="Acciones del proyecto" items={[
  { id: 'new', label: 'Nueva tarea', icon: 'plus', variant: 'primary', onClick: () => create('task') },
  { id: 'phase', label: 'Fase', onClick: () => create('summary') },
  { id: 'milestone', label: 'Hito', onClick: () => create('milestone') },
  { type: 'spacer' },
  ...useGanttToolbarItems({ gantt }),                 // Hoy, Expandir fases, Colapsar fases
]} />

<div style={{ flex: 1, minHeight: 0 }}>              {/* el contenedor tiene que tener alto */}
  {search.view === 'gantt' ? (
    <GanttView
      ref={gantt}
      zoom={search.zoom}                              // 'day' | 'week' | 'month'
      selectedTaskId={search.task ?? null}            // la selección viene de la URL
      onSelectTask={(task) => onSearchChange({ task })}
      onOpenTask={(id) => openDrawer(id)}             // doble clic, Enter, "Abrir detalle": TaskDrawer
      onDeleteTask={(id) => void deleteTask(id)}      // Backspace / Ctrl+D / "Eliminar"
      readonly={project.archived}
    />
  ) : (
    <ListView
      selectedTaskId={search.task ?? null}
      onSelectTask={(task) => onSearchChange({ task })}
      onOpenTask={(id) => openDrawer(id)}
      onDeleteTask={(id) => void deleteTask(id)}
      readonly={project.archived}
    />
  )}
</div>
```

`create(type)` (toolbar de la 6b, §6.6): `useProject.getState().dispatch(newTaskAction(state, projectId, { type,
below: search.task }))`; con la tarea creada (`changeset.changes` → `create`) se la selecciona en la URL y se abre el
drawer. Es lo mismo que hace "Nueva tarea debajo" del menú.

Si la 6b prefiere el zoom dentro de la toolbar en vez del header: `useGanttToolbarItems({ gantt, zoom, onZoomChange })`
o `<GanttToolbar gantt={gantt} zoom={…} onZoomChange={…} />` agregan el segmentado Día / Semana / Mes.

## `GanttView`

| Prop | Tipo | |
|---|---|---|
| `zoom` | `GanttZoom` | Obligatoria. Cambiarla re-inicializa SVAR (conserva datos y selección) |
| `selectedTaskId` | `string \| null` | Si cambia desde afuera, el Gantt la selecciona y la muestra (scroll). No avisa de vuelta |
| `onSelectTask` | `(id) => void` | El usuario seleccionó (clic, flechas, clic derecho, alta, "Nueva tarea" del menú). Selección siempre simple |
| `onOpenTask` | `(id) => void` | Doble clic en barra o fila, "Abrir detalle" del menú y la tarea recién creada desde el menú. El editor de SVAR no se abre nunca |
| `onDeleteTask` | `(id) => void` | Si está, Backspace / Ctrl+D / "Eliminar" se delegan (la pantalla confirma y despacha). Si no: Backspace despacha directo y el menú usa `useDeleteTask` |
| `readonly` | `boolean` | Sin arrastres, altas, links ni bajas; el menú ofrece solo "Abrir detalle" |
| `colorBy` | `GanttColorBy` (`'type' \| 'owner'`) | Por defecto `'type'`. `'owner'` pinta tareas e hitos con el color de su responsable (`PERSON_COLORS` por orden de miembros), las sin responsable "vacías" y las fases neutras (docs/ui-ux.md §7.6). Va por contexto: cambiarlo no re-inicializa SVAR |
| `taskTemplate` | `ComponentType<GanttBarProps>` | Por defecto `TaskBar`. `{ task: GanttTaskView, width, height }` |
| `columns` | `readonly GanttColumn[]` | Por defecto `GANTT_COLUMNS` (Nombre, Responsable, Inicio, Fin inclusivo); con el contenedor < 600 px, `GANTT_COLUMNS_COMPACT` (Nombre). `GANTT_COLUMNS_FULL` suma Duración y Avance. `id: 'text'` es el árbol (sin `cell`). `headerIcon` pone un ícono como título |
| `zoomLevels` | `Partial<Record<GanttZoom, GanttZoomLevel>>` | Por defecto `ZOOM_LEVELS` (`zoom.ts`) |
| `highlightDay` | `(date: DateOnly) => string` | Por defecto `highlightDay` de `zoom.ts` (fines de semana y hoy). Solo escalas por día |
| `onContextMenu` | `(target: GanttContextTarget) => void` | Si se pasa, reemplaza al menú propio: `{ taskId \| null, x, y, anchor }` (sobre una tarea, además la selecciona) |
| `ref` | `Ref<GanttViewHandle>` | `scrollToDate(date)`, `scrollToToday()` (centra hoy), `expandAll()`, `collapseAll()` |
| `store` | `ProjectStore` | Por defecto `useProject`. Los tests pasan uno de `createProjectStore` con un transport falso |
| `onApi` | — | Interno, solo para los tests de contrato |

**Pasar valores estables** (constantes de módulo o memoizados) en `taskTemplate`, `columns`, `zoomLevels` y
`highlightDay`: un valor nuevo en cada render re-inicializa SVAR. Filas de 36 px y escala de 2 × 28 px (`ROW_HEIGHT`,
`SCALE_HEIGHT`). Grilla de 360 px (200 compacta), redimensionable con el separador.

`useGanttStore()` devuelve el store que usa el Gantt (para que un template lea, por ejemplo, `selectMembersById`).

`GanttOwnerLegend` (`{ store? }`) es la leyenda del modo por responsable: cada miembro con su color y cuántas tareas
e hitos activos tiene (`countTasksByAssignee` de /core), y "Sin asignar" si hay. La pantalla la pone debajo de la
toolbar con `color=owner`. `useGanttToolbarItems` suma el segmentado **Colores: Tipo / Responsable** si recibe
`colorBy` y `onColorByChange`.

## `ListView`

| Prop | Tipo | |
|---|---|---|
| `selectedTaskId` | `string \| null` | Selección de afuera (la URL): la fila se selecciona y se muestra |
| `onSelectTask` | `(id) => void` | Clic o flechas sobre una fila, clic derecho |
| `onOpenTask` | `(id) => void` | Doble clic en una celda que no se edita (Tipo, Duración, Predecesoras, fechas de una fase), "Abrir detalle" |
| `onDeleteTask` | `(id) => void` | Supr / Backspace / "Eliminar". Si no está, `useDeleteTask` |
| `readonly` | `boolean` | No se edita nada |
| `store`, `onApi` | | Como en `GanttView` |

- Columnas (§6.7): Nombre (árbol, fases en 600), Tipo (glifo), Inicio, Fin (inclusivo), Duración ("5 d"), Responsable
  (avatar + nombre), Avance (barra + "%"), Predecesoras. Con el contenedor < 600 px: Nombre, Fin y Avance.
- Edición inline con doble clic, F2 o Enter (Esc cancela): Nombre, Inicio, Fin (no en hitos ni fases con tareas),
  Responsable y Avance (solo tareas). Cada edición es un `update-task` de /core (un changeset); si /core rechaza, la
  celda queda como estaba y se avisa con el texto de /core. Fecha y responsable se guardan al elegir.
- Refleja cualquier cambio del store (otros usuarios, rollback, toolbar, drawer): arma filas nuevas y conserva
  selección y fases cerradas.

## Qué hace con cada interacción (todas las decide /core)

| El usuario… | SVAR emite | /core |
|---|---|---|
| arrastra una barra | `update-task {diff}` al soltar | `update-task {start, end}` → cascada |
| redimensiona el fin / el inicio | `update-task {diff}` con `end` / `start` | `{end}` / `{start, end}` (conserva el fin). En una fase con hijas, los dos bordes se rechazan con aviso y la barra vuelve (SVAR 2.8.1 MIT igual no muestra bordes de resize en una `summary`: arrastrarla desde el borde la mueve) |
| arrastra el avance | `update-task {progress, inProgress}` | solo el final |
| une el final de una barra con el inicio de otra | `add-link` | `create-link` (ciclos, fase ancestro, duplicados: aviso) |
| une otros extremos | `add-link` con `s2s`/`e2e`/`s2e` | se rechaza con aviso (v2) |
| borra una flecha | `delete-link` | `delete-link` |
| arrastra una fila | `move-task {inProgress}` | `update-task {parent, sort}` al soltar; si rechaza, la fila vuelve |
| Backspace / Ctrl+D | `delete-task` | `delete-task` (o `onDeleteTask`) |
| "+" de la grilla (si una columna `add-task` existiera) | `add-task` | `create-task` con el id del dominio |
| doble clic | `show-editor` | — (`onOpenTask`) |
| Ctrl+C / Ctrl+X / Ctrl+V | `hotkey` | bloqueado |
| Ctrl+Z / Ctrl+Y | — (en MIT no llegan al `hotkey`: solo se registran con `undo`, PRO) | los atajos de Deshacer / Rehacer los maneja la pantalla del proyecto (`useProjectShortcuts`), con la pila de `core/sync/undo.ts` |

Errores del dominio: aviso en `useNotifications` con el texto de /core (`no-changes` no avisa). Si el servidor
rechaza el guardado, el sync engine avisa y deshace; el Gantt lo refleja.

## Cómo se mantiene SVAR al día

- **Carga** (`lastChange.origin === 'load'`: abrir, resincronizar al reconectar): SVAR se re-inicializa con un snapshot
  de las tareas visibles y los links activos (como re-montar, pero conserva scroll y apertura de fases).
- **Cualquier otro cambio** (`local` de la toolbar o el TaskDrawer, `remote`, `rollback`, `reload`): se reconcilian
  los ids de `lastChange` (más las hijas y los links de las tareas que cambiaron) con `api.exec(..., { __fromCore })`.
  Lo que un handler ya re-emitió no se repite (espejo por identidad).
- **Fases:** a una fase con hijas no se le pasan fechas; SVAR las deriva con la misma regla que /core (min/max). En
  pantalla una fase nunca contradice a sus tareas.
- **Tema:** cambia con `useThemePreference()` (Willow / WillowDark, `fonts={false}`) y re-monta el Gantt.

## Notas para las fases siguientes

- **Hoy.** No es un `marker` (en MIT `isCommunity()` los anula): sale de `highlightDay`, que SVAR aplica solo a
  escalas por día. Por eso el zoom Semana tiene una fila de días; en Mes, hoy se marca solo en la escala.
- **6b.** Las acciones de la toolbar y del TaskDrawer van directo a `useProject.getState().dispatch(...)`: el Gantt y la
  Lista las muestran solos. "Nueva tarea / Fase / Hito" con `newTaskAction`; borrar con `useDeleteTask`.
- **Pendiente de /core.** La spec (§6.6.1) dice que el avance de una fase se muestra calculado; /core hoy no lo
  calcula: el Gantt y la Lista muestran el guardado y no dejan editarlo.
