# SVAR_SURFACE.md — superficie de SVAR que usamos

Todo lo que la app usa de SVAR: componentes, props, eventos, métodos, contextos, clases CSS y variables. Se actualiza
en el mismo cambio que agrega un uso (AGENTS §8.4). En un upgrade (§8.5) se contrasta este archivo con el changelog.

- Edición: **MIT únicamente**. Nada de lo listado es PRO.
- Fuente de verdad: los `.d.ts` instalados; cuando la skill documenta algo que los tipos no declaran, se marca con
  **(doc)** y está registrado en `EXTENSIONS.md` E-04.
- Dónde se importa: `@svar-ui/react-core`, `react-menu`, `react-toolbar` y `core-locales` solo en `src/ui`;
  `react-gantt` y `react-grid` solo en `src/gantt`. Los tests de contrato (`tests/svar-contract/`) también importan
  `@svar-ui/react-gantt` y `@svar-ui/react-grid` (tipos y `api`): está permitido, porque verifican esta superficie.
  `@svar-ui/gantt-locales` y `grid-locales` (dependencias de react-gantt y react-grid, no directas) no se importan:
  el test de locale lee sus `en.js` instalados con `import.meta.glob` para comparar las claves.

## Versiones

| Paquete | Versión | Usado en |
|---|---|---|
| `@svar-ui/react-core` | 2.6.1 | `src/ui` |
| `@svar-ui/react-menu` | 2.6.1 | `src/ui/Menu.tsx` |
| `@svar-ui/react-toolbar` | 2.6.1 | `src/ui/Toolbar.tsx` |
| `@svar-ui/core-locales` | 2.6.1 | `src/ui/locale.ts` |
| `@svar-ui/react-gantt` | 2.8.1 | `src/gantt` |
| `@svar-ui/react-grid` | 2.7.6 | `src/gantt/ListView.tsx` (Lista) y su CSS (también lo usa la grilla del Gantt) |
| `@svar-ui/gantt-locales` | 2.8.1 | no se importa: `src/gantt/locale-es.ts` traduce todas sus claves |
| `@svar-ui/grid-locales` | 2.7.5 | ídem (la versión que trae react-grid 2.7.6) |

---

## Core (`@svar-ui/react-core`)

### Componentes y props

| Componente | Props que usamos | Eventos | Wrapper |
|---|---|---|---|
| `Willow`, `WillowDark` | `fonts={false}`, `children` | — | `ThemeProvider` |
| `Locale` | `words` | — | `AppProviders`, `LocaleTexts` (anidado: extiende el de arriba) |
| `Globals` | `children` | — (ver `context.helpers`) | `AppProviders`, `useNotify` |
| `Portal` | `children` | — | `Modal`, `Drawer`, `Menu`, `ContextMenu` |
| `Button` | `type` (`primary` \| `danger`), `css`, `title`, `disabled`, `children` | `onClick(ev)` | `Button`, `IconButton` |
| `Text` | `id`, `value`, `type` (`text` \| `password` \| `number`), `placeholder`, `disabled`, `readonly`, `error`, `focus`, `select`, `clear`, `icon`, `css` (`wx-icon-left`) | `onChange({ value, input? })` | `TextInput`, `NumberInput` |
| `TextArea` | `id`, `value`, `placeholder`, `disabled`, `readonly`, `error` | `onChange({ value, input? })` | `TextArea` |
| `DatePicker` | `id`, `value: Date`, `format` (función), `editable` (función texto → Date \| null), `clear`, `buttons` (`['today']` \| `['clear','today']`), `placeholder`, `disabled`, `error` | `onChange({ value: Date \| null })` | `DateInput` |
| `Select` | `id`, `value`, `options: {id,label}[]`, `placeholder`, `disabled`, `error` | `onChange({ value })` | `Select` |
| `Combo` | `id`, `value`, `options`, `placeholder`, `disabled`, `error`, `clear`, `css`, `children({ option })` **(doc)** | `onChange({ value })` | `UserPicker` |
| `MultiCombo` | `id`, `value[]`, `options`, `placeholder`, `disabled`, `error`, `checkboxes`, `children({ option })` **(doc)** | `onChange({ value[] })` | `UserPicker multiple` |
| `Checkbox` | `id`, `label`, `value`, `disabled` | `onChange({ value })` | `Checkbox` |
| `Segmented` | `value`, `options: {id,label,icon}[]` | `onChange({ value })` | `SegmentedControl` |
| `Tabs` | `value`, `options: {id,label,icon}[]` | `onChange({ value })` | `Tabs` |
| `Modal` | `buttons={false}`, `children` | `onCancel()` (Esc) | `Modal`, `ConfirmAction` |
| `SideArea` | `children` | `onCancel()` (clic afuera) | `Drawer` |
| `Avatar` | `value: IUser \| IUser[]` (`{id,name,avatar,color}`), `size`, `limit` | — | `Avatar`, `AvatarGroup` |

