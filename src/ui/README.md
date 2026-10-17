# `/src/ui` — design system de Gantt PM

Wrappers finos con **nuestra** API sobre SVAR Core 2.6.1 (MIT), react-menu y react-toolbar. Es lo único que usan
`/src/features` y `/src/layout` para la UI (AGENTS §9): ningún tipo, evento, clase ni nombre de SVAR sale de acá.

Este archivo es el **inventario a reimplementar** si se migra a otra librería (antd): mismas exportaciones, mismas
props, mismo comportamiento. El aspecto está en [`docs/ui-ux.md`](../../docs/ui-ux.md) §2 y §5.

- Importar siempre desde el barrel: `import { Button, FormField } from '@/ui'`.
- Tokens: solo `--app-*` de [`theme.css`](theme.css). Fuera de `/src/ui` y `/src/gantt` no se usa ninguna `--wx-*`.
- Fechas: strings `"YYYY-MM-DD"` en toda la API (la conversión a `Date` queda adentro).
- Íconos: por nombre (`IconName`), nunca por clase.
- Tests: `tests/ui/` (Vitest browser mode, Chromium, TZ `America/Santiago`).

## Proveedores y tema

| Exportación | API | Notas |
|---|---|---|
| `AppProviders` | `{ children, forceTheme?: 'light' \| 'dark' }` | Locale `es` de SVAR + `ThemeProvider` + `Globals` (toasts) + `ConfirmProvider`. Una vez en la raíz y en cada test. |
| `ThemeProvider` | `{ children, forceTheme? }` | `Willow`/`WillowDark` con `fonts={false}` y `html[data-theme]`. Cambiar de tema re-monta el subárbol. |
| `useThemePreference()` | `→ { preference: 'system' \| 'light' \| 'dark', resolved: 'light' \| 'dark', setPreference(p) }` | Persistida en `localStorage` (`gantt-pm:theme`), sigue a `prefers-color-scheme` en `system`. |
| `LocaleTexts` | `{ texts: LocaleTextGroups, children }` — `LocaleTextGroups = { [grupo]: { [texto original]: traducción } }` | Suma textos traducidos para un subárbol sobre el locale `es` de `AppProviders` (lo que no recibe sigue igual). Lo usa `/src/gantt` para los textos del Gantt y la grilla (`GANTT_LOCALE_ES`). Pasar una constante. |
| `APP_NAME`, `AppLogo` | `AppLogo { withName?: boolean = true, size?: 'md' \| 'lg' }` | Isotipo + nombre. |
| `useDocumentTitle(title)` | `title: string \| null` | Pone `"<title> · Gantt PM"`. |
| `Icon`, `ICON_NAMES`, `IconName` | `{ name: IconName, size?: 16 \| 20 \| 24, label?: string }` | Decorativo salvo que lleve `label`. |

## Acciones

| Componente | API |
|---|---|
| `Button` | `{ children, variant?: 'primary' \| 'secondary' (def.) \| 'ghost' \| 'danger' \| 'ghost-danger', size?: 'md' \| 'lg', icon?: IconName, type?: 'button' (def.) \| 'submit', disabled?, loading?, loadingLabel?, block?, title?, onClick?() }` |
| `IconButton` | `{ icon: IconName, label: string (obligatorio), variant?: 'ghost' (def.) \| 'secondary' \| 'primary', size?: 'sm' \| 'md', disabled?, pressed?: boolean (aria-pressed), trigger?: { 'aria-expanded'?, 'aria-controls'?, 'aria-haspopup'? }, buttonRef?: Ref<HTMLButtonElement>, onClick?() }` |
| `Menu` | `{ items: MenuEntry[], onSelect(id), label: string, trigger?: 'icon' (def.) \| 'button', triggerIcon?: IconName, renderTrigger?(props: MenuTriggerProps), align?: 'start' \| 'end', disabled? }` |
| `ContextMenu<C>` | `{ items: MenuEntry[] \| (ctx: C) => MenuEntry[], onSelect(id, ctx: C), resolveContext?(target: HTMLElement) => C \| null, label: string, children?, ref?: Ref<ContextMenuHandle<C>> }` — `ContextMenuHandle = { open({x, y}, ctx, anchor?), close() }` |
| `Toolbar` | `{ items: ToolbarItem[], ariaLabel: string }` — `ToolbarItem = { id, label, icon?, variant?: 'primary' \| 'secondary', iconOnly?, disabled?, onClick() } \| { type: 'element', id, element: ReactNode } \| { type: 'separator' } \| { type: 'spacer' }` |

`MenuEntry = { id, label, icon?, hint?, tone?: 'danger', disabled?, checked?: boolean } | { type: 'label', label, hint? } | { type: 'separator' }` (`label` es un encabezado no clickeable).
Menús con teclado completo (↑/↓, Inicio/Fin, Enter, Esc; el foco vuelve al disparador). Los ítems con `checked` se
anuncian como `menuitemradio`.

