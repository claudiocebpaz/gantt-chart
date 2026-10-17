# EXTENSIONS.md — extensiones sobre SVAR

Registro de cada extensión sobre SVAR de los escalones 3 a 6 de la escalera (AGENTS §8.2), y de los assets de SVAR
vendoreados (excepción aprobada de AGENTS §8.1). **Sin entrada, no se mergea.** Cada entrada lleva exactamente estos
campos: **Escalón**, **Qué reemplaza**, **Puntos de SVAR que toca**, **Archivos**, **Tests** y **Criterio de retiro**.

Versiones: react-core 2.6.1, react-menu 2.6.1, react-toolbar 2.6.1, core-locales 2.6.1 (las que declara react-gantt 2.8.1).
Gantt y Grid: react-gantt 2.8.1 y react-grid 2.7.6 (E-05 a E-11, Fase 5a; E-12 a E-17, Fase 5b).

---

## E-01 · Fuente de íconos `wxi` vendoreada

- **Escalón:** no aplica: asset vendoreado (excepción aprobada por el humano el 2026-10-14, AGENTS §8.1 y §12). No es
  código.
- **Qué reemplaza:** el `<link rel="stylesheet" href="https://cdn.svar.dev/fonts/wxi/wx-icons.css">` que inyectan
  `Willow`/`WillowDark` cuando `fonts` es `true`. Los temas se usan siempre con `fonts={false}`.
  - **Desvío respecto de lo planeado (reportado al orquestador):** el plan pedía las fuentes de `svar-widgets/wxi-font`
    (`dist/`) fijadas por commit. Ese repo tiene un único commit, `5a6a81d365c7aceca8acd054bc9c69b56817f260`
    (2023-10-25), con una versión vieja de la fuente: 88 íconos, sin `wxi-flag`, `wxi-link`, `wxi-triangles-out-h`,
    `wxi-menu-left`, `wxi-warning`, `wxi-cash`, `wxi-collapse`, `wxi-expand`, entre otros, y con otros codepoints. El
    CSS del CDN es de la versión de 99 íconos, así que combinarlo con esas fuentes mostraría glifos equivocados, y
    react-gantt 2.8.1 usa `wxi-flag`, `wxi-link` y `wxi-triangles-out-h`. Se vendorea el set coherente del CDN (CSS +
    woff2 + woff del mismo build), fijado por sha256.
  - sha256 del repo para referencia: `wx-icons.woff2` `a21a086c78b610974fcdbcc652fdaf48f56e36f3dcab4755ac5f77d1bfa89ca7`,
    `wx-icons.woff` `650435f5c7408c3452a344e4534971355f26a209b4085420ed7accc85024b902`.
- **Puntos de SVAR que toca:** la prop `fonts` de `Willow`/`WillowDark` (siempre `false`) y las clases `wxi-*`. Todas
  las `wxi-*` que usan los paquetes instalados existen en el CSS vendoreado (`angle-*`, `arrow-up/down`, `calendar`,
  `clock`, `close`, `delete`, `delete-outline`, `dots-h`, `dots-v`, `drag`, `edit`, `edit-outline`, `empty`, `eye`,
  `filter-multiple-outline`, `filter-plus-outline`, `flag`, `link`, `menu-down/right/left`, `plus`,
  `triangles-out-h`), relevadas con grep sobre `dist/` de react-core, react-menu, react-toolbar, react-gantt,
  react-grid, react-editor, react-comments, react-filter y react-tasklist.