No usamos: `Material`, `Field` (usamos nuestro `FormField`), `RichSelect`, `Counter`, `Switch`, `Dropdown`, `Popup`,
`Tooltip`, `Calendar` suelto, `ModalArea`, `Pager`, `ColorPicker` y el resto.

### Contextos y helpers

| API | Uso | Nota |
|---|---|---|
| `context.helpers` → `showNotice({ type, text, expire })` | `useNotify` | **(doc)** `core/globals.md`; tipos en `src/ui/internal/svar.ts`. `type`: `success` \| `info` \| `warning` \| `danger`. |
| `context.theme` | no se lee: Portal lo usa para poner la clase del tema | En 2.6.1 se llama `theme` (la skill de Portal dice `skin`). |

No usamos `showModal` (las confirmaciones son `Modal` propio con botones nuestros).

### Locale (`@svar-ui/core-locales`)

- `es`, extendido en `src/ui/locale.ts`: `lang: 'es-AR'`, `core.ok: 'Aceptar'`, `core.cancel: 'Cancelar'`,
  `core['No data']: 'Sin resultados'`, `calendar.clear: 'Borrar'` (el paquete dice "Reinicio"), `calendar.today: 'Hoy'`,
  `calendar.done: 'Listo'`, `formats.dateFormat: '%d/%m/%Y'`. Lunes primer día
  (`weekStart: 1` del paquete).

### Clases CSS documentadas que usamos

- En CSS (`src/ui/components.css`): `.wx-theme`, `.wx-willow-theme`, `.wx-willow-dark-theme`, `.wx-button`,
  `.wx-primary`, `.wx-text`, `.wx-input`, `.wx-error`, `.wx-icon-left`, `.wx-select`, `.wx-textarea`, `.wx-segmented`,
  `.wx-selected`, `.wx-tabs`, `.wx-active`, `.wx-sidearea`, `.wx-notices`, `.wx-avatar`, `.wx-menu`, `.wx-option`,
  `.wx-separator`, `.wx-value`, `.wx-subtext`, `.wx-icon`, `.wx-toolbar`. Todas detrás de una clase propia
  (`EXTENSIONS.md` E-03).
- En JS, para ubicar markup (`EXTENSIONS.md` E-02): `.wx-segmented`, `.wx-tabs`, `.wx-toolbar`, `[data-id="$menu"]`,
  `.wx-option` (react-menu) y `.wx-popup .wx-list` (lista abierta de Combo/MultiCombo, en `svarListOpen`).
- Comportamiento de SVAR del que dependemos: la lista de Combo se cierra con Esc (`listnav`); `SideArea` llama a
  `onCancel` con clic afuera y no lo hace si el clic cae en un popup abierto desde adentro (`clickOutside` de
  lib-dom 0.14.0); `Modal` llama a `onCancel` con Esc y enfoca su fondo al montar; `Portal` agrega la clase del tema.
- Limitaciones de 2.6.1 que el wrapper compensa: `Select` toma `value` solo al montar (se re-monta); `DatePicker` solo
  abre con clic (↓ lo abre desde el wrapper) y no maneja Esc; `Button` no pone `type`; los íconos de cierre de toasts
  y chips son `<i>` sin teclado.

### Clases `wxi-*` (íconos)

Las que mapea `src/ui/Icon.tsx`: `account`, `alert`, `angle-down/left/right/up`, `arrow-left/right`, `calendar`,
`camera`, `check`, `clock`, `close`, `collapse`, `delete-outline`, `dots-h`, `dots-v`, `download`, `drag`,
`edit-outline`, `empty`, `expand`, `external`, `eye`, `filter-outline`, `flag`, `folder`, `indent`,
`information-outline`, `link`, `menu`, `menu-left`, `plus`, `redo`, `refresh`, `search`, `subtask`, `undo`,
`unindent`, `upload`, `view-column`, `view-sequential`, `warning`. Fuente vendoreada: `EXTENSIONS.md` E-01.