## Formularios

Todos los controles toman `id`, `aria-describedby`, `aria-invalid` y requerido del `FormField` que los envuelve. Sin
`FormField`, se nombran con `ariaLabel`.

| Componente | API |
|---|---|
| `FormField` | `{ label, children, hint?, error?: string \| null, required?, labelHidden?, id?, labelAction?: ReactNode }` |
| `TextInput` | `{ value: string, onChange(v: string), type?: 'text' \| 'email' \| 'password', placeholder?, disabled?, readOnly?, invalid?, required?, autoComplete?, name?, maxLength?, autoFocus?, selectOnFocus?, size?: 'md' \| 'lg', icon?: IconName, clearable?, revealable? (password), id?, ariaLabel? }` |
| `TextArea` | `{ value: string, onChange(v), placeholder?, disabled?, readOnly?, invalid?, required?, maxLength?, rows? = 4, name?, id?, ariaLabel? }` |
| `NumberInput` | `{ value: number \| null, onChange(v: number \| null), min?, max?, step? = 1, suffix?, placeholder?, disabled?, readOnly?, invalid?, required?, id?, ariaLabel? }` — recorta a [min, max] al confirmar. |
| `DateInput` | `{ value: string \| null ("YYYY-MM-DD"), onChange(v: string \| null), clearable? = false, placeholder? = 'dd/mm/aaaa', disabled?, invalid?, required?, id?, ariaLabel? }` — se puede tipear `dd/mm/aaaa`; ↓ abre el calendario. Seguro con DST a medianoche. |
| `Select` | `{ value: string \| null, onChange(v: string \| null), options: { value, label }[], placeholder? (opción vacía elegible → null), disabled?, invalid?, required?, name?, id?, ariaLabel? }` — `<select>` nativo. |
| `UserPicker` | Simple: `{ users: UserPickerOption[], value: string \| null, onChange(id \| null), allowEmpty? = true, … }` · Múltiple: `{ multiple: true, users, value: string[], onChange(ids) , … }` · Comunes: `placeholder?, disabled?, invalid?, required?, id?, ariaLabel?` · `UserPickerOption = { id, name, avatarUrl?, detail? }` |
| `Checkbox` | `{ checked, onChange(checked), label, description?, disabled?, name?, id? }` |
| `SegmentedControl<V>` | `{ value: V, onChange(v: V), options: { value: V, label, icon?, disabled? }[], ariaLabel?, size?: 'sm' \| 'md' }` — opciones con `aria-pressed`. |
| `Tabs<V>` | `{ value: V, onChange(v: V), items: { value: V, label, icon? }[], ariaLabel: string }` — solo la tira (tablist/tab, flechas). |
| `AvatarUpload` | `{ user: { id, name }, currentUrl: string \| null, value: AvatarChange, onChange(change), disabled? }` — `AvatarChange = { kind: 'keep' } \| { kind: 'set', file: File } \| { kind: 'remove' }`. Valida JPG/PNG/WEBP/GIF ≤ 5 MB (`validateAvatarFile`, `AVATAR_ACCEPTED_TYPES`, `AVATAR_MAX_BYTES`). |

## Superposiciones y feedback

| Componente | API |
|---|---|
| `Modal` | `{ open, title, onClose(), children, footer?, size?: 'sm' \| 'md' (def.) \| 'lg', description?, initialFocus?: 'first' \| 'footer-first' \| 'footer-last', hideClose? }` — dialog modal, foco atrapado y devuelto, Esc cierra. |
| `Drawer` | `{ open, title, onClose(), children, footer?, headerExtra?, width? = 440, autoFocus? = true }` — panel derecho no modal; Esc (con foco adentro) o clic afuera cierran. |
| `ConfirmAction` | `{ open, title, message?, confirmLabel, confirmingLabel?, cancelLabel? = 'Cancelar', tone?: 'primary' \| 'danger', onConfirm(): void \| Promise, onCancel(), children?, error? }` — con promesa: loading y error adentro. |
| `useConfirm()` | `→ (opts: { title, message?, confirmLabel, cancelLabel?, tone? }) => Promise<boolean>` |
| `useNotify()` | `→ { success(text), info(text), warning(text), error(text) }` — duraciones en `NOTIFY_DURATIONS`. |
| `Alert` | `{ children, tone?: 'info' \| 'primary' \| 'success' \| 'warning' \| 'danger', title?, action? }` — `danger` con `role="alert"`. |

## Presentación