- **Archivos:** origen `https://cdn.svar.dev/fonts/wxi/wx-icons.css` (Last-Modified 2026-09-24, hash de build
  `5c1d2b451b95eb4894fd97b9270b27ad`, 99 íconos) y las fuentes `wx-icons.woff2` y `.woff` con ese mismo hash.
  Licencia: MIT (`package.json` de `github.com/svar-widgets/wxi-font`; el repo no trae archivo LICENSE). Se carga en
  `src/ui/styles.ts` (lo importa `AppProviders`).

  | Archivo | sha256 |
  |---|---|
  | `src/ui/assets/wxi/wx-icons.woff2` | `1caf83b1a4f747d44613c77d0e5ac4c67722280352805fae6f603fb1486d1349` (idéntico al del CDN) |
  | `src/ui/assets/wxi/wx-icons.woff` | `61bba7d0c179a28da14c97199cb8550648b03d4ef425cc6bdb770fa5280e666a` (idéntico al del CDN) |
  | `src/ui/assets/wxi/wx-icons.css` | `d9b6a1f98171943d0b6057cbbfb7e2be6073a82edd716eb9c8baa28dfee7b588` (original del CDN: `8e9024d5a76e7117ed92a2724d8a2f0daed7547db8c12b4dd93e2e009d21e361`) |

  Cambios al CSS original, y nada más: comentario de cabecera, URLs relativas sin el query del hash, woff2 primero y
  `font-display: block`.
- **Tests:**
  - `tests/ui/no-cdn.test.tsx`: renderiza controles, popups, menú, toolbar y modal; verifica que no haya `<link>` ni
    pedidos a `cdn.svar.dev`, que Open Sans/Roboto (declaradas por el CSS de SVAR) nunca se carguen, y que Inter y
    `wx-icons` se carguen localmente. Se comprobó con un control negativo (`<Willow>` con `fonts` por defecto) que el
    test detecta los pedidos al CDN.
  - `tests/ui/display.test.tsx` ("cada ícono wxi existe en la fuente vendoreada"): cada nombre de `IconName` resuelve
    a una clase con glifo.
  - `tests/svar-contract/api.test.tsx` ("no pide nada a cdn.svar.dev"): lo mismo con el Gantt montado.
- **Criterio de retiro:** cuando SVAR publique la fuente `wxi` en npm (paquete propio o dentro de react-core), se
  borra `src/ui/assets/wxi/`, se importa el CSS del paquete y se quita esta entrada. Revisarlo en cada upgrade de SVAR
  (AGENTS §8.5). Si un upgrade de SVAR empieza a usar un ícono que este CSS no tiene, se re-vendorea desde el CDN y se
  actualizan los sha256.

---

## E-02 · Atributos de accesibilidad y formulario sobre el markup de SVAR Core

- **Escalón:** 5 (acople al markup interno), sin clases: solo atributos HTML/ARIA que SVAR no maneja. No cambia
  estructura, clases ni eventos de SVAR.
- **Qué reemplaza:** la falta, en la API de SVAR Core 2.6.1, de lo que la app necesita para ser accesible y funcionar
  bien con gestores de contraseñas. Agrega:
  - `type="button"` en los botones (SVAR no pone `type` y dentro de un `<form>` todos envían) y `type="submit"` en el
    que corresponde;
  - `aria-label`, `aria-busy`, `aria-disabled`, `aria-haspopup`, `aria-expanded`, `aria-controls`, `aria-pressed`;
  - en inputs: `name`, `autocomplete`, `inputmode`, `autocapitalize`, `spellcheck`, `maxlength`, `min`, `max`, `step`,
    `required`, `aria-required`, `aria-invalid`, `aria-describedby`, `role="combobox"`;
  - roles `group` (Segmented), `tablist`/`tab` + `aria-selected` + `tabindex` (Tabs), `toolbar` (Toolbar), `menu` /
    `menuitem` / `menuitemradio` + `aria-checked` + `tabindex` (react-menu);
  - en Select, `hidden`/`disabled` en la opción vacía cuando no hay placeholder;
  - Esc y Enter con una lista de Combo/MultiCombo abierta (`svarListOpen`, busca `.wx-popup .wx-list`): no cierran el
    Modal ni el Drawer y no envían el formulario, porque son para la lista.
- **Puntos de SVAR que toca:** el markup que renderizan `Button`, `Text`, `TextArea`, `DatePicker`, `Select`, `Combo`,
  `MultiCombo`, `Checkbox`, `Segmented`, `Tabs`, `Toolbar` y `Menu` (react-menu). Se ubican por elemento (`button`,
  `input`, `select`, `textarea`, `option`) o por clases documentadas en la skill (`.wx-segmented`, `.wx-tabs`,
  `.wx-toolbar`, `.wx-option`, `[data-id="$menu"]`).