### Variables CSS (`src/ui/theme.css`, sección 2)

Se mapean desde `--app-*` en `html .wx-willow-theme, html .wx-willow-dark-theme`:

- Color: `--wx-color-primary`, `-primary-selected`, `-primary-font`, `-secondary`, `-secondary-hover`,
  `-secondary-font`, `-secondary-font-hover`, `-secondary-border`, `-secondary-border-disabled`, `-success`,
  `-warning`, `-info`, `-danger`, `-disabled`, `-disabled-alt`, `-font`, `-font-alt`, `-font-disabled`, `-link`,
  `--wx-background`, `-alt`, `-hover`.
- Tipografía: `--wx-font-family` (también en `:root`, para que nunca se use Open Sans), `--wx-font-size`,
  `-line-height`, `-font-size-md/hd/sm`, `-line-height-md/hd/sm`, `-font-weight`, `-font-weight-md`, `-font-weight-b`.
- Íconos y bordes: `--wx-icon-color`, `-icon-size`, `-icon-border-radius`, `--wx-border-color`, `--wx-border`,
  `-border-radius`, `-radius-major`, `-border-light`, `-border-medium`, `--wx-shadow-light`, `-shadow-medium`,
  `--wx-box-shadow`, `-box-shadow-strong`, `--wx-padding`.
- Inputs: `--wx-input-font-color`, `-background`, `-background-disabled`, `-placeholder-color`, `-border`,
  `-border-focus`, `-border-disabled`, `-border-radius`, `-height`, `-padding`, `-icon-color`,
  `--wx-multicombo-tag-background`, `--wx-checkbox-border-color`, `-border-radius`, `-size`, `-border-width`,
  `--wx-label-font-weight`, `-font-color`.
- Botones: `--wx-button-font-size`, `-font-weight`, `-background`, `-font-color`, `-danger-font-color`, `-border`,
  `-border-radius`, `-height`, `-padding`, `-pressed`, `-primary-pressed`, `-danger-pressed`, `-box-shadow`,
  `-primary-box-shadow`.
- Segmentado, pestañas, switch: `--wx-segmented-background`, `-background-hover`, `-border-radius`, `-padding`,
  `--wx-tabs-background`, `-hover-border`, `-cell-min-width`, `-active-color`, `--wx-switch-background`,
  `-thumb-background`.
- Popups, modal y toasts: `--wx-popup-background`, `-shadow`, `-border`, `-border-radius`, `--wx-modal-background`,
  `-shadow`, `-border`, `-border-radius`, `-width`, `-padding`, `-backdrop`, `-header-font-color`,
  `--wx-notice-background`, `-shadow`, `-border`, `-border-radius`, `-width`, `-margin`, `-padding`, `-font-color`,
  `-type-font-color`, `-icon-color`, `-type-icon-color`.
- Calendario y tooltip: `--wx-calendar-border-radius`, `-cell-size`, `--wx-tooltip-font-color`, `-background`,
  `-border`, `-padding`.

---

## Menu (`@svar-ui/react-menu`)

| API | Uso |
|---|---|
| `Menu` (componente bajo nivel) | `options`, `parent`, `at` (`bottom-start` \| `bottom-end` \| `point`), `left`, `top`, `context`, `css`, `onClick({ option, context })` (con `option: null` al hacer clic afuera) |
| `IMenuOption` | `id`, `text`, `subtext`, `icon`, `css`, `comp: 'separator'`, `disabled` **(doc)** |
| `IMenuOptionClick` | tipo del evento de `onClick` |
| Clases | `.wx-menu`, `.wx-option` (documentadas en la skill) |

No usamos `DropDownMenu`, `ContextMenu`, `ActionMenu`, `MenuBar` ni `registerMenuItem` de SVAR: el disparador y el
contexto los maneja nuestro wrapper para poder dar teclado y foco.

## Toolbar (`@svar-ui/react-toolbar`)

| API | Uso |
|---|---|
| `Toolbar` | `items` |
| `IToolbarItem` | `id`, `comp` (`button` \| `separator` \| `spacer` \| componente propio), `type` (`primary`), `icon`, `text`, `menuText`, `title`, `disabled`, `css`, `handler` |
| Comportamiento | `overflow` por defecto (`menu`): lo que no entra va al botón `[data-id="$menu"]` |
| Clases | `.wx-toolbar` |

---