| Componente | API |
|---|---|
| `Avatar` | `{ user: { id, name, avatarUrl? }, size?: 20 \| 24 \| 28 \| 32 (def.) \| 40 \| 64 \| 96, decorative?, muted?, color? }` — `color` (hex) es el fondo de las iniciales; por defecto `avatarColor(id)`. `PERSON_COLORS`: paleta de 10 colores para distinguir personas (Gantt por responsable, docs/ui-ux.md §2.1). |
| `AvatarGroup` | `{ users: AvatarUser[], max? = 5, size? = 28 }` — `describeUsers(names)` arma "Ana, Juan y 3 más"; `avatarColor(id)` da el color estable. |
| `Tag` | `{ children, tone?: 'neutral' (def.) \| 'primary' \| 'success' \| 'warning' \| 'danger', icon? }` |
| `EmptyState` | `{ title, description?, icon?, actions?, tone?: 'neutral' \| 'danger', headingLevel?: 1 \| 2 (def.) \| 3, compact? }` |
| `Spinner` | `{ size?: 'sm' \| 'md' \| 'lg', label? = 'Cargando…', showLabel?, delay? (ms), decorative?, centered? }` |
| `ProgressBar` | `{ value: 0–100, label: string, showValue?, width? }` |
| `Card` | `{ children, padding?: 'none' \| 'md' (def.) \| 'lg', as?: 'section' \| 'div' \| 'article', ariaLabel? }` |
| `Page` | `{ children, width?: 'default' (1120 px) \| 'narrow' (720 px) \| 'full' }` — contenedor de cada pantalla. |
| `PageHeader` | `{ title, description?, actions?, eyebrow? }` — el único `h1` de la pantalla. |
| `HistoryTimeline` | `{ entries: HistoryEntry[], onRevert?(id), revertingId?, now?: Date, hasMore?, loadingMore?, onLoadMore?() }` — `HistoryEntry = { id, user: AvatarUser, summary: ReactNode, at: ISO, details?, tags?: { label, tone? }[], canRevert?, anchorId?, highlighted? }`. `anchorId` es el `id` del `<li>` (enfocable con `tabIndex=-1`) para enlazar una entrada desde otra; `highlighted` la resalta. La hora lleva la fecha completa como tooltip. `formatDayHeading(date, now)`. |

## Fechas para mostrar

Strings date-only `"YYYY-MM-DD"`, sin `Date` (seguras con DST). Formatos de `docs/ui-ux.md` §7.5 y §9.1.

| Exportación | API |
|---|---|
| `formatShortDate(iso, today?)` | `"12 oct"`; con año si no es el de `today`: `"12 oct 2027"`. |
| `formatDateRange(start, endInclusive, today?)` | Rango **inclusivo**: `"12 oct"`, `"12–16 oct"`, `"28 oct – 3 nov"`, `"30 dic 2026 – 2 ene 2027"`. El fin exclusivo del dominio se pasa por `toDisplayEnd` de `@core/domain` antes. |
| `todayIso(now?)` | El día calendario local (`"YYYY-MM-DD"`). |

## Clases utilitarias

`/src/ui` no depende del router. Para que un `<Link>` de TanStack Router se vea como botón, las pantallas y el layout
usan estas clases propias (definidas en `components.css`): `app-link-button`, `app-link-button app-link-button--primary`,
`app-link-button app-link-button--ghost`. Los `<a>` comunes ya tienen estilo de link por `theme.css`.
`app-visually-hidden` oculta texto que solo es para lectores de pantalla.

## Cómo se implementa (para una migración)

| Componente | Base hoy |
|---|---|
| LocaleTexts | `Locale` de SVAR Core, anidado (extiende el de `AppProviders`). En una migración a antd se conserva tal cual: lo necesitan el Gantt y la grilla de SVAR |
| Button, IconButton | `Button` de SVAR Core |
| TextInput, NumberInput | `Text` (`type=number` para NumberInput) |
| TextArea | `TextArea` |
| DateInput | `DatePicker` (+ `internal/dates.ts`) |
| Select | `Select` (nativo; se re-monta si el valor cambia desde afuera) |
| UserPicker | `Combo` / `MultiCombo` + `Avatar` |
| Checkbox | `Checkbox` |
| SegmentedControl | `Segmented` |
| Tabs | `Tabs` |
| Modal, ConfirmAction | `Modal` + `Portal` |
| Drawer | `SideArea` + `Portal` |
| useNotify | `Globals` → `context.helpers.showNotice` |
| Avatar, AvatarGroup | `Avatar` |
| Menu, ContextMenu | `Menu` de `@svar-ui/react-menu` + `Portal` |
| Toolbar | `Toolbar` de `@svar-ui/react-toolbar` |
| AvatarUpload, Tag, Alert, EmptyState, Spinner, ProgressBar, Card, Page, PageHeader, HistoryTimeline, FormField, AppLogo | HTML/CSS propio |
| formatShortDate, formatDateRange, todayIso | TS propio (no depende de la librería) |

Lo que la API de SVAR no expone (aria-*, `autocomplete`, `name`, `type` de los botones, roles de menú y pestañas) se
agrega sobre su markup con `internal/dom.ts → useDomPatch`. Es una extensión registrada en `EXTENSIONS.md`.