- **Archivos:** `src/ui/internal/dom.ts` (`useDomPatch`, `setAttrs`, `svarListOpen`) y su uso en `Button.tsx`,
  `TextInput.tsx`, `TextArea.tsx`, `NumberInput.tsx`, `DateInput.tsx`, `Select.tsx`, `UserPicker.tsx`, `Checkbox.tsx`,
  `SegmentedControl.tsx`, `Tabs.tsx`, `Toolbar.tsx`, `Menu.tsx` (teclado del menú: `useMenuA11y`), `Modal.tsx` y
  `Drawer.tsx`.
- **Tests:** `tests/ui/Button.test.tsx`, `inputs.test.tsx`, `DateInput.test.tsx`, `selection.test.tsx`,
  `menus.test.tsx`, `overlays.test.tsx` (cada atributo y rol se verifica por su API pública: `getByRole`,
  `getByLabelText`, teclado).
- **Criterio de retiro:** por componente, cuando SVAR Core acepte esos atributos por props (o pase `...rest` al
  elemento nativo) y cuando react-menu tenga roles y teclado propios. En cada upgrade (AGENTS §8.5) se revisa el
  changelog; si un test de los de arriba se rompe, el markup cambió y hay que ajustar el selector.

---

## E-03 · Estilos de foco y estado sobre clases documentadas de SVAR

- **Escalón:** 5 (CSS). Primero variables (`theme.css` mapea `--app-*` → `--wx-*`); esto cubre lo que no tiene
  variable.
- **Qué reemplaza:** estilos de SVAR que no tienen variable: agrega el anillo de foco visible (SVAR pone
  `outline: none` en botones, inputs, segmentados y pestañas), variantes `secondary`/`ghost` con borde y hover propios,
  opción activa del segmentado en superficie (en vez de relleno primario), error de input sin texto rojo, menú con
  radio y foco por teclado, posición de los toasts debajo del header, drawer a alto completo.
- **Puntos de SVAR que toca:** solo clases documentadas en la skill (`.wx-button`, `.wx-text`, `.wx-input`,
  `.wx-error`, `.wx-select`, `.wx-textarea`, `.wx-segmented`, `.wx-selected`, `.wx-tabs`, `.wx-active`, `.wx-menu`,
  `.wx-option`, `.wx-icon`, `.wx-toolbar`, `.wx-notices`, `.wx-sidearea`, `.wx-avatar`, `.wx-popup`), siempre detrás
  de una clase propia y con prefijo `html :is(.wx-willow-theme, .wx-willow-dark-theme)`.
- **Archivos:** `src/ui/components.css`, `src/ui/theme.css` (sección 2).
- **Tests:** `tests/ui/portal-context.test.tsx` (las variables llegan a los popups), `tests/ui/inputs.test.tsx`
  (`size="lg"` da 40 px).
- **Criterio de retiro:** por regla, cuando SVAR exponga una variable equivalente (por ejemplo un anillo de foco
  configurable). Se revisa en cada upgrade.

---

## E-04 · Tipos documentados que faltan en los `.d.ts` instalados

- **Escalón:** no cambia comportamiento; son declaraciones de tipos para API **documentada** en la skill que los
  `.d.ts` de 2.6.1 no declaran.
- **Qué reemplaza:** los tipos que faltan en los `.d.ts` instalados. Declara:
  - `context` de `@svar-ui/react-core` (`helpers`, `theme`, `i18n`, `fieldId`). Documentado en `core/globals.md` y
    `core/locale.md`.
  - `children` como función `({ option }) => ReactNode` en `Combo` y `MultiCombo`. Documentado en `core/combo.md` y
    `core/multicombo.md` (los `.d.ts` dicen `ReactNode`).
  - `disabled` en las opciones de `@svar-ui/react-menu`. Documentado en `menu/index.md`.
  - Tipos de `@svar-ui/core-locales` (el paquete no trae `.d.ts`).
- **Puntos de SVAR que toca:** los tipos de `context`, `Combo`, `MultiCombo` (react-core), `IMenuOption` (react-menu)
  y el módulo `@svar-ui/core-locales`. En runtime, nada.