## Gantt (`@svar-ui/react-gantt`)

Adapter en `src/gantt` (Fase 5a; contrato en `src/gantt/README.md`). La parte visual (template de barra, celdas, locale,
escalas, `overrides.css`, menú y toolbar) es de la Fase 5b. Todo lo de esta sección tiene test de contrato en
`tests/svar-contract/` (`actions`, `api`, `summaries`, `reflect`, `mapping`, `visual`, `menu`), en Chromium con TZ
`America/Santiago`.

### Componentes, tipos y estilos

| API | Uso | Dónde |
|---|---|---|
| `Gantt` | el componente, con las props de abajo | `GanttView.tsx` |
| `Willow`, `WillowDark` | `fonts={false}` siempre (E-01); según `useThemePreference().resolved`. Anidan los de core y grid. Cambiar de tema re-monta el Gantt | `GanttView.tsx` |
| `locateTask(ev, api)` | tarea bajo el puntero para el menú contextual (barra, fila o fila del timeline). Exportado y tipado en los `.d.ts` 2.8.1 | `GanttView.tsx` |
| Tipos | `IApi`, `ITask`, `ILink`, `TID`, `IColumnConfig`, `IScaleConfig` (no salen de `src/gantt`) | todo `src/gantt` |
| CSS | `@svar-ui/react-gantt/style.css` y `@svar-ui/react-grid/style.css`. **Nunca `all.css`**: trae `@font-face` de Roboto y Open Sans apuntando a `cdn.svar.dev` | `GanttView.tsx` |

### Props (todas MIT; lista blanca `MitGanttProps` en `src/gantt/config.ts`)

| Prop | Valor |
|---|---|
| `tasks` | snapshot del dominio (ver campos abajo); se pasa una vez por carga |
| `links` | links activos con las dos tareas visibles |
| `scales` | por zoom (`ZOOM_LEVELS` de `zoom.ts`): `format` función propia en español `(date, next)`, `css(date)` para el período actual |
| `columns` | `IColumnConfig[]` con `id`, `header` (string o `{ text, cell }` con un ícono), `width`/`flexgrow`, `align`, `template(value, row)` o `cell` (`{ row }`) |
| `cellWidth` | por zoom (40 día, 18 por día en semana, 120 por mes) |
| `gridWidth` | 360 (200 si el contenedor mide menos de 600 px). Valor inicial: el usuario lo cambia con el separador |
| `cellHeight` | 36 · `scaleHeight` 28 |
| `lengthUnit` | `'day'` fijo: el `diff` de un arrastre es en días en todos los zooms |
| `durationUnit` | `'day'` |
| `readonly` | proyecto archivado |
| `taskTemplate` | componente `{ data }` (envuelto: el nuestro recibe `GanttBarProps`; usa `$w`, `$h`). Por defecto `TaskBar` (E-12) |
| `highlightTime(date, unit)` | clase CSS por día (envuelta: la nuestra recibe `"YYYY-MM-DD"`; solo `unit === 'day'`). Por defecto `wx-weekend` y `gantt-today` (E-14). SVAR la aplica a las celdas de la escala y del fondo |
| `init(api)` | estable (`useCallback`): si cambia, SVAR re-inicializa su store |

**Cualquier cambio de identidad de una prop de configuración re-inicializa el store de SVAR** (`dataStore.init`): todo
se memoiza. La re-inicialización conserva el scroll (`preserveLayout`) pero borra la selección (el adapter la re-aplica).
`init` corre una sola vez, en un `useEffect` después del primer render.

No usamos (PRO o innecesario): `schedule`, `criticalPath`, `baselines`, `undo`, `calendar(s)`, `splitTasks`, `summary`,
`markers` (en MIT `isCommunity()` los anula: la línea de "Hoy" no puede ser un marker), `resources`, `assignments`,
`groupBy`, `wbs`, `placeholderRow`, `unscheduledTasks`, `inactiveTasks`, `slack`, `deadlines`, `progressLine`,
`sCurve`, `rollups`, `projectStart/End`, `zoom` (Ctrl+rueda), `selected`/`activeTask` (la selección va por acción),
`start`/`end` (escala automática), `inclusiveEnd`, `cellBorders`, `displayMode`. Tampoco `Toolbar`, `ContextMenu`,
`Editor`, `Tooltip` ni `HeaderMenu` de react-gantt: lo que no es barra ni grilla se arma con `/src/ui` (E-17).

### Datos

