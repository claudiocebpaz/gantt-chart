# SVAR_SURFACE.md — superficie de SVAR que usamos

Todo lo que la app usa de SVAR: componentes, props, eventos, métodos, contextos, clases CSS y variables. Se actualiza
en el mismo cambio que agrega un uso (AGENTS §8.4). En un upgrade (§8.5) se contrasta este archivo con el changelog.

- Edición: **MIT únicamente**. Nada de lo listado es PRO.
- Fuente de verdad: los `.d.ts` instalados; cuando la skill documenta algo que los tipos no declaran, se marca con
  **(doc)** y está registrado en `EXTENSIONS.md` E-04.
- Dónde se importa: `@svar-ui/react-core`, `react-menu`, `react-toolbar` y `core-locales` solo en `src/ui`;
  `react-gantt` y `react-grid` solo en `src/gantt` (Fase 5).

## Versiones

| Paquete | Versión | Usado en |
|---|---|---|
| `@svar-ui/react-core` | 2.6.1 | `src/ui` |
| `@svar-ui/react-menu` | 2.6.1 | `src/ui/Menu.tsx` |
| `@svar-ui/react-toolbar` | 2.6.1 | `src/ui/Toolbar.tsx` |
| `@svar-ui/core-locales` | 2.6.1 | `src/ui/locale.ts` |
| `@svar-ui/react-gantt` | 2.8.1 | `src/gantt` (Fase 5) |
| `@svar-ui/react-grid` | 2.7.6 | `src/gantt` (Fase 5) |

---

## Core (`@svar-ui/react-core`)

### Componentes y props

| Componente | Props que usamos | Eventos | Wrapper |
|---|---|---|---|
| `Willow`, `WillowDark` | `fonts={false}`, `children` | — | `ThemeProvider` |
| `Locale` | `words` | — | `AppProviders` |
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

- `es`, extendido en `src/ui/locale.ts`: `lang: 'es-AR'`, `core.ok: 'Aceptar'`, `core['No data']: 'Sin resultados'`,
  `calendar.clear: 'Borrar'` (el paquete dice "Reinicio"), `formats.dateFormat: '%d/%m/%Y'`. Lunes primer día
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

## Gantt (`@svar-ui/react-gantt`) — Fase 5

_Pendiente. La Fase 5 lista acá props, acciones interceptadas (con payload), métodos de `api`, templates, tema del
Gantt (`Willow`/`WillowDark` de react-gantt con `fonts={false}`) y variables `--wx-gantt-*` que mapea desde
`--app-gantt-*` (el mapeo base ya está en `src/ui/theme.css`)._

## Grid (`@svar-ui/react-grid`) — Fase 5

_Pendiente._