- **Archivos:** `src/ui/internal/svar.ts` (`context`), `src/ui/UserPicker.tsx` (`children` función),
  `src/ui/Menu.tsx` (`disabled`), `src/ui/internal/svar-core-locales.d.ts` (core-locales).
- **Tests:** `tests/ui/overlays.test.tsx` (`useNotify`), `selection.test.tsx` (UserPicker con plantilla),
  `menus.test.tsx` (ítem deshabilitado), `portal-context.test.tsx` (locale `es`).
- **Criterio de retiro:** cuando los `.d.ts` de SVAR los declaren; borrar el cast correspondiente.

---

## E-05 · Las acciones del Gantt las decide /core (interceptar → /core → re-emitir)

- **Escalón:** 4 (lógica propia en `/core`), sobre la API pública (escalón 2).
- **Qué reemplaza:** lo que SVAR haría solo al arrastrar, redimensionar, cambiar el avance, crear, mover, borrar o
  vincular tareas. SVAR solo muestra lo que decide /core (cascada, ciclos, fases, borrado lógico, changeset). Cada
  acción se intercepta, se traduce a una `Action` del dominio (`src/gantt/mapping.ts`), se despacha al store (que la
  aplica y la persiste en un batch) y el intercept devuelve `false`. Lo que cambió (`result.updated`) se re-emite con
  `api.exec(..., { __fromCore: true })`; los intercepts dejan pasar esa marca y los `update-task` internos de SVAR
  (`eventSource`) sin persistir. Ids siempre del dominio (nunca los temporales de SVAR).
- **Puntos de SVAR que toca:** `update-task`, `add-task`, `move-task`, `delete-task`, `add-link`, `delete-link`
  (payloads en `SVAR_SURFACE.md`).
- **Archivos:** `src/gantt/handlers/*` (un archivo por acción, `registerHandlers`), `src/gantt/mapping.ts`,
  `src/gantt/handlers/placement.ts`.
- **Tests:** `tests/svar-contract/actions.test.tsx`, `mapping.test.tsx`, `summaries.test.tsx`.
- **Criterio de retiro:** no se retira mientras el negocio viva en `/core` (AGENTS §2). En cada upgrade, si un payload
  cambia, fallan los tests de contrato. Si SVAR MIT sumara algo equivalente a una regla nuestra (por ejemplo, validar
  ciclos al crear un link), se evalúa dejarle solo la parte visual.

## E-06 · Editor propio en vez del de SVAR (`show-editor`)

- **Escalón:** 3 (reemplazo por punto previsto).
- **Qué reemplaza:** el `Editor` de react-gantt. Doble clic en una barra o una fila → `onOpenTask(id)`; la pantalla abre
  el TaskDrawer (Fase 6b, hecho con `/src/ui`). `show-editor` se bloquea, así `activeTask` nunca se setea (si se
  seteara, cada `select-task` volvería a disparar `show-editor`).
- **Puntos de SVAR que toca:** la acción `show-editor` (intercept que devuelve `false`); no se monta `Editor`.
- **Archivos:** `src/gantt/handlers/showEditor.ts`.
- **Tests:** `actions.test.tsx` ("doble clic en una barra avisa onOpenTask…").
- **Criterio de retiro:** si algún día se usa el `Editor` de SVAR envuelto en `/src/ui` (hoy contradice AGENTS §9).

## E-07 · Store → SVAR: reconciliación por id y re-inicialización en cada carga

- **Escalón:** 2 (API pública), con conocimiento del comportamiento de las fases (ver abajo).
- **Qué reemplaza:** pasarle a SVAR cada cambio por la prop `tasks` (re-inicializa su store: pierde selección y es
  caro). Los cambios que no vienen del adapter (toolbar y TaskDrawer, otros usuarios, rollback, recarga) se aplican por
  id con `add-task` / `move-task` / `update-task` / `delete-task` / `add-link` / `delete-link` + `__fromCore`. Una
  carga (`origin: 'load'`) sí re-inicializa SVAR con un snapshot nuevo (props `tasks`/`links`), conservando scroll y
  apertura de fases. Dependencia de comportamiento: a una fase con hijas no se le mandan fechas, ni al cargar ni al
  reconciliar: SVAR las deriva (min/max, igual que /core). Si se las mandáramos, un `update-task` que cambia el inicio
  de la fase haría que SVAR corra todas sus hijas (`moveSummaryKids`), también las que /core no movió (por ejemplo, si
  el evento realtime de la fase llega antes que los de sus hijas).