- **Tarea:** `id` (el del dominio, string), `text`, `type` (`task` | `summary` | `milestone`), `start: Date`,
  `end: Date` (exclusivo; un hito va sin `end`: SVAR lo normaliza a `duration: 0`), `progress`, `parent` (`0` = raíz),
  `open` (fases), `assignee` (campo propio; `ITask` acepta claves extra). **Nunca `duration`**: si viene, SVAR recalcula
  `end` con ella. A una fase con hijas no se le pasan `start`/`end`: SVAR las deriva (`parseTreeDates`).
- **Link:** `id`, `source`, `target`, `type: 'e2s'` (finish-to-start).
- Fechas: `Date` locales; conversión solo en `src/gantt/mapping.ts`.

### Acciones interceptadas (payload real de 2.8.1)

Patrón AGENTS §8.3: el intercept decide con /core y devuelve `false`; lo que decidió /core se re-emite con la marca
propia `__fromCore: true`, que todos los intercepts dejan pasar. Nunca se reutiliza `eventSource` (`'remote'` saltea
todo recálculo).

| Acción | Payload que emite SVAR | Qué hace el adapter |
|---|---|---|
| `update-task` (soltar una barra) | `{ id, diff, task: { start, end } }` con las fechas **previas**; al redimensionar, solo `start` o solo `end`. Durante el arrastre solo hay `drag-task` | `update-task` de /core con las fechas del dominio desplazadas `diff` días |
| `update-task` (avance) | `{ id, task: { progress }, inProgress: true }` varias veces y uno final `inProgress: false` | pasa en curso; persiste el final |
| `update-task` (grilla, editor) | `{ id, task: <la tarea entera> }` | a /core van solo los campos que cambiaron |
| `update-task` (interno) | trae `eventSource` (`update-task`, `add-task`, `move-task`, `delete-task`…): derivar una fase, mover sus hijas, normalizar | pasa sin persistir |
| `drag-task` | `{ id, left, width, inProgress: true, start? }`; filas: `{ id, top, inProgress }`; al soltar sin mover, `{ id, left, width, inProgress: false }` | guarda la geometría inicial; si /core rechaza el arrastre, la restaura con `exec('drag-task', { id, left, width, inProgress: false })` (E-08) |
| `add-task` | `{ target?, mode?: 'child' \| 'before' \| 'after', index?, task, show?, select? }` (columna "+": `mode: 'child'`) | `create-task` con el id del dominio; después `select-task` |
| `move-task` (arrastrar fila) | `{ id, mode: 'before' \| 'after', target, inProgress: true }` repetido, y cierra con `{ …, inProgress: false }` | pasa en curso; el cierre pasa y se decide en `api.on` (E-09) |
| `move-task` (directo) | `{ id, mode: 'before' \| 'after' \| 'child' \| 'up' \| 'down', target }` (también de `indent-task`) | `update-task {parent, sort}` |
| `delete-task` | `{ id }` (Backspace o Ctrl+D con la tarea seleccionada: `hotkey` → `handleAction`) | borrado lógico, o `onDeleteTask` de la pantalla |
| `add-link` | `{ link: { source, target, type } }` (`e2s` = final → inicio; los otros tipos salen de unir otros extremos) | `create-link`; tipos que no son `e2s`: aviso (v2) |
| `delete-link` | `{ id }` (flecha seleccionada → botón borrar) | borrado lógico |
| `show-editor` | `{ id }` (doble clic en barra o fila) | `onOpenTask`; se bloquea (`activeTask` queda vacío) |
| `select-task` | `{ id, toggle, range }` (barra) o con `show: 'xy', focus: 'grid'` (fila) | se fuerza selección simple; `api.on` avisa `onSelectTask` |
| `copy-task`, `update-link` | — | bloqueadas (E-10) |
| `hotkey` | `{ key, event, eventSource? }`; Ctrl+C/X/V, Ctrl+D, Backspace, flechas (Ctrl+Z/Y solo con `undo`, PRO: en MIT no llegan; test de contrato) | bloquea `ctrl+c`, `ctrl+x`, `ctrl+v` (E-10) |

### Acciones que ejecuta el adapter (`exec`, con `__fromCore`)

