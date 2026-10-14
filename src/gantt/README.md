# `src/gantt` — adapter de SVAR React Gantt 2.8.1 (MIT)

Es el único lugar que importa `@svar-ui/react-gantt` y `@svar-ui/react-grid` (AGENTS §8.1). Las pantallas usan
`GanttView` con props del dominio: ningún tipo de SVAR sale de acá. La superficie de SVAR está en
[`SVAR_SURFACE.md`](../../SVAR_SURFACE.md) y las extensiones en [`EXTENSIONS.md`](../../EXTENSIONS.md) (E-05 a E-11).

```ts
import { GanttView, type GanttViewHandle } from '@/gantt';
```

| Archivo | Qué tiene |
|---|---|
| `GanttView.tsx` | El componente público: tema, snapshot, suscripción al store, handlers, selección, menú contextual |
| `bridge.ts` | Store → SVAR: espejo, reconciliación por id, snapshot de carga |
| `handlers/` | Un archivo por acción de SVAR, registrados en `registerHandlers(api, deps)` |
| `mapping.ts` | Conversiones SVAR ↔ dominio. Único lugar con `Date` |
| `config.ts` | Props MIT (`MitGanttProps`), escalas y columnas por defecto, envoltorios de template, celdas y escalas |
| `types.ts` | Tipos públicos en términos del dominio |
| `gantt.css` | Solo alto del contenedor (`.gantt-host`). Lo visual va en `overrides.css` (Fase 5b) |

## `GanttView`

```tsx
<div style={{ height: '100%' }}>           {/* el contenedor tiene que tener alto */}
  <GanttView
    zoom={search.zoom}                      // 'day' | 'week' | 'month'
    selectedTaskId={search.task ?? null}    // la selección viene de la URL
    onSelectTask={(task) => onSearchChange({ task })}
    onOpenTask={(id) => openDrawer(id)}     // doble clic: TaskDrawer (6b)
    onDeleteTask={(id) => confirmAndDelete(id)} // opcional: Backspace / Ctrl+D
    readonly={project.archived}
    ref={ganttRef}                          // GanttViewHandle: scrollToDate (botón "Hoy")
  />
</div>
```

| Prop | Tipo | |
|---|---|---|
| `zoom` | `GanttZoom` | Obligatoria. Cambiarla re-inicializa SVAR (conserva datos y selección) |
| `selectedTaskId` | `string \| null` | Si cambia desde afuera, el Gantt la selecciona y la muestra (scroll). No avisa de vuelta |
| `onSelectTask` | `(id) => void` | El usuario seleccionó (clic, flechas, clic derecho, alta). Selección siempre simple |
| `onOpenTask` | `(id) => void` | Doble clic en barra o fila. El editor de SVAR no se abre nunca |
| `onDeleteTask` | `(id) => void` | Si está, Backspace / Ctrl+D se delegan (la pantalla confirma y despacha `delete-task`). Si no, el Gantt despacha el borrado directo |
| `readonly` | `boolean` | Sin arrastres, altas, links ni bajas |
| `taskTemplate` | `ComponentType<GanttBarProps>` | **5b.** Contenido de la barra: `{ task: GanttTaskView, width, height }` |
| `columns` | `readonly GanttColumn[]` | **5b.** `{ id, header, width \| flexgrow, align, text?(task), cell? }`. `id: 'text'` es el árbol (sin `cell`) |
| `zoomLevels` | `Partial<Record<GanttZoom, GanttZoomLevel>>` | **5b.** `{ scales: GanttScale[], cellWidth }`. `format` string de SVAR o `(start, next) => string` con `"YYYY-MM-DD"` |
| `highlightDay` | `(date: DateOnly) => string` | **5b.** Clase CSS del fondo de un día (fines de semana, hoy). Solo escalas por día |
| `onContextMenu` | `(target: GanttContextTarget) => void` | **5b/6b.** Clic derecho o tecla Menú: `{ taskId \| null, x, y, anchor }`. Sobre una tarea, además la selecciona. Abrir el `ContextMenu` de `/src/ui` con su `ref.open({x, y}, ctx, anchor)` |
| `ref` | `Ref<GanttViewHandle>` | `scrollToDate(date)` |
| `store` | `ProjectStore` | Por defecto `useProject`. Los tests pasan uno de `createProjectStore` con un transport falso |
| `onApi` | — | Interno, solo para los tests de contrato |

**Pasar valores estables** (constantes de módulo o memoizados) en `taskTemplate`, `columns`, `zoomLevels` y
`highlightDay`: un valor nuevo en cada render re-inicializa SVAR.

`useGanttStore()` devuelve el store que usa el Gantt (para que un template lea, por ejemplo, `selectMembersById`).

Por defecto: `DEFAULT_COLUMNS` (Nombre, Inicio, Fin inclusivo) y `DEFAULT_ZOOM_LEVELS` (día 40 px, semana y mes
120 px), básicos; los afina la 5b según `docs/ui-ux.md` §7. Filas de 36 px y escala de 28 px (`ROW_HEIGHT`,
`SCALE_HEIGHT`).

## Qué hace con cada interacción (todas las decide /core)

| El usuario… | SVAR emite | /core |
|---|---|---|
| arrastra una barra | `update-task {diff}` al soltar | `update-task {start, end}` → cascada |
| redimensiona el fin / el inicio | `update-task {diff}` con `end` / `start` | `{end}` / `{start, end}` (conserva el fin) |
| arrastra el avance | `update-task {progress, inProgress}` | solo el final |
| une el final de una barra con el inicio de otra | `add-link` | `create-link` (ciclos, fase ancestro, duplicados: aviso) |
| une otros extremos | `add-link` con `s2s`/`e2e`/`s2e` | se rechaza con aviso (v2) |
| borra una flecha | `delete-link` | `delete-link` |
| arrastra una fila | `move-task {inProgress}` | `update-task {parent, sort}` al soltar; si rechaza, la fila vuelve |
| Backspace / Ctrl+D | `delete-task` | `delete-task` (o `onDeleteTask`) |
| "+" de la grilla (si una columna `add-task` existiera) | `add-task` | `create-task` con el id del dominio |
| doble clic | `show-editor` | — (`onOpenTask`) |
| Ctrl+C / Ctrl+X / Ctrl+V | `hotkey` | bloqueado |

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

- **5b.** La línea de "Hoy" no puede ser un `marker` (en MIT `isCommunity()` los anula): usar `highlightDay` o una
  capa propia. Los textos de SVAR ("New task", escalas en inglés de la grilla) los cubre el `locale-es` de la 5b.
- **6b.** Las acciones de la toolbar y del TaskDrawer van directo a `useProject.getState().dispatch(...)`: el Gantt las
  muestra solo. Para "Nueva tarea" con selección, despachar `create-task` y pasar el id nuevo a la URL
  (`selectedTaskId`).