- **Puntos de SVAR que toca:** las props `tasks` y `links` (snapshot), las acciones de arriba con `__fromCore`,
  `getTask` y `getState().tasks` / `links` (árbol y lista de links) y la derivación de fechas de las fases
  (`parseTreeDates`).
- **Archivos:** `src/gantt/bridge.ts`, `src/gantt/GanttView.tsx`.
- **Tests:** `tests/svar-contract/reflect.test.tsx` (remote, eventos desordenados, rollback, reload, local, load),
  `summaries.test.tsx`.
- **Criterio de retiro:** si SVAR ofrece un modo controlado (actualizar `tasks` por diff sin re-inicializar) o una
  fuente documentada para aplicar cambios ya calculados sin recálculo, se reemplaza la reconciliación por eso.

## E-08 · Volver la barra a su lugar si /core rechaza un arrastre

- **Escalón:** 2-3 (acción pública `drag-task` y campos `$x`/`$w` tipados en `IGanttTask`).
- **Qué reemplaza:** el comportamiento de SVAR, que mueve la barra en pantalla durante el arrastre y, si el
  `update-task` final se bloquea, la deja donde se soltó. El adapter guarda `$x`/`$w` al empezar (intercept de
  `drag-task`) y, si /core rechaza (por ejemplo, `no-changes` al soltar antes de que termine la predecesora), restaura
  con `drag-task {left, width, inProgress: false}`, lo mismo que hace SVAR cuando se suelta sin mover (también
  reacomoda las hijas de una fase).
- **Puntos de SVAR que toca:** la acción `drag-task` (intercept y `exec`) y `getTask(id).$x` / `.$w`.
- **Archivos:** `src/gantt/handlers/dragTask.ts`, `updateTask.ts`.
- **Tests:** `actions.test.tsx` ("soltar antes de que termine la predecesora…").
- **Criterio de retiro:** si SVAR recalcula la geometría cuando se bloquea un `update-task`, o documenta una forma de
  cancelar un arrastre.

## E-09 · Fin del arrastre de filas en `api.on` en vez de `intercept`

- **Escalón:** 2.
- **Qué reemplaza:** el patrón de intercept para el cierre del arrastre de filas. El cierre (`move-task
  {inProgress: false}`) no se bloquea: en su handler SVAR limpia `$reorder` y las fases que tocó. Después (`api.on`) se
  lee dónde quedó la fila, /core decide `{parent, sort}` y, si rechaza o no hubo cambio, la fila vuelve a su lugar del
  dominio con `move-task` + `__fromCore`. Los movimientos directos (sin `inProgress`) sí siguen el patrón de intercept.
- **Puntos de SVAR que toca:** la acción `move-task` (intercept y `on`), el árbol de `getState().tasks` (dónde quedó la
  fila) y la marca `$reorder`.
- **Archivos:** `src/gantt/handlers/moveTask.ts`.
- **Tests:** `actions.test.tsx` ("arrastrar una fila…", "si /core rechaza dónde quedó la fila, vuelve a su lugar").
- **Criterio de retiro:** si SVAR permite bloquear el cierre sin dejar estado colgado, o emite un evento de "soltar"
  aparte.

## E-10 · Acciones de SVAR bloqueadas

- **Escalón:** 2.
- **Qué reemplaza:** acciones que modificarían datos por fuera de /core: `copy-task` (copia en su árbol sin pasar por
  `add-task`), `update-link` (tipo y lag: v2) y los atajos Ctrl+C / Ctrl+X / Ctrl+V de la grilla (`hotkey`). Backspace
  y Ctrl+D (borrar la seleccionada) siguen: van a `delete-task`, que decide /core o la pantalla (`onDeleteTask`).