`update-task {id, task}` (campos que cambiaron), `add-task {task: {id, …}, target, mode, select: false}`,
`delete-task {id}`, `move-task {id, target, mode: 'before' | 'after' | 'child'}`, `add-link {id, link}`,
`delete-link {id}`, `drag-task` (restaurar), `select-task {id, show: 'xy'}` y `{id, toggle: true, show: false}`
(deseleccionar), `scroll-chart {date}` (la fecha queda en el borde izquierdo; "Hoy" la corre medio ancho visible),
`open-task {id, mode}` (expandir / colapsar fases, sin `__fromCore`: nadie lo intercepta).

### Métodos de `api`

| Método | Uso |
|---|---|
| `intercept(action, cb, { tag })` | handlers. El último registrado corre primero; `false` o una Promise que resuelve a `false` corta la cadena (ni store ni `on`) |
| `on(action, cb, { tag })` | después de que SVAR aplicó la acción (cierre del arrastre de filas, aviso de selección) |
| `detach(tag)` | quitar los handlers al desmontar o re-montar |
| `exec(action, payload)` | devuelve una `Promise`, pero los handlers corren sincrónicos: el árbol cambia en el momento. El estado derivado (`_tasks`, geometría) se recalcula después (`setStateAsync`, `setTimeout`) |
| `getState()` | `tasks` (árbol: `byId(id)`, `byId(0)` = raíz, `.data` = hijas), `links` (`byId`, `forEach`), `selected`, `scrollLeft` (tests) |
| `getTask(id)` | la tarea del árbol (`undefined` si no está); `$x`/`$w` para restaurar un arrastre |
| `getReactiveState().selected` | `subscribe(ids => …)` (devuelve la baja): la selección para dibujar la barra seleccionada (E-12) |

### Comportamiento de SVAR del que dependemos (cubierto por tests)

- **Fases:** SVAR MIT deriva una fase con hijas como min inicio / max fin (un hito cuenta su inicio), igual que /core.
  Si un `update-task` del usuario cambia el inicio de una fase con hijas, SVAR corre las hijas (`moveSummaryKids`): por
  eso el adapter no le manda fechas a una fase con hijas.
- Una barra `summary` no tiene bordes de resize en MIT (solo con `schedule.auto` y `manual`, que no usamos):
  arrastrarla desde el borde la mueve entera (`update-task` con `start` y `end`). Si igual llegara un resize de una
  fase con hijas, /core lo rechaza con aviso por los dos bordes y la barra vuelve (test de contrato).
- Los `update-task` internos traen `eventSource`.
- Un `move-task {inProgress: false}` bloqueado deja la fila marcada (`$reorder`) y el estado del arrastre sin limpiar.
- Un `update-task` bloqueado después de un arrastre deja la barra donde se soltó.
- `add-task` usa `task.id` si viene; `add-link`, `link.id`.

- **Barra seleccionada:** SVAR no le pone clase a la barra de la tarea seleccionada (marca la fila con un
  `.wx-selected` en el fondo); el `.wx-selected` de una barra es el del origen de una dependencia que se está creando.
- **Ancho del timeline:** un arrastre que deja la barra más allá del ancho medido (`ResizeObserver`) se descarta. Al
  montar, ese ancho arranca en el de las tareas y un cuadro después pasa al del contenedor (los tests esperan el layout:
  `layoutSettled` del harness).
- **Compacto:** con `document.body` ≤ 650 px SVAR muestra grilla o timeline, con un botón para pasar de uno al otro.

### Locale (`@svar-ui/gantt-locales` 2.8.1, `grid-locales` 2.7.5)

El Gantt y la Grid extienden el locale del contexto con su inglés como respaldo (`extend(en, true)`): una clave que no
traducimos se ve en inglés. `src/gantt/locale-es.ts` (`GANTT_LOCALE_ES`) traduce todas las claves de los grupos
`gantt` y `grid`; `GanttView` y `ListView` lo aplican con `LocaleTexts` de `/src/ui` (anidado sobre el `es` de
`AppProviders`: calendario y core siguen en español). Las escalas y las fechas de las celdas no dependen del locale:
son funciones propias.

### Clases CSS (escalón 5; solo en `overrides.css` (test `css-boundary`), siempre dentro de `.gantt-host` / `.list-host`)

- Barra: `.wx-bar`, `.wx-task`, `.wx-summary`, `.wx-milestone`, `.wx-content`, `.wx-selected`, `.wx-progress-wrapper`,
  `.wx-progress-marker`, `.wx-link`, `.wx-inner`, `.wx-left`, `.wx-right` (E-13).