- **Puntos de SVAR que toca:** intercepts de `copy-task`, `update-link` y `hotkey`.
- **Archivos:** `src/gantt/handlers/guards.ts`.
- **Tests:** `actions.test.tsx` ("copy-task, update-link y Ctrl+C / Ctrl+X / Ctrl+V no hacen nada").
- **Criterio de retiro:** por acción, cuando la función exista en el dominio (copiar tareas, tipos de dependencia en v2).

## E-11 · Puntos previstos de SVAR envueltos en tipos del dominio

- **Escalón:** 3 (template de barra, celdas y columnas, formato de escalas, `highlightTime`).
- **Qué reemplaza:** las firmas de SVAR (`ITask`, `Date`) en los puntos previstos. Template de barra, celdas,
  encabezados con ícono, formatos y fondo de los días se escriben en términos del dominio (`GanttBarProps`,
  `GanttCellProps`, `GanttColumn`, `GanttScale`, `highlightDay(date: "YYYY-MM-DD")`); `src/gantt/config.ts` los envuelve
  en los componentes y funciones que espera SVAR (estables por componente). El menú contextual no usa el `ContextMenu`
  de SVAR: `GanttView` resuelve la tarea con `locateTask` y llama a `onContextMenu` (o abre su menú de tareas, E-17).
- **Puntos de SVAR que toca:** las props `taskTemplate`, `columns` (`cell`, `template`, `header: { text, cell }`),
  `scales` (`format` función, `css`) y `highlightTime`, y `locateTask`.
- **Archivos:** `src/gantt/config.ts`, `src/gantt/types.ts`, `src/gantt/GanttView.tsx`.
- **Tests:** `api.test.tsx` ("puntos de extensión"), `visual.test.tsx`.
- **Criterio de retiro:** por punto, si se vuelve a lo que SVAR muestra por defecto.

---

## E-12 · Template de barra propio (`TaskBar`) y selección dibujada por el template

- **Escalón:** 3 (template de barra, punto previsto) con lectura del estado reactivo (escalón 2).
- **Qué reemplaza:** el contenido por defecto de la barra (el nombre en `.wx-content` o `.wx-text-out`). `TaskBar`
  dibuja la tarea (24 px, avance más oscuro, nombre y avatar; afuera si el nombre no entra), la fase (corchete de
  12 px con puntas, docs/ui-ux.md §7.2, sin parches) y el hito (rombo con nombre). SVAR no le pone ninguna clase a la
  barra seleccionada (su `.wx-selected` de barra es la del origen de una dependencia en curso), así que `GanttView` se
  suscribe a `getReactiveState().selected` y el template marca `gantt-bar--selected`. El template también colorea
  por responsable (docs/ui-ux.md §7.6): el modo llega por `GanttColorContext` (no cambia el template, así que no
  re-inicializa SVAR) y el color de la persona va en la variable `--gantt-owner` y en las iniciales del avatar. No
  toca puntos nuevos de SVAR.
- **Puntos de SVAR que toca:** `taskTemplate` (recibe `data`; se usan `$w` y `$h`), `getReactiveState().selected`.
- **Archivos:** `src/gantt/templates/TaskBar.tsx`, `src/gantt/storeContext.ts` (`GanttSelectionContext`,
  `GanttColorContext`), `src/gantt/colors.ts`, `src/gantt/GanttView.tsx`, `src/gantt/gantt.css` (clases `gantt-bar*`).
- **Tests:** `tests/svar-contract/visual.test.tsx` ("template de barra"), `tests/svar-contract/colors.test.tsx`
  (colores por responsable, sin re-inicializar SVAR); todo `actions.test.tsx` y `summaries.test.tsx` arrastran barras
  con el template montado (por defecto).
- **Criterio de retiro:** si SVAR MIT ofrece barras configurables equivalentes (alto, forma de fase, contenido) por
  props o variables, o si marca la barra seleccionada con una clase propia (se deja de leer la selección).

## E-13 · `overrides.css`: la caja de la barra de SVAR sin relleno, manijas y foco

- **Escalón:** 5 (CSS sobre clases documentadas en la skill, dentro de `.gantt-host`).
- **Qué reemplaza:** el relleno, borde y sombra de `.wx-bar.wx-task` / `.wx-summary` (los dibuja el template), el
  avance de SVAR (`.wx-progress-wrapper`), el rombo de SVAR (`.wx-milestone > .wx-content`), el marcador de avance en
  las fases (no aplica, §6.6.1), el contorno de foco de la caja (el anillo va en el dibujo) y el tamaño de las manijas
  de dependencia (círculos chicos, §7.2).
- **Puntos de SVAR que toca:** `.wx-bar`, `.wx-task`, `.wx-summary`, `.wx-milestone`, `.wx-content`, `.wx-selected`,
  `.wx-progress-wrapper`, `.wx-progress-marker`, `.wx-link`, `.wx-inner`, `.wx-left`, `.wx-right` (todas en la lista
  de hooks de la skill de Gantt). Variables `--wx-gantt-*`, `--wx-grid-*` y `--wx-timescale-*` en `gantt.css`.
- **Archivos:** `src/gantt/overrides.css` (E-13), `src/gantt/gantt.css` (variables).
- **Tests:** `visual.test.tsx` (la caja queda transparente, el cuerpo mide 24 px, el corchete tiene `clip-path`, el
  marcador de avance de una fase y el rombo de SVAR no se ven, anillo de selección); los arrastres de
  `actions.test.tsx` siguen funcionando (la caja de SVAR sigue siendo la que recibe el mouse).
- **Criterio de retiro:** por regla, cuando SVAR exponga variables para alto de barra, forma de fase, tamaño de
  manijas y foco; si un upgrade cambia la estructura de la barra, fallan los tests de `visual.test.tsx`.

## E-14 · Fines de semana, línea de "Hoy" y escala en español

- **Escalón:** 3 (`highlightTime` y `scales[].css`/`format`, puntos previstos) + 5 (CSS de las celdas que marcan).
- **Qué reemplaza:** los `markers` (PRO: en MIT se anulan) para la línea de hoy, y los formatos de escala en inglés.
  `highlightDay` devuelve `wx-weekend` (clase documentada de SVAR) para sábado y domingo y `gantt-today` para hoy: en
  el fondo del timeline es la línea de 2 px; en la escala, la etiqueta "Hoy". Solo aplica a escalas por día, por eso
  el zoom Semana tiene una fila de días (18 px por día). En Mes, el mes actual se resalta con `scales[].css`
  (`gantt-scale-current`) y no hay línea. Las celdas de la escala no desbordan.
- **Puntos de SVAR que toca:** `highlightTime(date, unit)` (unidad `day`), `scales[].css`, `scales[].format`, las
  clases `.wx-scale`, `.wx-area`, `.wx-cell`, `.wx-weekend`.
- **Archivos:** `src/gantt/zoom.ts` (`TODAY_CLASS`, `CURRENT_PERIOD_CLASS`), `src/gantt/overrides.css` (E-14: celdas
  de la escala, `.wx-area .gantt-today` (la línea), `.wx-scale .gantt-today` (la etiqueta) y
  `.wx-scale .gantt-scale-current`). Ninguna regla con clases de SVAR queda en `gantt.css`.
- **Tests:** `visual.test.tsx` ("zoom y escalas": formatos, fines de semana, hoy en día y semana);
  `css-boundary.test.tsx` (las clases `.wx-…` solo aparecen en `overrides.css`).
- **Criterio de retiro:** si `markers` pasa a MIT (o SVAR ofrece una línea de hoy), se reemplaza la línea; si
  `highlightTime` se documenta para semanas y meses, la semana puede volver a una sola celda por semana.

## E-15 · Lista sobre SVAR Grid: celdas, editores, estilos y edición que decide /core

- **Escalón:** 3 (celdas `cell`, `template`, editores por función, `rowStyle`, `columnStyle`) + 4 (`update-cell` →
  /core) + 5 (CSS en `.list-host`).
- **Qué reemplaza:** la edición propia de SVAR Grid: `update-cell` se intercepta, `fromListCell` (mapping.ts) arma los
  campos (fin inclusivo → exclusivo), el store despacha `update-task` (/core decide) y la acción de SVAR se bloquea;
  las filas salen siempre del store (la grilla se re-inicializa con `data` nuevas: conserva selección y apertura de
  fases). `open-editor` sobre una celda que no se edita abre el detalle; `hotkey` Enter edita y Supr / Backspace
  borran. CSS: celdas centradas verticalmente y fases en 600 (§6.7).