- Escala y fondo: `.wx-scale`, `.wx-area`, `.wx-cell`, `.wx-weekend` (E-14). `.wx-chart` se lee (ancho visible).
- Grilla: `.wx-table-container`, `.wx-header`, `.wx-cell`.

### Variables CSS

`--wx-gantt-*` mapeadas desde `--app-gantt-*` en `src/ui/theme.css` (sección 2). `src/gantt/gantt.css` agrega, dentro
de `.gantt-host` / `.list-host`: `--wx-gantt-bar-font`, `-bar-border-radius`, `-link-marker-background`,
`-link-marker-color`, `-link-color`, `-link-color-hovered`, `-progress-marker-height`, `-progress-border-color`,
`-select-color`, `-holiday-background`, `-holiday-color`, `--wx-grid-header-font`, `-header-font-color`,
`-header-text-transform`, `-body-font`, `-body-font-color`, `-body-row-border`, `-cell-padding-x`,
`--wx-timescale-font`, `-font-color`, `-border`, `-shadow`.

## Grid (`@svar-ui/react-grid` 2.7.6) — Lista (Fase 5b)

Adapter en `src/gantt/ListView.tsx` (E-15, E-16). Test de contrato: `tests/svar-contract/list.test.tsx`.

### Componentes y props

| API | Uso |
|---|---|
| `Grid` | `data` (árbol: `data` anidado y `open` en las fases), `columns`, `tree`, `sizes` (`rowHeight` 36, `headerHeight` 36), `rowStyle(row)` (`list-row--<tipo>`), `columnStyle(column)` (`list-col--<id>`), `init(api)` estable |
| `Willow`, `WillowDark` | `fonts={false}`; según el tema; cambiar de tema re-monta la Lista |
| Columnas | `id`, `header`, `width`/`flexgrow`, `treetoggle` (Nombre), `cell` (`{ row }`), `template(value, row)`, `editor` como función `(row) => editor \| null`, `options` (responsable) |
| Editores | `text` (nombre y avance, que valida /core), `datepicker` (`config.buttons: ['today']`), `richselect` (`config.cell` con avatar) |
| Tipos | `IApi`, `IColumnConfig`, `ICellProps`, `IRow` (no salen de `src/gantt`) |
| CSS | `@svar-ui/react-grid/style.css` (nunca `all.css`) |
| Variables | `--wx-table-select-background`, `-select-color`, `-border`, `-select-border`, `-header-border`, `-header-cell-border`, `-cell-border`, `-header-background`, `--wx-header-font-weight`, `--wx-table-editor-dropdown-border`, `-editor-dropdown-shadow`, `-drag-over-background` (en `gantt.css`) |
| Clases | `.wx-body`, `.wx-row`, `.wx-cell` (E-15); atributos `data-context-id` (fila bajo el clic derecho) y `data-col-id` |

**Una `data` nueva re-inicializa el store de la Grid** (conserva `selectedRows` si no se pasan): la Lista arma filas
nuevas en cada cambio del store y recuerda las fases cerradas.

### Acciones

| Acción | Payload | Qué hace la Lista |
|---|---|---|
| `update-cell` | `{ id, column, value }` (fechas `Date`, el resto string) | intercept: `fromListCell` → `update-task` de /core; se bloquea |
| `open-editor` | `{ id, column? }` (doble clic, F2) | intercept: si la celda no se edita, `onOpenTask` y se bloquea |
| `editor` | `{ value }` (el editor eligió un valor) | `on`: en fecha y responsable, `update-cell` + `close-editor {ignore: true}` (E-16) |
| `close-editor` | `{ ignore? }` | lo ejecuta la Lista (E-16) |
| `hotkey` | `{ key, event, isInput? }` | intercept: `enter` abre el editor de la celda enfocada; `delete`/`backspace` borran |
| `select-row` | `{ id, show? }` | `on`: avisa `onSelectTask`; la Lista lo ejecuta con `__fromCore` para la selección de afuera |
| `open-row` / `close-row` | `{ id }` | `on`: recuerda las fases cerradas |

### Métodos de `api`

`intercept`, `on`, `detach(tag)`, `exec`, `getState()` (`editor`, `focusCell`, `selectedRows`), `getRow(id)`.

### Comportamiento del que dependemos

- `datepicker` y `richselect` llaman a `onApply` y `onSave` en el mismo evento y la elección se pierde (E-16).
- El valor que muestra un editor mientras está abierto sale de `template` (no de `cell`).