- **Puntos de SVAR que toca:** `Grid` (`data` en árbol con `open`, `tree`, `columns`, `sizes`, `rowStyle`,
  `columnStyle`, `init`), acciones `update-cell`, `open-editor`, `hotkey`, `select-row`, `open-row`, `close-row`,
  editores `text`, `datepicker` y `richselect` (`config.cell`, `options`), `getState().editor` / `focusCell` /
  `selectedRows`, `getRow`, clases `.wx-body`, `.wx-cell`, `.wx-row`, atributo `data-context-id`.
- **Archivos:** `src/gantt/ListView.tsx`, `src/gantt/mapping.ts` (`fromListCell`), `src/gantt/gantt.css` (sección 4),
  `src/gantt/overrides.css` (E-15).
- **Tests:** `tests/svar-contract/list.test.tsx`.
- **Criterio de retiro:** no se retira mientras el negocio viva en `/core`. Si SVAR Grid ofrece un modo controlado (filas
  por diff sin re-inicializar), se cambia la re-inicialización por eso.

## E-16 · Editores de fecha y responsable de la Lista: guardar al elegir

- **Escalón:** 2 (acción pública `editor` + `update-cell` / `close-editor`).
- **Qué reemplaza:** el cierre de los editores `datepicker` y `richselect` de react-grid 2.7.6, que llaman a `onApply`
  y a `onSave` en el mismo evento: `onSave` compara con el valor del editor que tenía antes de `onApply` y, como es el
  mismo que el de la fila, cierra con `ignore` y la elección se pierde. La Lista escucha `editor` en esas columnas y
  guarda en el momento (`update-cell`, que pasa por /core) y cierra el editor.
- **Puntos de SVAR que toca:** `api.on('editor')`, `getState().editor`, `exec('update-cell')`,
  `exec('close-editor', { ignore: true })`.
- **Archivos:** `src/gantt/ListView.tsx` (`PICK_COLUMNS`).
- **Tests:** `list.test.tsx` ("elegir en el calendario o en la lista de personas guarda en el momento"); verificado a
  mano en la revisión visual (sin esto, elegir un día en el calendario no cambiaba nada).
- **Criterio de retiro:** cuando react-grid guarde la elección de esos editores (reportarlo upstream). Para verificar:
  quitar el `api.on('editor')` y elegir un día en el calendario de la columna Fin.

## E-17 · Menú contextual de tareas y toolbar de la vista con `/src/ui`

- **Escalón:** 3 (reemplazo del `ContextMenu` y la `Toolbar` de react-gantt por los de `/src/ui`) + acción pública
  `open-task` para expandir y colapsar fases.
- **Qué reemplaza:** el `ContextMenu` y la `Toolbar` de react-gantt (no se montan). El menú (§7.4) se abre desde
  `onContextMenu` (clic derecho, Shift+F10, tecla Menú) en el Gantt y en la Lista; cada ítem se traduce a una `Action`
  (`commands.ts`) y se despacha al store. La toolbar (`GanttToolbar`) tiene zoom, colores (Tipo / Responsable, sin tocar SVAR), Hoy (centra hoy con
  `scroll-chart`) y expandir / colapsar fases (`open-task {id, mode}` por fase: estado de la vista, no se guarda).
- **Puntos de SVAR que toca:** `locateTask`, acciones `select-task`, `scroll-chart {date}`, `open-task`,
  `getState().tasks` (fases con hijas), clase `.wx-chart` (ancho visible, para centrar hoy).
- **Archivos:** `src/gantt/taskMenu.tsx`, `src/gantt/commands.ts`, `src/gantt/GanttToolbar.tsx`,
  `src/gantt/GanttView.tsx`, `src/gantt/ListView.tsx`.
- **Tests:** `tests/svar-contract/menu.test.tsx`, `visual.test.tsx` ("handle: Hoy, expandir y colapsar").
- **Criterio de retiro:** si se decide usar el `ContextMenu`/`Toolbar` de SVAR envueltos en `/src/ui` (hoy contradice
  AGENTS §9).
