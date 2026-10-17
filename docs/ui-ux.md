# Gantt PM — Especificación de UI/UX

Especificación visual y de experiencia de **toda** la app. Es la fuente para implementar `/src/ui`, `/src/layout`, las
pantallas de `/src/features` y las vistas del Gantt y la lista (`/src/gantt`). Si una fase mejora o completa algo, lo
actualiza en la sección correspondiente y lo reporta.

- Manda `AGENTS.md`. Esta spec no cambia arquitectura: dice cómo se ve y cómo se usa.
- Los nombres de componentes son los de `/src/ui` (API completa en `src/ui/README.md`).
- Los tokens son los `--app-*` de `src/ui/theme.css`. Fuera de `/src/ui` y `/src/gantt` no existe ninguna `--wx-*`.

---

## 1. Principios

1. **El plan es el protagonista.** La pantalla del proyecto le da al Gantt todo el espacio posible: el chrome (header,
   barra lateral, toolbar) es liviano, de bajo contraste y se puede colapsar.
2. **Denso pero respirable.** Es una herramienta de trabajo diario: filas de 36 px, controles de 32 px y texto de 14 px.
   La densidad sale de una grilla de 4 px consistente, no de apretar márgenes.
3. **Un solo lugar para cada cosa.** Cada acción tiene un lugar canónico (toolbar, menú de la fila, drawer). Los atajos
   y los menús contextuales son caminos rápidos al mismo lugar, nunca el único.
4. **Seguro por defecto.** Lo destructivo pide confirmación con el verbo concreto ("Desactivar", "Revertir"), y todo
   cambio de tareas queda en el historial y se puede revertir. Por eso editar es directo: sin "¿Seguro?" para cambios
   que se pueden deshacer.
5. **Feedback inmediato y honesto.** Los cambios se ven al instante (optimista). Si el servidor los rechaza, se
   revierten y se explica por qué en una frase.
6. **Accesible de base.** Todo se puede hacer con teclado, el foco siempre se ve, y el color nunca es la única señal.
   Contraste AA en claro y oscuro.
7. **Una sola voz.** Español rioplatense con **voseo** ("Ingresá", "Revisá"), frases cortas, sin tecnicismos ni culpas.

---

## 2. Sistema visual

### 2.1 Color

Todos los colores son tokens `--app-*` definidos en `src/ui/theme.css` para claro y oscuro. El tema se elige en
`html[data-theme="light" | "dark"]`; las pantallas nunca preguntan en qué tema están.

Los contrastes son WCAG 2.2 calculados sobre el fondo indicado: texto ≥ 4.5:1 y componentes de interfaz (bordes de
input, íconos con significado, barras del Gantt) ≥ 3:1.

#### Superficies y texto

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--app-color-bg` | `#f5f6f8` | `#0e1116` | Fondo de la app (detrás de las tarjetas y del contenido). |
| `--app-color-surface` | `#ffffff` | `#161a21` | Header, sidebar, tarjetas, modales, drawer, popups. |
| `--app-color-surface-alt` | `#f0f2f5` | `#1d222b` | Rellenos sutiles: cabeceras de tabla, fines de semana del Gantt, botón neutro. |
| `--app-color-surface-hover` | `#e9ecf1` | `#252b36` | Hover de filas, ítems de menú y botones neutros. |
| `--app-color-surface-raised` | `#ffffff` | `#2c3340` | Elemento "levantado" sobre `surface-alt` (opción activa del segmentado). |
| `--app-color-border` | `#dfe3e9` | `#2a313c` | Divisores y bordes de tarjeta. |
| `--app-color-border-strong` | `#878f9e` | `#5f6a7c` | Borde de inputs y controles (≥ 3:1). |
| `--app-color-text` | `#18202b` | `#e7eaf0` | Texto principal (16.4:1 / 14.5:1). |
| `--app-color-text-muted` | `#4f5a6a` | `#a7afbd` | Texto secundario: descripciones, metadatos (7.0:1 / 7.9:1). |
| `--app-color-text-subtle` | `#5f6979` | `#8b94a4` | Placeholders, ayudas, fechas relativas (≥ 4.9:1 también sobre `surface-alt`). |
| `--app-color-overlay` | `rgba(16, 24, 40, .45)` | `rgba(0, 0, 0, .6)` | Fondo detrás de modales y del sidebar móvil. |

#### Marca y estados

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--app-color-primary` | `#3451d1` | `#4a66e8` | Botón primario, selección, foco, links (blanco encima: 6.5:1 / 4.8:1). |
| `--app-color-primary-hover` | `#2a43b3` | `#5b76f0` | Hover/pressed del primario. |
| `--app-color-primary-soft` | `#e9edfc` | `#1f2747` | Fondo de selección: fila seleccionada, ítem activo del sidebar. |
| `--app-color-primary-text` | `#2c46bf` | `#a9b8ff` | Texto/ícono primario sobre `surface` o `primary-soft` (links, ítem activo). |
| `--app-color-on-primary` | `#ffffff` | `#ffffff` | Texto sobre primario. |
| `--app-color-success` | `#1c7c45` | `#5fd394` | Texto e ícono de éxito. |
| `--app-color-success-soft` | `#e3f3e9` | `#13291d` | Fondo de tag/alerta de éxito. |
| `--app-color-warning` | `#9a5600` | `#f4b04f` | Texto e ícono de advertencia. |
| `--app-color-warning-soft` | `#fdf0dc` | `#2e2312` | Fondo de tag/alerta de advertencia. |
| `--app-color-danger` | `#c4302b` | `#cc3a34` | Botón destructivo (blanco encima: 5.5:1 / 5.0:1), borde de error. |
| `--app-color-danger-text` | `#c4302b` | `#ff8a82` | Texto de error. |
| `--app-color-danger-soft` | `#fbe9e8` | `#33181a` | Fondo de tag/alerta de error. |
| `--app-color-info` | = primary | = primary | Notificaciones informativas. |

#### Gantt

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--app-gantt-task` | `#4263eb` | `#4462e6` | Barra de tarea (blanco encima: 5.0:1 / 5.1:1). |
| `--app-gantt-task-progress` | `#2f4ac4` | `#2e48c2` | Parte completada de la barra de tarea. |
| `--app-gantt-summary` | `#6741d9` | `#7650e6` | Barra de fase (summary). |
| `--app-gantt-summary-progress` | `#5030b5` | `#5a37c9` | Parte completada de la fase. |
| `--app-gantt-milestone` | `#e8590c` | `#f07a35` | Rombo del hito. |
| `--app-gantt-link` | `#8a94a6` | `#76829a` | Flechas de dependencia. |
| `--app-gantt-link-active` | = primary | = primary | Dependencia en hover o seleccionada. |
| `--app-gantt-today` | `#e03131` | `#ff6b6b` | Línea de hoy. |
| `--app-gantt-weekend` | = surface-alt | = surface-alt | Columnas de fin de semana. |
| `--app-gantt-row-selected` | = primary-soft | = primary-soft | Fila seleccionada (grilla y timeline). |
| `--app-gantt-bar-text` | `#ffffff` | `#ffffff` | Texto dentro de las barras. |
| `--app-gantt-owner-none` | `#e3e7ed` | `#2c3340` | Coloreando por responsable (7.6): barra sin responsable, "vacía". |
| `--app-gantt-owner-none-progress` | `#cbd2dc` | `#3a4352` | Parte completada de la barra sin responsable. |
| `--app-gantt-owner-none-text` | = text | = text | Texto dentro de la barra sin responsable (13.2:1 / 10.5:1). |
| `--app-gantt-owner-none-border` | `#878f9e` | `#6f7a8c` | Borde punteado de la barra sin responsable y rombo del hito sin responsable. |
| `--app-gantt-phase-neutral` | `#6b7486` | `#8b94a4` | Coloreando por responsable: corchete de las fases (neutro). |

#### Avatares sin foto

Las iniciales usan un color de fondo derivado del id del usuario (estable entre sesiones) de esta paleta de 8 tonos
medios, todos con texto blanco ≥ 4.5:1: `#4263eb #7048e8 #ae3ec9 #d6336c #c2410c #237032 #0b7285 #364fc7`.
No hay tokens por avatar: la paleta vive en `src/ui/Avatar.tsx`.

#### Colores por persona

Para distinguir personas entre sí (el Gantt coloreado por responsable, 7.6) hay una paleta categórica de 10 colores,
`PERSON_COLORS` en `src/ui/Avatar.tsx`: `#2563d9 #c2410c #237a3b #c2255c #0e7c86 #7048e8 #8a6500 #ab37a8 #56649e
#9a4f6a`. Todos llevan texto blanco ≥ 4.9:1 y contrastan ≥ 3:1 con la superficie oscura, así que es la misma en claro
y oscuro. Están ordenados para que los primeros sean los más distintos entre sí (el par más parecido, a distancia
OKLab ≥ 0.09). Como la de avatares, vive en JS y no en tokens: el mismo hex pinta la barra (variable `--gantt-owner`)
y las iniciales del avatar (`Avatar` con `color`), que el Avatar de SVAR solo acepta en hex.

### 2.2 Tipografía

- **Familia:** Inter (variable, self-hosted con `@fontsource-variable/inter`), fallback `system-ui, -apple-system,
  "Segoe UI", sans-serif`, sin Roboto ni Open Sans: SVAR declara `@font-face` con esos nombres contra su CDN. Números con `font-variant-numeric: tabular-nums` en fechas, porcentajes y tablas.
- **Escala** (`--app-font-size-*` / `--app-line-height-*`):

| Token | Tamaño / interlineado | Peso | Uso |
|---|---|---|---|
| `xs` | 12 / 16 | 500 | Tags, contadores, escala del Gantt. |
| `sm` | 13 / 18 | 400 | Metadatos, ayudas de campo, celdas secundarias. |
| `md` | 14 / 20 | 400 | Texto base, inputs, botones (500). |
| `lg` | 16 / 24 | 600 | Títulos de sección, título de modal y drawer. |
| `xl` | 20 / 28 | 600 | Título de página. |
| `2xl` | 24 / 32 | 700 | Título de las pantallas de acceso (login, reset). |

- Pesos: `--app-font-weight-regular` 400, `-medium` 500, `-semibold` 600, `-bold` 700.
- Nada en mayúsculas sostenidas salvo las etiquetas de grupo del sidebar (12 px, 600, `letter-spacing: .04em`).

### 2.3 Espaciado, radios, sombras y densidad

- **Grilla de 4 px:** `--app-space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 20 · `-6` 24 · `-8` 32 · `-10` 40 · `-12` 48.
- **Radios:** `--app-radius-sm` 4 px (tags, checkbox) · `-md` 6 px (inputs, botones, menús) · `-lg` 10 px (tarjetas,
  modales) · `-full` (avatares, pills).
- **Sombras:** `--app-shadow-sm` (tarjetas, header al hacer scroll) · `-md` (menús, popups, toasts) · `-lg` (modales,
  drawer). En oscuro las sombras se refuerzan y se combinan con borde, porque sobre fondo oscuro casi no se ven.
- **Densidad:**

| Elemento | Medida |
|---|---|
| Control (input, botón, select) | 32 px de alto (`--app-control-height`); 40 px en las pantallas de acceso (`size="lg"`). |
| Fila de tabla, lista y Gantt | 36 px. |
| Header | 56 px. |
| Sidebar | 240 px expandido, 64 px colapsado. |
| Toolbar del proyecto | 48 px. |
| Drawer de tarea | 440 px (100% en < 600 px). |
| Contenido de páginas de listado | ancho máximo 1120 px, padding 24 px (16 px en móvil). |
| Objetivo táctil mínimo | 32 × 32 px (los íconos de 20 px llevan área de 32). |

### 2.4 Iconografía, movimiento y capas

- **Íconos:** fuente `wxi` de SVAR (vendoreada, ver `EXTENSIONS.md`) más un puñado de SVG propios (sol, luna, monitor,
  logo). Siempre por nombre semántico de `src/ui` (`<Icon name="plus" />`), nunca por clase. 20 px en controles,
  16 px en texto. Un ícono solo nunca es la única etiqueta de una acción: lleva `label` accesible y tooltip.
- **Movimiento:** 120 ms para hover y foco, 180 ms para abrir menús y popups, 220 ms para drawer y sidebar móvil,
  `cubic-bezier(.2, 0, 0, 1)`. Con `prefers-reduced-motion: reduce` todo pasa a 0 ms.
- **Capas (z-index):** contenido 0 · header 20 · sidebar móvil 40 · popups y menús 1001 (SVAR) · modal 1000 (SVAR) ·
  toasts 1010 (SVAR). El drawer usa 900 para quedar debajo de los popups que abre.

### 2.5 Tema claro y oscuro

- Preferencia por usuario y dispositivo: **Sistema** (por defecto), **Claro** u **Oscuro**. Se guarda en
  `localStorage` (`gantt-pm:theme`) y se aplica antes de pintar (script inline en `index.html`) para que no haya
  destello.
- Se cambia desde el menú del usuario y desde el botón de tema del header (alterna claro/oscuro; el menú tiene las tres
  opciones).
- Con **Sistema**, la app sigue en vivo a `prefers-color-scheme`.
- Cambiar de tema re-monta la UI por debajo del tema de SVAR (`Willow` ↔ `WillowDark`): los borradores abiertos en un
  modal o drawer se pierden, y en el proyecto se vacía la pila de deshacer / rehacer (6.6). Es un cambio raro y
  explícito; no se agrega persistencia de borradores por esto.

---

## 3. Layout y navegación

### 3.1 Estructura

```
┌──────────────────────────────────────────────────────────────────────┐
│ Header 56 px: [☰ móvil] Logo Gantt PM            [tema] [Avatar ▾]   │
├────────────┬─────────────────────────────────────────────────────────┤
│ Sidebar    │ <main id="contenido">                                   │
│ 240 px     │   PageHeader (título, descripción, acciones)            │
│ Proyectos  │   Contenido                                             │
│ Mis tareas │                                                         │
│ ─ Admin ─  │                                                         │
│ Usuarios   │                                                         │
│ ...        │                                                         │
│ [«] colap. │                                                         │
└────────────┴─────────────────────────────────────────────────────────┘
```

- **Header** (`surface`, borde inferior): logo + nombre de la app (link a `/projects`), a la derecha el botón de tema y
  el menú del usuario (avatar 28 px + nombre en ≥ 1024 px). El menú tiene: nombre y email (no clickeable), separador,
  **Mi perfil**, separador, **Tema del sistema** / **Tema claro** / **Tema oscuro** (con check en el elegido),
  separador, **Cerrar sesión**.
- **Sidebar** (`surface`, borde derecho): ítems de 36 px con ícono + texto. Ítem activo con fondo `primary-soft`, texto
  `primary-text` y `aria-current="page"`. Grupo **Administración** (solo admins) con **Usuarios**. Al pie, un `IconButton`
  "Colapsar barra lateral" / "Expandir barra lateral" (íconos `sidebar-collapse` / `sidebar-expand`): guarda la
  preferencia en `localStorage` (`gantt-pm:sidebar`).
- **Main**: scroll propio. Las páginas de listado usan contenedor de 1120 px; la del proyecto ocupa todo el ancho y alto.
- **Skip link** "Saltar al contenido" como primer foco, visible solo con foco.

### 3.2 Navegación

| Ítem | Ruta | Ícono |
|---|---|---|
| Proyectos | `/projects` (+ `/projects/$id`, `/projects/$id/history`) | `folder` |
| Mis tareas | `/my-tasks` | `check` |
| Usuarios (admin) | `/admin/users` | `account` |

- El ítem queda activo también en las sub-rutas (Proyectos activo dentro de un proyecto).
- El título del documento sigue la pantalla: `"<Pantalla> · Gantt PM"` (por ejemplo `"Mis tareas · Gantt PM"`).

### 3.3 Responsive

| Ancho | Sidebar | Header | Contenido |
|---|---|---|---|
| ≥ 1024 px | Expandido (o colapsado si el usuario lo eligió). | Avatar + nombre. | Padding 24 px. |
| 768–1023 px | Colapsado a 64 px (solo íconos con tooltip). | Solo avatar. | Padding 24 px. |
| < 768 px | Oculto; el botón ☰ lo abre como panel superpuesto con overlay. Se cierra con Esc, tocando afuera o al navegar. | ☰ + logo + avatar. | Padding 16 px. Las acciones del PageHeader pasan debajo del título. |

En < 768 px el proyecto abre igual en Gantt (`view` tiene default `gantt` en la URL), con scroll horizontal; la Lista
queda a un toque en el segmentado de la cabecera.

---

## 4. Patrones

### 4.1 Formularios

- Etiqueta arriba del campo (`FormField`), 13 px 500. Requeridos con `*` en `danger-text` y `aria-required`.
- Ayuda debajo en `text-subtle` 13 px; el error reemplaza a la ayuda, en `danger-text` con ícono `alert`, y el campo
  queda con borde `danger` y `aria-invalid`.
- **Validación:** se valida al enviar. Después del primer intento, cada campo se re-valida al cambiar. Nunca se marca
  un campo en rojo antes de que el usuario intente enviar.
- Al enviar con errores, el foco va al primer campo inválido.
- **Errores del servidor:** un `Alert` arriba del formulario (rol `alert`), con texto accionable. Si el servidor
  devuelve errores por campo, se muestran en el campo.
- **Enviar:** botón primario a la derecha (en modales) o a todo el ancho (pantallas de acceso). Mientras envía:
  `loading` (spinner + texto en gerundio, "Guardando…"), los campos quedan habilitados pero el botón no.
- Enter envía (formulario nativo). En `TextArea`, Enter hace salto de línea.
- Botones secundarios (Cancelar) a la izquierda del primario. En modales, Esc equivale a Cancelar.

### 4.2 Feedback (`Notify`)

| Tipo | Cuándo | Duración |
|---|---|---|
| `success` | Una acción terminó y su efecto no se ve en pantalla ("Invitación enviada"). | 3.5 s |
| `info` | Un evento ajeno relevante ("Ana revirtió un cambio"). | 5 s |
| `warning` | Algo salió parcialmente ("Se guardó, pero 2 tareas cambiaron de fecha"). | 7 s |
| `error` | Algo falló y no se ve en pantalla ("No pudimos guardar. Revisá tu conexión."). | 8 s, con cierre |

- Toasts arriba a la derecha, debajo del header, apilados. Máximo una línea de 80 caracteres.
- Lo que se ve en pantalla no se notifica (mover una barra no muestra "Guardado").
- Los errores de un formulario abierto van al `Alert` del formulario, no a un toast.

### 4.3 Confirmaciones (`ConfirmAction`)

- Solo para lo irreversible o con impacto en otros: desactivar usuario, archivar proyecto, borrar una tarea con hijas,
  revertir con conflictos, deshacer o rehacer pisando un cambio de otra persona, descartar cambios sin guardar.
- Título como pregunta con el objeto ("¿Desactivar a Ana Pérez?"), cuerpo con la consecuencia en una o dos frases,
  botón de confirmación con el verbo ("Desactivar"), tono `danger` si destruye o quita acceso.
- El foco inicial va a **Cancelar** cuando la acción es destructiva, y al botón de confirmación en el resto.
- Mientras confirma: `loading` en el botón; si falla, el error queda dentro del modal.

### 4.4 Estados

| Estado | Cómo se ve |
|---|---|
| **Cargando** | `Spinner` centrado con texto ("Cargando proyectos…"), que aparece recién a los 300 ms para no parpadear. En botones, spinner inline. |
| **Vacío** | `EmptyState`: ícono en círculo `surface-alt`, título corto, una frase de ayuda y, si corresponde, la acción principal. |
| **Error** | `EmptyState` con tono `danger`: "No pudimos cargar…", la causa si se sabe y **Reintentar**. |
| **Sin permiso** | `EmptyState` con ícono `alert`: "No tenés acceso a esta sección" / "Si creés que deberías tenerlo, hablá con un administrador." y link **Ir a proyectos**. |
| **No encontrado** | `EmptyState`: "No encontramos esta página" / "Puede que el link esté mal escrito o que la página ya no exista." (o "No encontramos este proyecto", 6.6) y link **Ir a proyectos**. |
| **Error de pantalla** | Si una ruta falla al cargar: `EmptyState` danger "Algo salió mal" / "No pudimos mostrar esta pantalla. Probá de nuevo en un rato." + **Reintentar** (`src/features/errors/ErrorScreens.tsx`). |
| **Sin conexión** | Toast de error en la acción que falló; si el realtime se corta, un `Tag` "Sin conexión" en el header del proyecto (fase 4/6). |
| **Sesión** | Al arrancar se verifica la sesión guardada (authRefresh) con un spinner de página. Si el servidor dice que el token no vale (401/403/404: vencido, usuario desactivado o borrado) se cierra la sesión y se va a `/login`. Si no hay servidor (red, 502–504, 5xx), se sigue con el usuario guardado: un corte no desloguea a nadie. |

### 4.5 Atajos de teclado

Se ignoran cuando el foco está en un campo de texto. La ayuda se abre con `?` (modal "Atajos de teclado", 6.6).

| Atajo | Dónde | Acción |
|---|---|---|
| `Esc` | Modal, drawer, menú, sidebar móvil | Cierra (con confirmación si hay cambios sin guardar). |
| `Ctrl/⌘ + Enter` | Drawer de tarea | Guardar. |
| `n` | Proyecto | Nueva tarea debajo de la seleccionada. |
| `Enter` | Proyecto, con una tarea seleccionada | Abrir el drawer de la tarea (en la Lista, editar la celda, 6.7). |
| `Supr` / `Backspace` | Proyecto, con una tarea seleccionada | Eliminar (con confirmación si tiene hijas). |
| `g` `l` / `g` `g` | Proyecto | Cambiar a Lista / Gantt. |
| `Ctrl/⌘ + Z` | Proyecto | Deshacer tu último cambio. |
| `Ctrl/⌘ + Shift + Z` o `Ctrl + Y` | Proyecto | Rehacer lo que deshiciste. |
| `Shift + F10` o tecla Menú | Gantt y lista | Menú contextual de la tarea seleccionada. |
| `?` | Proyecto | Abrir la ayuda "Atajos de teclado" (se cierra con **Listo**). |

---

## 5. Componentes (`/src/ui`)

API completa en `src/ui/README.md`. Acá va el aspecto y el comportamiento.

| Componente | Aspecto y comportamiento |
|---|---|
| `Button` | Variantes `primary` (relleno primario), `secondary` (relleno `surface-alt`, texto normal), `ghost` (sin fondo, hover `surface-hover`), `danger` (relleno danger). Alto 32 (40 con `size="lg"`), radio md, padding 0 14 px, 14 px 500. Ícono opcional a la izquierda. `loading` muestra spinner y bloquea. |
| `IconButton` | Cuadrado 32 × 32, ghost, ícono 20 px `text-muted` (hover `text`). Siempre con `label` (aria-label + tooltip). |
| `TextInput`, `TextArea`, `NumberInput` | Borde `border-strong`, radio md, fondo `surface`; foco con borde primario + anillo de 3 px. Error con borde danger. Placeholder `text-subtle`. |
| `DateInput` | Input con ícono de calendario; abre el calendario de SVAR con clic, Enter o ↓. Se puede tipear `dd/mm/aaaa`. Lunes como primer día. |
| `Select` | `<select>` nativo estilado (el más accesible y el mejor en móvil). Para listas cortas de opciones fijas. |
| `UserPicker` | Combo con buscador y avatar + nombre en cada opción. Modo simple (con "Sin asignar") o múltiple (chips). |
| `Checkbox` | Casilla de 16 px con etiqueta clickeable. |
| `SegmentedControl` | Grupo de 2–4 opciones excluyentes (Gantt/Lista, Día/Semana/Mes, Tipo/Responsable, filtros de estado). Opción activa en `surface-raised` con sombra sm sobre fondo `surface-alt`. |
| `Tabs` | Tira de pestañas con subrayado primario de 2 px. Solo la tira: el contenido lo maneja la pantalla. |
| `Modal` | Centrado, ancho 480 (`size="sm"` 400, `"lg"` 640), radio lg, sombra lg, overlay. Header con título 16 px 600 y botón cerrar; footer con acciones a la derecha. Atrapa el foco y lo devuelve al cerrar. |
| `Drawer` | Panel derecho de 440 px, alto completo, sombra lg, borde izquierdo. Header fijo con título y cerrar, cuerpo con scroll, footer fijo. Click afuera o Esc → `onClose`. |
| `ConfirmAction` | Modal `sm` con título, mensaje, Cancelar + confirmar (ver 4.3). |
| `Notify` | Hook `useNotify()` → `success/info/warning/error(texto)`. Toast de 320 px con banda de color a la izquierda. |
| `Avatar` | Círculo; foto (thumb) o iniciales sobre color estable. Tamaños 20, 24, 28, 32, 40, 64, 96. `color` (hex) opcional para las iniciales, por ejemplo el de la persona en `PERSON_COLORS` (2.1). `AvatarGroup` apila con superposición y `+N`. |
| `AvatarUpload` | Avatar de 96 + botón "Subir foto" (sin foto) o "Cambiar foto", y "Quitar" (con foto) o "Deshacer" (vuelve atrás un cambio pendiente). Acepta JPG, PNG, WEBP o GIF de hasta 5 MB; muestra la previsualización antes de guardar. |
| `Tag` | Pill de 20 px, 12 px 500, tonos `neutral`, `primary`, `success`, `warning`, `danger`. |
| `Alert` | Caja con borde izquierdo de 3 px y fondo soft del tono, ícono, título opcional y texto. `danger` usa `role="alert"`. |
| `EmptyState` | Centrado, ícono 24 px en círculo de 48, título 16 px 600, texto `text-muted`, acciones. |
| `Spinner` | Anillo de 16/20/32 px en primario, con `label` para lectores de pantalla. |
| `Menu` | Botón disparador + menú flotante (SVAR). Ítems de 32 px con ícono opcional, separadores, tono `danger` para lo destructivo. Teclado: ↑/↓, Inicio/Fin, Enter, Esc. |
| `ContextMenu` | Igual que `Menu`, abierto con clic derecho o Shift+F10 sobre el contenido. |
| `Toolbar` | Barra horizontal de botones (SVAR) con separadores y espaciador; lo que no entra pasa a un menú "…". |
| `HistoryTimeline` | Línea de tiempo agrupada por día (ver 6.8). |
| `PageHeader` | Título (h1, 20 px 600), descripción, acciones a la derecha; en móvil las acciones bajan. |
| `Card` | Superficie con borde, radio lg y padding 16/20. |
| `FormField` | Etiqueta + control + ayuda/error con los ids conectados. |
| `ThemeProvider` / `AppProviders` | Tema SVAR, `Globals` (toasts y modales), locale `es`. |

---

## 6. Pantallas

Cada pantalla define estructura, acciones, estados y microcopy. Las pantallas de acceso usan el `AuthLayout`: fondo
`bg`, tarjeta centrada de 400 px (100% − 32 px en móvil) con el logo arriba, y debajo el selector de tema (link
discreto). Título 24 px, subtítulo `text-muted`.

### 6.1 Login (`/login?redirect=`)

- Título **"Ingresá a Gantt PM"**; subtítulo "Usá el email y la contraseña de tu cuenta."
- Campos: **Email** (`autocomplete="username"`, teclado de email), **Contraseña** (`current-password`, con botón
  "Mostrar"/"Ocultar").
- Botón **Ingresar** (primario, lg, ancho completo) → "Ingresando…". Debajo, centrado, el link **"¿Olvidaste tu
  contraseña?"** (después del botón en el orden de Tab: email → contraseña → Mostrar → Ingresar → link).
- Validación local: email vacío → "Ingresá tu email."; email inválido → "Revisá el formato del email."; contraseña
  vacía → "Ingresá tu contraseña."
- Errores del servidor (`Alert` arriba):
  - credenciales inválidas → "El email o la contraseña no son correctos.";
  - usuario desactivado (403) → "Tu cuenta está desactivada. Pedile a un administrador que la reactive.";
  - rate limit (429) → "Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.";
  - red → "No pudimos conectarnos con el servidor. Revisá tu conexión.".
- Éxito: navega a `redirect` (saneado: empieza con `/` y no con `//`) o a `/projects`.
- Si ya hay sesión, `/login` redirige directo.
- Al llegar desde `/reset-password` con éxito: `Alert` success "Listo, ya podés ingresar con tu nueva contraseña."
  (search param `reset=ok`).

### 6.2 Olvidé mi contraseña (`/forgot-password`)

- Título **"Recuperá tu contraseña"**; subtítulo "Te mandamos un link para que elijas una nueva."
- Campo **Email**; botón **Enviar link**.
- Éxito (siempre, exista o no el email: PocketBase responde 204): reemplaza el formulario por un estado de
  confirmación con ícono de mail: **"Revisá tu correo"** / "Si hay una cuenta con **ana@empresa.com**, en unos minutos
  te llega un link para elegir una contraseña nueva. Revisá también la carpeta de spam." Acciones: **Volver a
  ingresar** y "Usar otro email" (vuelve al formulario).
- Errores: solo rate limit y red (mismos textos que login).
- Link "Volver a ingresar" debajo del formulario.

### 6.3 Nueva contraseña (`/reset-password?token=`)

- Título **"Elegí una contraseña nueva"**.
- Campos: **Contraseña nueva** (`new-password`, mínimo 8 caracteres; ayuda "Mínimo 8 caracteres.") y **Repetí la
  contraseña**. Botón **Guardar contraseña**.
- Validación: vacía, < 8 → "Tiene que tener al menos 8 caracteres."; no coinciden → "Las contraseñas no coinciden."
- Sin token en la URL: estado de error "Este link no es válido" / "Pedí uno nuevo desde «¿Olvidaste tu contraseña?»."
  con botón **Pedir un link nuevo**.
- Token vencido o inválido (400 del servidor): `Alert` "El link venció o ya se usó. Pedí uno nuevo." con link.
- Éxito: navega a `/login?reset=ok`. No inicia sesión automáticamente.
- Este link también es la **invitación** de un usuario nuevo (el admin dispara el reset al crearlo): el texto sirve
  para los dos casos.

### 6.4 Mi perfil (`/profile`)

- `PageHeader` "Mi perfil" / "Tu nombre y tu foto se ven en los proyectos y en el historial."
- `Card` con `AvatarUpload` a la izquierda (arriba en móvil) y el formulario: **Nombre** (requerido, máx. 80) y
  **Email** (solo lectura, con ayuda "Para cambiar tu email, hablá con un administrador.") y **Rol** (Tag).
- Botón **Guardar cambios**, habilitado solo si hay cambios. Éxito: toast "Perfil actualizado.".
- Foto: elegir archivo muestra la previsualización al instante; se sube al guardar. "Quitar" vuelve a las
  iniciales (y al guardar se borra); "Deshacer" descarta el cambio pendiente. Archivo inválido → error en el componente: "Elegí una imagen JPG, PNG, WEBP o GIF
  de hasta 5 MB."

### 6.5 Proyectos (`/projects?status=`)

- `PageHeader` "Proyectos" con descripción según el rol: admin "Todos los proyectos del equipo.", miembro "Los
  proyectos en los que participás."; acción **Nuevo proyecto** (primario, ícono `plus`, solo admin).
- Filtro con `SegmentedControl` (`ariaLabel` "Mostrar"): **Activos (n)** / **Archivados (n)**. Aparece solo si hay
  algún archivado (o si la URL ya pide los archivados). Va en la URL (`?status=archived`; sin parámetro son los activos,
  así la URL de todos los días queda limpia): "Atrás" desde un proyecto archivado vuelve a los archivados.
- Grilla de tarjetas: `repeat(auto-fill, minmax(280px, 1fr))`, que da 3 columnas en escritorio, 2 en tablet y 1 en
  celular según el ancho del **contenido** (la barra lateral se come parte de la ventana). Cada tarjeta:
  - Es un link al proyecto: el link del título se estira sobre toda la tarjeta (sin botones dentro de un link) y el foco
    se ve como anillo en el borde de la tarjeta. Hover: borde `border-strong` y sombra md.
  - Arriba: marca de 32 px con la inicial del proyecto sobre su color estable (`avatarColor(id)`, la misma paleta de
    los avatares), nombre (16 px 600, una línea con elipsis y `title` con el nombre completo) y, para admins, el `Menu`
    "…" (ícono `dots-h`, por encima del link).
  - Descripción en `text-muted`, dos líneas con elipsis y alto reservado para dos líneas (las tarjetas de una fila
    quedan parejas). Sin descripción: "Sin descripción" en `text-subtle` itálica.
  - Pie: `AvatarGroup` de 28 px (máx. 5 + N, con los nombres en el nombre accesible), "3 miembros" / "1 miembro" /
    "Sin miembros" en `text-subtle` y, si está archivado, `Tag` "Archivado" a la derecha.
  - Archivada: fondo `surface-alt`, sin sombra y marca gris (borde, inicial en `text-subtle`).
- Menú de admin: **Editar**, **Miembros**, separador, **Archivar** / **Desarchivar**. Cada cosa tiene un solo lugar:
  Editar cambia nombre y descripción; Miembros, las personas.
- **Nuevo proyecto** (Modal md): **Nombre** (req., máx. 80, placeholder "Por ejemplo, Lanzamiento web"),
  **Descripción** (TextArea de 3 líneas, máx. 500, ayuda "Opcional. Se ve en la tarjeta del proyecto.") y **Miembros**
  (`UserPicker` múltiple sobre los usuarios activos, con el email como detalle; ayuda "Ven el proyecto completo y pueden
  editar cualquier tarea."). Quien lo crea queda sugerido como miembro (así se le pueden asignar tareas) y lo puede
  quitar. **Crear proyecto** → "Creando…"; al crearlo se **abre el proyecto** (lo siguiente es cargar tareas). Enter en
  un campo envía.
- **Editar** (Modal md): Nombre y Descripción. **Guardar cambios** se habilita solo con cambios y manda solo lo que
  cambió. Al guardar se cierra (el cambio se ve en la tarjeta: sin toast).
- **Miembros** (Modal md): título "Miembros de «Lanzamiento web»", descripción "Los miembros ven el proyecto completo y
  pueden editar cualquier tarea.", el `UserPicker` múltiple (etiqueta solo para lectores) con ayuda "Los administradores
  ven todos los proyectos, aunque no sean miembros." Las personas desactivadas no se ofrecen, pero si ya eran miembros
  siguen como chip (con "Desactivado" en el detalle). Al quitar a alguien aparece un `Alert` warning: "Al guardar, Juan
  Gómez deja de ser miembro. Las tareas que tenga asignadas se conservan." (plural si son varios). **Guardar cambios**
  (solo con cambios) reemplaza la lista en un solo pedido.
- Mientras un modal guarda no se puede cerrar (sin ×, Esc ni Cancelar).
- Errores: los de campo del servidor van al campo (y se borran al editarlo); el resto, a un `Alert` danger arriba del
  formulario.
- **Archivar:** `ConfirmAction` "¿Archivar «Lanzamiento web»?" / "Deja de aparecer en la lista de activos. Las tareas y
  el historial se conservan y lo podés desarchivar cuando quieras." → **Archivar** ("Archivando…"). Al confirmar, la
  tarjeta sale de la vista: toast success "«Lanzamiento web» quedó archivado.". Si falla, el error queda en el modal.
- **Desarchivar:** directo (no quita nada), toast success "«Lanzamiento web» volvió a Activos."; si falla, toast error.
- Estados:
  - Cargando: `Spinner` "Cargando proyectos…" a los 300 ms. Al volver a la pantalla se ve la lista anterior mientras
    recarga, **solo si es del mismo usuario** (si en la misma pestaña entra otra cuenta, no ve la lista de la anterior).
  - Error: `EmptyState` danger "No pudimos cargar los proyectos" + la causa + **Reintentar**.
  - Vacío: admin "Todavía no hay proyectos" / "Creá el primero y sumá a tu equipo." + **Nuevo proyecto**; miembro
    "Todavía no estás en ningún proyecto" / "Cuando un administrador te sume a uno, aparece acá."
  - Activos vacío con archivados: "No hay proyectos activos" / admin "Creá uno nuevo o desarchivá alguno de los
    archivados." (+ **Nuevo proyecto**), miembro "Tus proyectos están archivados: los podés ver en Archivados." +
    **Ver archivados**.
  - Archivados vacío (por URL): "No hay proyectos archivados" / "Cuando se archiva un proyecto, aparece acá." + **Ver
    activos**.
- Un miembro también ve sus proyectos archivados (las rules se los muestran; el proyecto abre en solo lectura, 6.6).

### 6.6 Proyecto (`/projects/$projectId?view=&zoom=&color=&task=`)

Pantalla de alto completo, sin contenedor de ancho máximo. Implementación: `src/features/project/` (Fase 6b).

```
┌───────────────────────────────────────────────────────────────────────────────────────────────┐
│ Lanzamiento web  descripción…  [avatares] Guardando…  [Gantt|Lista] [Día|Semana|Mes] [Historial]│  header 56
├───────────────────────────────────────────────────────────────────────────────────────────────┤
│ [↶] [↷] │ [+ Nueva tarea] [Fase] [Hito]        Colores [Tipo|Responsable] │ [Hoy] [⤢] [⤡]       │  toolbar 48
├───────────────────────────────────────────────────────────────────────────────────────────────┤
│ Tareas por persona  ▬ (LG) Laura Gómez 2   ▬ (MR) Mateo Rojas 2   ▭ Sin asignar 9         │  leyenda (solo color=owner)
├───────────────────────────┬───────────────────────────────────────────────────────────────────┤
│ grilla (Nombre, Inicio,   │ timeline                                                          │
│ Fin, Responsable)         │                                                                   │
└───────────────────────────┴───────────────────────────────────────────────────────────────────┘
```

- **Al entrar** se abre el proyecto en el store (`useProject.open`) y **al salir** se cierra (`close`). Ir al Historial
  y volver lo re-abre (el Historial también lo abre: es idempotente).
- **Header del proyecto:** nombre (h1, 20 px 600, elipsis; tiene prioridad sobre la descripción), `Tag` "Archivado"
  si corresponde, descripción en `text-muted` (solo ≥ 1024 px, ocupa lo que sobra), `AvatarGroup` de miembros
  (tooltip con nombres), "Guardando…" con spinner chico mientras hay commits en vuelo (`selectIsSaving`,
  `role=status`), `SegmentedControl` **Gantt / Lista** (`view`, agrega una entrada al historial del navegador),
  `SegmentedControl` **Día / Semana / Mes** (`zoom`, solo en Gantt) y link ghost **Historial** (ícono `history`).
  Mientras carga, el nombre es un bloque gris y los controles ya funcionan. En < 768 px los segmentados pasan a una
  segunda fila y Historial queda solo con el ícono.
- **Toolbar** (`Toolbar`): **Deshacer** y **Rehacer** (solo ícono, `undo` / `redo`, seguidos de un separador),
  **Nueva tarea** (primario, ícono `plus`), **Fase**, **Hito** (secundarios, sin ícono) y, a la derecha y solo en
  Gantt con tareas, **Colores: Tipo / Responsable** (`color`, `replace`; 7.6), **Hoy**, **Expandir fases** y
  **Colapsar fases** (`useGanttToolbarItems`). Lo que no entra pasa al menú "…" (el segmentado de colores va entero,
  con su etiqueta). En un proyecto archivado no hay botones de alta (en la Lista, la toolbar desaparece).
- **Deshacer / rehacer:** vuelven atrás (o repiten) tus últimos cambios de esta sesión en el proyecto, con su cascada,
  sin ir al Historial. El tooltip y el nombre accesible dicen qué se va a deshacer ("Deshacer: Movió «Diseño» +3
  días"); sin nada en la pila, el botón queda deshabilitado con "Deshacer" / "Rehacer" a secas. Es directo, sin modal
  ni toast: el cambio se ve en el Gantt y un `role=status` oculto anuncia "Se deshizo: …" / "Se rehízo: …". Solo si
  pisaría algo que otra persona cambió después se confirma: "¿Deshacer este cambio?" / "¿Rehacer este cambio?", el
  cambio citado, "Después, otra persona cambió estas tareas. Si seguís, vas a pisar sus cambios:", la lista de lo que
  se pisa y **Deshacer igual** / **Rehacer igual** (danger). Si ya no se puede, toast de error con el motivo: "Las
  tareas ya están como antes de ese cambio, así que no hay nada para deshacer." / "Las tareas ya tienen ese cambio,
  así que no hay nada para rehacer.", o el de /core (la fase se borró, ciclo), y la entrada se descarta. Si falla la
  revisión previa: "No pudimos revisar ese cambio. Probá de nuevo."
  - **La pila** (`core/sync/undo.ts`): solo tus changesets de la sesión, los de otros nunca entran; tope de 50 (las
    más viejas se descartan). Una acción nueva vacía Rehacer. Se vacía al abrir o cerrar el proyecto (y con cualquier
    re-montaje de la pantalla, como el cambio de tema, 2.5). Un cambio que el servidor rechaza sale de la pila; si lo
    que se pierde es el guardado de un deshacer o rehacer, la entrada vuelve a su pila.
  - Cada uno queda en el Historial como una reversión ("revirtió un cambio de …" / "deshizo una reversión de …").
    No se muestran en un proyecto archivado (y el atajo se deja pasar al navegador).
- **Leyenda** (`GanttOwnerLegend`, 7.6): con `color=owner`, en Gantt y con tareas, una franja debajo de la toolbar
  (padding 8 / 16, `surface`, borde inferior).
- **Crear:** "Nueva tarea", "Fase" e "Hito" usan `newTaskAction`: con una tarea seleccionada, debajo de ella y en su
  misma fase, desde el día después de su fin; sin selección, al final, desde hoy. Nombre "Nueva tarea" (o "Nueva
  fase", "Nuevo hito"), 1 día. La tarea nueva queda seleccionada en la URL y se abre el drawer con el nombre
  seleccionado (tipear lo reemplaza).
- **Selección:** `task` en la URL refleja la tarea seleccionada (`replace`); al entrar con `task` (desde Mis tareas), la
  fila se selecciona y se muestra. Eliminar la tarea seleccionada limpia `task`.
- **Archivado:** banner `Alert` info "Este proyecto está archivado. Podés verlo, pero no editarlo." y todo en solo
  lectura (Gantt, Lista y drawer). El detalle se abre con Enter o "Abrir detalle" del menú: la grilla de solo lectura
  de SVAR no avisa el doble clic en la fila.
- **Estados:** cargando (spinner "Cargando proyecto…" en el área, a los 300 ms); `not-found` / `forbidden` (EmptyState
  h1 "No encontramos este proyecto" / "Puede que no exista o que no seas miembro." + "Ir a proyectos"); `network`
  ("Sin conexión" / "No pudimos conectarnos con el servidor. Revisá tu conexión." + **Reintentar**); `unknown` ("No
  pudimos abrir este proyecto" + el error + **Reintentar** e "Ir a proyectos"); vacío (EmptyState dentro del área:
  "Este proyecto no tiene tareas todavía" / "Empezá con una fase para agrupar el trabajo, o con una tarea suelta." +
  **Nueva tarea** y **Nueva fase**; si está archivado, "Está archivado: no se le pueden agregar tareas." y sin
  acciones).
- **Atajos** (4.5): `n` nueva tarea, `Enter` (en el Gantt) abre el detalle de la seleccionada, `g` `l` / `g` `g`
  cambian de vista, Ctrl/⌘+Z deshace, Ctrl/⌘+Shift+Z o Ctrl+Y rehacen y `?` abre la ayuda (modal "Atajos de
  teclado"). Se ignoran en campos de texto, dentro de un diálogo o menú, con un modal abierto y, salvo deshacer y
  rehacer, con Ctrl/⌘/Alt. Supr y Shift+F10 los resuelven el Gantt y la Lista.
- **Celular** (< 768 px): se abre igual en Gantt (el default de la URL). Con la ventana ≤ 650 px SVAR muestra la
  grilla o el timeline con un botón para pasar de uno al otro, y la grilla se reduce a Nombre; la Lista queda a un
  toque. No se fuerza la Lista: un link compartido tiene que abrir lo mismo en cualquier dispositivo. El drawer ocupa
  todo el ancho.
- **Errores de guardado:** si el servidor rechaza por versión, se revierte lo optimista y toast warning "Otra persona
  cambió esta tarea recién. Actualizamos la vista con su versión." (sync engine); los rechazos de /core en el Gantt y
  la Lista, como toast con su texto.
- **Realtime:** los cambios de otros se aplican sin aviso. Pendiente: el resaltado breve de la fila (1.2 s) y el `Tag`
  "Sin conexión" (el store no expone el estado del realtime; ver 11).

#### 6.6.1 Drawer de tarea (`TaskDrawer`)

Se abre con doble clic en la barra o la fila, Enter sobre la seleccionada, "Abrir detalle" del menú o al crear una
tarea. `Drawer` derecho de 440 px (100% en < 600 px); el Gantt sigue visible e interactivo a la izquierda (sin overlay
oscuro). Clic afuera, Esc (con el foco adentro) o × cierran.

- **Header:** tipo como `Tag` (Tarea / Fase / Hito) + título según el tipo ("Detalle de la tarea", "Detalle de la
  fase", "Detalle del hito"), botón cerrar.
- **Campos**, en este orden (foco inicial en Nombre; si es nueva, con el texto seleccionado):
  1. **Nombre** (TextInput, requerido).
  2. **Tipo** (`SegmentedControl`: Tarea / Fase / Hito). Pasar a Hito fija fin = inicio; de Hito a Tarea o Fase, 1
     día. En una fase con tareas, Tarea e Hito están deshabilitados con la ayuda "Primero sacá las tareas de esta
     fase."
  3. **Fechas**: dos `DateInput` lado a lado, **Inicio** y **Fin** (fin **inclusivo**: una tarea de un día muestra el
     mismo día en los dos). Cambiar el inicio mueve la tarea (el fin se corre igual y conserva la duración, como /core
     y el Gantt); cambiar el fin la alarga o la acorta. Debajo, en `text-subtle`: "Duración: 5 días (12–16 oct)". En
     Hito, un solo campo **Fecha**. En una fase con tareas, deshabilitadas con "Las fechas de una fase salen de sus
     tareas." Fin anterior al inicio → "El fin no puede ser anterior al inicio." al guardar (después, en vivo).
  4. **Responsable** (`UserPicker` simple con los miembros del proyecto, "Sin asignar").
  5. **Avance** (`NumberInput` 0–100, paso 5, sufijo "%") con una barra de progreso al lado. No aparece en hitos. En
     fases es de solo lectura con el valor guardado ("El avance de una fase no se edita desde el detalle."): /core
     todavía no lo calcula (11).
  6. **Fase** (`Select` con las fases del proyecto, con sangría por nivel, sin la propia ni sus descendientes; "Sin
     fase").
  7. **Predecesoras**: lista (nombre + rango de fechas + quitar) y un `Select` "Agregar predecesora…" con las demás
     tareas. **Se aplican al momento** (cada una es su propio cambio en el historial): /core valida al agregar y, si
     rechaza (ciclo, su propia fase), el motivo aparece debajo del select con el texto de /core. Ayuda: "Se agrega al
     momento. La tarea empieza después de que terminan todas sus predecesoras." Sin predecesoras: "No depende de
     ninguna tarea."
- **Footer:** **Eliminar** (ghost danger, izquierda), **Cancelar** y **Guardar** (primario, deshabilitado sin cambios;
  también `Ctrl/⌘ + Enter`). Guardar manda **un solo** `update-task` con los campos 1 a 6 que cambiaron (un changeset)
  y cierra; si la cascada movió otras tareas: toast info "Se movieron 3 tareas que dependían de esta." (cuenta tareas
  e hitos, no las fases recalculadas). Si /core rechaza, el error va al campo (nombre, tipo, fechas, avance, fase) o a
  un `Alert` arriba, y el drawer queda abierto.
- Cerrar con cambios sin guardar → `ConfirmAction` "¿Descartar los cambios?" / "Los cambios que no guardaste en esta
  tarea se pierden." / **Descartar**.
- Eliminar: sin hijas, directo (queda en el historial); con hijas, `ConfirmAction` "¿Eliminar «Diseño» y sus 4
  tareas?" / "Podés recuperarlas desde el historial." → **Eliminar**. Después se cierra y se limpia la selección.
- **Por qué Guardar y no guardar por campo:** la spec pide Cancelar y Descartar, y cambiar fechas y responsable es una
  sola intención que tiene que quedar como un solo cambio revertible (AGENTS §10). Las predecesoras son la excepción:
  no hay una acción del dominio que combine `update-task` con links, y avisar un ciclo recién al guardar sería tarde.
- **Realtime con el drawer abierto:** cada campo muestra lo que tipeó el usuario si lo tocó, o el valor vivo del store
  si no. Un cambio de otra persona se ve al instante en lo que no se está editando y nunca pisa lo que se tipea. Si
  otra persona cambió un campo que el usuario también editó, aparece un `Alert` warning "Otra persona cambió esta
  tarea" / "Lo que no tocaste ya está actualizado. Si guardás, tus cambios en nombre reemplazan los suyos." con
  **Usar sus valores** (descarta lo propio en esos campos). Al guardar se mandan solo los campos que difieren de la
  versión viva. Si otra persona borra la tarea: `Alert` "Esta tarea se eliminó" / "Otra persona la eliminó mientras la
  veías. Podés recuperarla desde el historial.", campos deshabilitados y solo **Cerrar**.
- **Proyecto archivado:** `Alert` info, campos deshabilitados, sin agregar ni quitar predecesoras, footer con
  **Cerrar**.

### 6.7 Lista (`view=list`)

- Grilla de SVAR en árbol, misma jerarquía que el Gantt. Columnas: **Nombre** (con sangría y toggle de fase),
  **Tipo** (ícono), **Inicio**, **Fin** (inclusivo), **Duración** ("5 d"), **Responsable** (avatar 20 + nombre),
  **Avance** (barra + "%"), **Predecesoras** (nombres, elipsis).
- Edición inline en Nombre, Inicio, Fin (no en hitos ni fases con tareas), Responsable y Avance (solo tareas) con
  doble clic, F2 o Enter; Esc cancela. Fecha (calendario de SVAR) y responsable (lista con avatar y "Sin asignar") se
  guardan al elegir. Cada edición es un changeset; si /core la rechaza, la celda queda como estaba y un toast explica
  por qué.
- Doble clic en una celda que no se edita (Tipo, Duración, Predecesoras) abre el detalle. Supr / Backspace eliminan
  (con confirmación si es una fase con tareas). Clic derecho, Shift+F10 o tecla Menú: el menú de 7.4.
- Filas de fase en 600 (sin "Sin asignar" en Responsable); hitos con rombo en la columna Tipo y "—" en Duración.
- Si el área mide menos de 600 px: Nombre, Fin y Avance.

### 6.8 Historial (`/projects/$projectId/history?user=`)

- Al entrar abre el proyecto (`useProject.open`, idempotente: si se viene del Gantt ya está abierto) porque revertir
  es una acción del proyecto, y carga el historial con el filtro de la URL. Los cambios nuevos, propios y de otros,
  aparecen solos (realtime). Título del documento: "Historial · Lanzamiento web".
- `PageHeader` con breadcrumb "‹ Lanzamiento web" (link al Gantt del proyecto), título "Historial", descripción "Cada
  cambio en las tareas queda registrado acá y se puede revertir." y filtro **Persona** (etiqueta visible + `Select`:
  "Todas" + miembros por nombre) que actualiza `user`. En móvil el filtro ocupa todo el ancho.
- `HistoryTimeline`:
  - Grupos por día con encabezado sticky: "Hoy", "Ayer", "lunes, 12 de octubre" (con año si no es el actual). "Ahora"
    se refresca cada minuto.
  - Cada entrada: avatar 28, **nombre** + resumen de `/core` con la primera letra en minúscula ("movió «Diseño» +3 días
    (afectó 5 tareas)"), hora "14:32" en `text-subtle` con la fecha completa como tooltip ("miércoles, 14 de octubre
    de 2026, 14:32"), y botón ghost **Revertir** (aparece en hover, con foco y mientras revierte; siempre visible en
    táctil). En < 600 px, Revertir baja debajo del contenido para que el resumen y el detalle usen todo el ancho.
  - "Ver detalle" despliega la lista de cambios, en orden de lectura del plan (tareas por inicio, después las
    dependencias): por tarea, su nombre en «», un `Tag` si es **Nueva** (success), **Eliminada** (danger) o
    **Restaurada** (primary), y por campo antes → después: **Nombre**, **Tipo**, **Fechas** como rango inclusivo
    ("12–16 oct → 14–18 oct"; **Fecha** en un hito), **Avance** ("20% → 50%"), **Responsable** ("Sin asignar → Ana
    Pérez"), **Fase** ("Sin fase → «Diseño»"); el orden solo si es lo único que cambió. Una creación muestra con qué
    datos nació. Las dependencias se leen "«Desarrollo» depende de «Diseño»" con `Tag` **Nueva** / **Quitada** /
    **Restaurada**. Más de 40 filas: "Y N cambios más."
  - Una entrada revertida muestra `Tag` "Revertido" y no ofrece Revertir. Una reversión muestra `Tag` primary
    "Reversión" y el texto "revirtió [un cambio de Ana]: movió «Diseño» +3 días": el link lleva a la entrada original
    (scroll, foco y resaltado `primary-soft` 2 s). Revertir una reversión vuelve a aplicar el cambio ("deshizo [una
    reversión de Juan]"). "Revertido" se calcula con lo cargado: la reversión vigente más reciente (una reversión
    revertida deja de contar).
- **Revertir** (la decisión es de `/core`; la pantalla la muestra y pide confirmación):
  1. `previewRevert` y, con el `revert` de `/core` sin despachar, si se puede. Mientras tanto el botón muestra
     "Revirtiendo…".
  2. Si `/core` no lo permite: `Modal` sm "No se puede revertir este cambio" con el cambio citado y el motivo
     ("La fase de «Bocetos» está borrada o ya no es una fase. Revertí primero el cambio que la eliminó."; si no
     cambiaría nada: "Las tareas ya están como antes de este cambio, así que no hay nada para revertir.") →
     **Entendido**.
  3. `ConfirmAction` "¿Revertir este cambio?" con el cambio citado (avatar, autor, resumen, "14 oct, 13:01") y "Las
     tareas vuelven a como estaban antes de este cambio. La reversión queda en el historial." → **Revertir**.
  4. Si `/core` detecta conflictos, `Alert` "Algunas tareas cambiaron después de este cambio" con la lista
     ("«Maqueta»: cambió las fechas (Juan Gómez, 13 oct)"), separada según lo que hace `/core`, que revierte solo
     los campos que cambió el original:
     - lo que revertir **va a pisar** (incluido todo lo de una tarea que revertir elimina): `Alert` warning "Si
       revertís, vas a pisar estos cambios:" y botón **Revertir igual** (danger, foco inicial en Cancelar);
     - lo que **se conserva**: "Estos otros se conservan:", o, si no se pisa nada, `Alert` info "Esos cambios se
       conservan: solo vuelve atrás lo que cambió este." con el botón **Revertir** normal.
  5. Un error del dominio al confirmar queda dentro del modal.
- Éxito: el modal se cierra, Revertir queda en "Revirtiendo…" hasta que se guarda, toast success "Cambio revertido."
  y la nueva entrada aparece arriba. Si el guardado falla, el sync engine deshace y avisa; la pantalla no repite el
  aviso.
- Proyecto archivado: `Alert` info "Este proyecto está archivado. Podés ver el historial, pero no revertir cambios." y
  ninguna entrada ofrece Revertir.
- Estados: cargando (`Spinner` "Cargando historial…" a los 300 ms, también mientras abre el proyecto); error al cargar
  (`EmptyState` danger "No pudimos cargar el historial" + causa + **Reintentar**); error en "Cargar más" (`Alert`
  danger "No pudimos cargar más cambios" + **Reintentar**, la lista queda). Si el proyecto no se puede abrir, según
  `useProject.errorCode`:
  - inexistente o sin acceso (`not-found` / `forbidden`; PocketBase no distingue los dos casos): `EmptyState` h1 con
    ícono `alert` "Este proyecto no existe o no tenés acceso" / "Si creés que deberías verlo, hablá con un
    administrador." + **Ir a proyectos**;
  - sin conexión (`network`): `EmptyState` h1 danger "Sin conexión" / "No pudimos conectarnos con el servidor. Revisá
    tu conexión." + **Reintentar**;
  - otro error: `EmptyState` h1 danger "No pudimos abrir este proyecto" + causa + **Ir a proyectos** y **Reintentar**.
- Vacío: "Todavía no hay cambios" / "Cada cambio en las tareas queda registrado acá." Con filtro: "Ana Pérez no hizo
  cambios en este proyecto" / "Probá con otra persona o mirá los cambios de todo el equipo." + **Ver todos**.
- Paginación: de a 30 (`HISTORY_PAGE_SIZE` del store) con botón **Cargar más** al final.

### 6.9 Mis tareas (`/my-tasks?status=&project=`)

- `PageHeader` "Mis tareas" / "Las tareas que tenés asignadas en todos tus proyectos."; los filtros van en las acciones
  (en móvil, uno debajo del otro a todo el ancho).
- Filtros, los dos en la URL (`replace`): `SegmentedControl` **Abiertas / Completadas / Todas** (`status`) y `Select`
  **Proyecto** ("Todos los proyectos" + los proyectos activos donde sos miembro, más los de tus tareas) (`project`).
- Agrupadas por proyecto (por nombre): una `Card` por proyecto con encabezado (nombre 16 px 600 + "3 tareas" en
  `text-muted`, `Tag` danger "1 vencida" si hay, y link "Abrir proyecto ›" al Gantt) y filas de 44 px:
  - un glifo con el lenguaje del Gantt: barra `--app-gantt-task` (tarea), corchete `--app-gantt-summary` (fase) o
    rombo `--app-gantt-milestone` (hito); las completadas, check `success` y nombre en `text-muted`;
  - nombre (500, una línea con elipsis) y, si la tarea está dentro de una fase, debajo "Fase: Diseño" (12 px,
    `text-muted`, una línea con elipsis; las dos líneas entran en los 44 px de la fila);
  - fechas inclusivas "12–16 oct" (tabular; un hito, "12 oct"), con `Tag` danger "Vencida" si su último día ya pasó y
    no está completa, o `Tag` warning "Vence hoy";
  - avance: barra de 64 px + "60%" (los hitos no muestran avance);
  - Toda la fila es un link a `/projects/$id?view=gantt&task=$taskId`, con nombre accesible "Maqueta, en la fase
    Diseño. tarea, 13–18 oct. vencida. avance 40%" (sin fase: "Maqueta. tarea, 13–18 oct. …").
  - En < 768 px la fila pasa a dos renglones: glifo + nombre (y la fase debajo) arriba; fechas, tag y avance abajo.
- Orden: vencidas primero, después las que vencen hoy, el resto de las abiertas y al final las completadas; dentro, por
  fecha de fin. "Hoy" se revisa cada minuto.
- Cargando: `Spinner` "Cargando tus tareas…" (300 ms); al cambiar de filtro, la lista anterior queda atenuada mientras
  carga. Error: `EmptyState` danger "No pudimos cargar tus tareas" + causa + **Reintentar**.
- Vacío: abiertas "No tenés tareas abiertas" / "Cuando te asignen una, aparece acá."; completadas "Todavía no
  completaste tareas" / "Cuando una tarea tuya llegue al 100% de avance, aparece acá."; todas "No tenés tareas
  asignadas"; con filtro de proyecto "No tenés tareas abiertas en «Lanzamiento web»" / "Probá con otro proyecto, o
  mirá las de todos." + **Ver todos los proyectos**.

### 6.10 Usuarios (`/admin/users`, solo admin)

- `PageHeader` "Usuarios" / "Quién puede entrar a Gantt PM y con qué rol."; acción **Nuevo usuario** (primario,
  ícono `plus`).
- Arriba de la tabla: buscador (`TextInput` con ícono `search`, borrable, "Buscar por nombre o email"; ignora tildes y
  mayúsculas) y a la derecha el conteo en `text-subtle` ("4 usuarios · 1 desactivado"; buscando, "1 de 4").
- Tabla dentro de una `Card` sin padding. Es una tabla ARIA (`table`/`row`/`columnheader`/`cell`) sobre CSS grid, así
  en celular cambia de forma sin perder la semántica:
  - Columnas: **Usuario** (avatar 32 + nombre 500 + email `text-muted` en 13 px, con elipsis), **Rol** (`Tag` primary
    "Admin" o neutral "Miembro"), **Estado** (`Tag` success "Activo" o neutral "Desactivado") y **Acciones** (`Menu`
    "…", ícono `dots-h`; encabezado solo para lectores). Encabezado de 36 px en `surface-alt`, filas de 56 px.
  - Las filas no son clickeables: sin hover (además, el hover se comía el fondo de los tags).
  - Celular (< 768 px): cada fila es un bloque con avatar + nombre + email y el menú arriba a la derecha, y los tags
    de rol y estado abajo, alineados con el nombre. El encabezado queda solo para lectores.
  - Orden por nombre (activos y desactivados mezclados: una fila no salta de lugar al desactivarla).
- Desactivados: avatar atenuado (`Avatar muted`) y nombre en `text-muted` (en lugar de opacidad .6 en el texto, que
  bajaba el contraste de AA).
- **La propia cuenta** lleva `Tag` primary "Vos" junto al nombre y no se puede cambiar: el menú muestra el encabezado
  "No podés cambiar tu propia cuenta" y **Hacer miembro** / **Desactivar** deshabilitados. Decisión: tampoco con
  confirmación. Quitarse el admin o desactivarse uno mismo deja afuera a quien lo hace (y puede dejar al equipo sin
  administradores); si hace falta, lo hace otro admin. Es una protección de la UI: las rules permiten que un admin se
  cambie a sí mismo.
- Menú de otro usuario activo: **Hacer admin** / **Hacer miembro**, **Reenviar invitación**, separador, **Desactivar**
  (danger). Desactivado: **Hacer admin** / **Hacer miembro**, separador, **Reactivar** (sin reenviar: no podría
  ingresar igual).
- **Nuevo usuario** (Modal md): descripción "Le mandamos un mail para que elija su contraseña. El link vale 24 horas: si
  vence, reenviá la invitación." Campos **Nombre** (req., máx. 80), **Email** (req.) y **Rol** (`Select`: Miembro (por
  defecto) / Administrador) con ayuda según el rol: "Ve los proyectos en los que lo sumes y puede editar sus tareas." /
  "Ve todos los proyectos, los crea y archiva, y administra usuarios." Botón **Crear y enviar invitación** →
  "Creando…"; Enter en un campo envía.
  - Validación local: "Ingresá el nombre.", "Ingresá el email.", "Revisá el formato del email.".
  - Email repetido (del servidor) → en el campo: "Ya hay un usuario con este email.".
  - Éxito con mail: se cierra, toast success "Invitación enviada a ana@empresa.com." y la fila aparece en la tabla.
  - Cuenta creada pero **sin mail** (por ejemplo, el límite de envíos de reset): el modal pasa a "Creamos la cuenta de
    Ana Pérez" con `Alert` warning "No pudimos mandar la invitación" / "Puede pasar si se mandaron muchos mails
    seguidos. Esperá unos minutos y reenviala: hasta que le llegue, no puede ingresar. También la podés reenviar más
    tarde desde el menú del usuario." y los botones **Cerrar** y **Reenviar invitación** ("Reenviando…"). Si el reenvío
    falla, el error queda en el modal; si sale, toast "Invitación enviada a ana@empresa.com." y se cierra.
- **Cambio de rol** (con confirmación, porque cambia lo que otra persona puede hacer):
  - `ConfirmAction` primary "¿Hacer admin a Ana Pérez?" / "Va a ver todos los proyectos, crearlos y archivarlos, y
    administrar usuarios." → **Hacer admin**.
  - `ConfirmAction` danger (quita acceso) "¿Hacer miembro a Ana Pérez?" / "Deja de administrar proyectos y usuarios.
    Solo va a ver los proyectos en los que es miembro." → **Hacer miembro**.
  - El cambio se ve en el tag: sin toast.
- **Desactivar:** `ConfirmAction` danger "¿Desactivar a Ana Pérez?" / "No va a poder ingresar. Sus tareas y su
  historial se conservan, y la podés reactivar cuando quieras." → **Desactivar** ("Desactivando…"). Se ve en la fila:
  sin toast.
- **Reactivar:** directo (devuelve acceso, no quita nada); si falla, toast error.
- **Reenviar invitación:** `ConfirmAction` primary "¿Reenviar la invitación a Ana Pérez?" / "Le mandamos a
  ana@empresa.com un link para elegir su contraseña. Si ya le mandaste uno hace menos de 2 minutos, no sale otro: esperá
  y probá de nuevo." → **Reenviar**. Éxito: toast "Invitación reenviada a ana@empresa.com.". Lleva confirmación (antes
  era directo) porque manda un mail a otra persona y porque es el lugar para avisar del límite: PocketBase 0.40.5
  ignora en silencio un segundo pedido de reset para la misma cuenta dentro de los 2 minutos.
- Estados: cargando (`Spinner` "Cargando usuarios…" a los 300 ms; al volver se ve la lista anterior mientras recarga),
  error (`EmptyState` danger "No pudimos cargar los usuarios" + causa + **Reintentar**), vacío ("Todavía no hay
  usuarios" / "Sumá a tu equipo: cada persona recibe un mail para elegir su contraseña." + **Nuevo usuario**) y búsqueda
  sin resultados ("No encontramos a nadie" / "Nadie coincide con «xyz»." + **Limpiar búsqueda**).
- Sin permiso (member que entra por URL): EmptyState "No tenés acceso a esta sección" (lo resuelve la ruta; la pantalla
  no carga usuarios).

---

## 7. Gantt

Lo implementa la Fase 5 con SVAR Gantt MIT, siguiendo la escalera de extensión. Todo color sale de `--app-gantt-*`,
salvo el de cada persona al colorear por responsable (`PERSON_COLORS`, 2.1).
Contrato y uso desde la pantalla: `src/gantt/README.md`.

### 7.1 Estructura y medidas

- Grilla a la izquierda de 360 px (redimensionable con el separador), columnas: **Nombre** (árbol), **Responsable**
  (avatar 20; el título es un ícono de persona con "Responsable" como nombre accesible), **Inicio** y **Fin**
  (inclusivo), en "12 oct" con la fecha completa como tooltip. Duración y Avance están en la Lista (6.7) y se pueden
  sumar (`GANTT_COLUMNS_FULL`); por defecto no van, para que el timeline sea el protagonista.
- Si el área del Gantt mide menos de 600 px, la grilla se reduce a la columna Nombre (200 px). Con la ventana en
  ≤ 650 px, SVAR muestra grilla o timeline con un botón para pasar de uno al otro.
- Filas de 36 px; escala de dos niveles de 28 px cada uno, en 12 px 500 `text-muted`, fondo `surface`.
- Fines de semana sombreados con `--app-gantt-weekend` (zoom día y semana), en el fondo y en la escala.
- **Hoy:** línea vertical de 2 px `--app-gantt-today` en el centro del día y, en la escala, el día en una pastilla
  `--app-gantt-today` ("Hoy" en zoom día; la inicial en zoom semana). En zoom mes no hay línea (SVAR solo marca días
  en escalas por día): el mes actual va en `--app-gantt-today` 600 en la escala; también la semana actual en zoom
  semana.

### 7.2 Barras (template)

- **Tarea:** barra de 24 px de alto, radio 4, `--app-gantt-task`; la parte completada en `--app-gantt-task-progress`
  (de izquierda a derecha según `progress`). Adentro: nombre en 12 px 500 blanco con elipsis y, a la derecha, el
  avatar del responsable de 20 px con aro blanco de 1.5 px. Si el nombre (y el avatar) no entran —se mide el texto— o
  la barra mide menos de 72 px, el nombre y el avatar se muestran **a la derecha de la barra** (después de la manija
  de dependencia) en `text`, con un halo del color de fondo para que las flechas no lo tapen.
- **Fase (summary):** corchete de 16 px (barra de 10 px con los extremos en punta hacia abajo), `--app-gantt-summary`;
  el nombre va **a la derecha** en 12 px 600 `text`. Avance como relleno más oscuro; en las fases no se arrastra.
- **Hito:** rombo de 17 px (cuadrado de 12 rotado) `--app-gantt-milestone`, nombre a la derecha en 12 px 500.
- **Hover:** la barra se aclara 10%; aparecen el marcador de avance (abajo, con el %) y las manijas de dependencia
  (círculos de 12 px con borde primario). Redimensionar: tomando el 20% de cada punta (el cursor cambia).
- **Seleccionada:** anillo de 2 px `--app-color-primary` con 2 px de separación (en la fase, un halo primario), el
  nombre de afuera en `primary-text`, y la fila con `--app-gantt-row-selected` en grilla y timeline. El mismo anillo
  marca el foco de teclado.
- **Tooltip** (el nativo del navegador): nombre; tipo, fechas inclusivas y duración ("Tarea · 12–16 oct · 5 días");
  responsable; avance.
- **Colores:** por tipo (lo de arriba, el default) o por responsable (7.6).

### 7.3 Dependencias, zoom e interacción

- Flechas de 1.5 px `--app-gantt-link` con punta; en hover o seleccionada, `--app-gantt-link-active` y 2 px. Clic en
  una flecha la selecciona; Supr la borra.
- **Zoom** (`zoom` en la URL):

| Zoom | Escala superior | Escala inferior | Ancho de celda |
|---|---|---|---|
| Día | mes y año ("octubre 2026") | día ("lu 12"; hoy, "Hoy") | 40 px por día |
| Semana | semana ("12–18 oct", "28 sep – 4 oct"; con el año si no es el actual) | inicial del día ("L") | 18 px por día (126 por semana) |
| Mes | año ("2026") | mes ("oct") | 120 px por mes |

- La semana tiene una fila de días para poder sombrear fines de semana y marcar hoy: SVAR solo lo permite en escalas
  por día.
- Arrastrar mueve en días enteros; redimensionar cambia el fin; la cascada la decide `/core` y SVAR solo muestra el
  resultado.
- Doble clic → drawer. Clic derecho (o Shift+F10 / tecla Menú) → menú contextual.

### 7.4 Menú contextual y toolbar

- **Menú contextual** de tarea (`ContextMenu`, el mismo en Gantt y Lista): **Abrir detalle** (Enter), separador,
  **Nueva tarea debajo**, **Nueva tarea dentro** (solo fases), separador, **Meter en «Diseño»** (si la de arriba es
  una fase), **Quitar de la fase** (si tiene padre; queda justo debajo de la fase), **Convertir en hito** / **Convertir
  en fase** (tareas) o **Convertir en tarea** (hitos y fases sin tareas), separador, **Eliminar** (danger, Supr).
  - "Nueva tarea debajo": misma fase, justo debajo, desde el día después del fin; "dentro": al final de la fase, desde
    su inicio. La tarea nueva queda seleccionada y se abre su detalle.
  - "Eliminar" de una fase con tareas pide confirmación (6.6.1).
  - En un proyecto archivado, solo **Abrir detalle**.
- Sobre un espacio vacío del timeline: **Nueva tarea**, **Nueva fase**, **Nuevo hito** (al final, desde hoy).
- Controles de la vista (`GanttToolbar` / `useGanttToolbarItems`): **Hoy** (centra el timeline en hoy), **Expandir
  fases** y **Colapsar fases** (íconos con tooltip) y, si la pantalla los pide, el segmentado Día / Semana / Mes y el
  de colores ("Colores" en `text-muted` + **Tipo / Responsable**, nombre accesible "Colores de las barras"). La pantalla
  los suma a su `Toolbar` (6.6).

### 7.5 Locale

- Los textos de Gantt y Grid vienen solo en inglés/chino: `src/gantt/locale-es.ts` traduce todas sus claves con este
  vocabulario: Tarea, Fase, Hito, Inicio, Fin, Duración, Avance, Responsable, Predecesoras, Hoy, días.
- Fechas: `dd/mm/aaaa` en inputs; `12 oct` en celdas; `12–16 oct` en rangos del mismo mes; `28 oct – 3 nov` si cambian.

### 7.6 Colores por responsable y leyenda

Para ver de un vistazo cuánto trabajo tiene cada persona. Se activa con **Colores: Responsable** (`color=owner` en la
URL, así se puede compartir el link); el default es **Tipo** (7.2). Cambiar el modo no re-inicializa SVAR: va por
contexto al template.

- **Color de cada persona:** `PERSON_COLORS` (2.1) según su posición en los miembros del proyecto. No se repite hasta
  pasar los 10 miembros, y un miembro nuevo (va al final) no les cambia el color a los demás. Con más de 10, se repite
  y el avatar sigue diferenciando.
- **Tarea:** barra en el color de la persona; la parte completada, el mismo color 22% más oscuro.
- **Hito:** rombo en el color de la persona, con el avatar junto al nombre.
- **Sin asignar** (o con uno que ya no es miembro): barra "vacía" `--app-gantt-owner-none` con borde punteado
  `--app-gantt-owner-none-border` y el nombre en `--app-gantt-owner-none-text`; el rombo, en el gris del borde.
- **Fase:** corchete neutro `--app-gantt-phase-neutral`, para que el único color fuerte sea el de las personas (una
  fase agrupa trabajo de varios).
- **Avatar:** las iniciales del responsable van en su color, en la barra y en la columna Responsable (también el de
  una fase), así cada persona
  tiene un solo color en toda la vista. Con foto, la foto. Fuera del Gantt (header, Lista) los avatares siguen con su
  color de siempre.
- **El color no es la única señal:** el avatar va en la barra o al lado (en el hito, junto al nombre), el tooltip dice el responsable y la leyenda
  pone nombre a cada color.
- **Leyenda** ("Tareas por persona", `GanttOwnerLegend`): una fila que hace wrap, 13 px. Título en `text-muted`; por
  cada miembro, en orden de colores: muestra de 16 × 10 px (radio 3) en su color, avatar 20, nombre (máx. 160 px, con
  elipsis) y la cantidad en 600 con cifras tabulares. Al final, **Sin asignar** con la muestra punteada, solo si
  hay alguna. Un miembro sin tareas sigue en la lista, con nombre y número en `text-subtle` (se ve quién está libre).
  - **Qué cuenta:** tareas e hitos activos, terminados o no (lo mismo que se ve pintado); las fases no cuentan
    (`countTasksByAssignee` en `/core`). Se actualiza con cada cambio, también los que llegan por realtime.
  - **Accesibilidad:** `ul` con nombre "Tareas por persona"; cada entrada se lee "Laura Gómez: 2 tareas" (texto
    oculto para lectores).

---

## 8. Accesibilidad

- **Foco:** anillo de 2 px `--app-color-primary` con 2 px de separación (`--app-focus-ring`) en todo elemento
  interactivo con `:focus-visible`, incluidos los controles de SVAR (que lo quitan por defecto: se restaura en
  `theme.css`).
- **Teclado:** todo control es alcanzable con Tab en orden visual. Menús con flechas, Inicio/Fin, Enter y Esc; el foco
  vuelve al disparador al cerrar. Modales y drawer atrapan el foco y lo devuelven al cerrar.
- **Semántica:** landmarks `header`, `nav` (con `aria-label="Navegación principal"`), `main`. Un solo `h1` por pantalla
  (el del `PageHeader`). Botones de solo ícono con `aria-label`. `aria-current="page"` en la navegación.
  `aria-invalid` + `aria-describedby` en campos con error. Toggles con `aria-pressed`, pestañas con roles `tablist`/`tab`.
- **Anuncios:** los toasts usan `role="status"` (`aria-live="polite"`); los errores de formulario, `role="alert"`.
- **Color:** estados siempre con texto o ícono además del color (Tags con texto, error con ícono).
- **Movimiento:** se respeta `prefers-reduced-motion`.
- **Zoom:** usable al 200% y a 320 px de ancho (salvo el timeline, que scrollea).
- **Gantt:** la lista es la alternativa accesible del timeline (todo lo que se hace arrastrando se puede hacer desde el
  drawer o la lista).

---

## 9. Microcopy

### 9.1 Reglas

- **Voseo** siempre: "Ingresá", "Elegí", "Revisá", "Podés". Nunca "usted" ni tuteo.
- Frases cortas, en positivo, sin culpa: "Revisá el formato del email", no "Email inválido".
- Botones con verbo en infinitivo y objeto cuando hace falta: "Guardar cambios", "Crear proyecto", "Enviar link".
- Gerundio mientras carga: "Guardando…", "Ingresando…" (con el carácter `…`).
- Sin punto final en botones, títulos, tags y opciones de menú; con punto en frases de ayuda, errores y toasts.
- Comillas « » para nombres de tareas y proyectos dentro de mensajes.
- Fechas: `dd/mm/aaaa` en inputs, `12 oct` y `lunes 12 de octubre` en textos, hora `14:32` (24 h).
- Sin emojis.

### 9.2 Vocabulario

| Usamos | No usamos |
|---|---|
| Proyecto, tarea, fase, hito | Task, summary, milestone, grupo |
| Responsable | Asignado, owner |
| Avance | Progreso, % completado |
| Predecesoras / depende de | Links, dependencias FS |
| Historial, cambio, revertir | Changeset, log |
| Deshacer / rehacer (solo para tus últimos cambios de la sesión, desde la toolbar) | Deshacer para el Historial (ahí es "revertir") |
| Miembro, administrador (Admin en tags) | Member, admin user |
| Ingresar, cerrar sesión | Login, logout, salir |
| Desactivar / reactivar usuario | Borrar, bloquear |
| Archivar / desarchivar proyecto | Eliminar proyecto |

### 9.3 Mensajes estándar

| Situación | Texto |
|---|---|
| Error de red | No pudimos conectarnos con el servidor. Revisá tu conexión. |
| Error desconocido | Algo salió mal. Probá de nuevo en un rato. |
| Sesión vencida | Tu sesión venció. Ingresá de nuevo para seguir. |
| Rate limit | Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo. |
| Sin permiso | No tenés permiso para hacer esto. |
| Conflicto de versión | Otra persona cambió esta tarea recién. Actualizamos la vista con su versión. |
| Guardado (cuando no se ve) | Cambios guardados. |

---

## 10. Convención ruta → pantalla

- Cada pantalla vive en `src/features/<pantalla>/` y exporta un componente `<Nombre>Screen` desde su `index.ts`.
- Los search params de cada pantalla se definen con Zod **en la feature** (`src/features/<pantalla>/search.ts`), y la
  ruta los importa para `validateSearch`. Así la pantalla conoce su tipo sin importar `src/routes`.
- La ruta renderiza la pantalla con props:
  - los path params ya tipados (`projectId`);
  - `search`: el objeto validado (con defaults aplicados);
  - `onSearchChange(patch, { replace? })`: mezcla `patch` con los search params actuales y navega. Por defecto
    `replace: true` (filtros, zoom, selección: no ensucian el historial del navegador); `replace: false` para cambios
    que el usuario espera poder deshacer con "Atrás" (cambiar de Gantt a Lista).
  - El tipo genérico es `ScreenProps<Search>` de `src/features/screen.ts`.
- Para ir a **otra** pantalla, las features usan `Link` o `useNavigate` de `@tanstack/react-router` con rutas tipadas
  (el router se registra globalmente en `src/router.ts`). Nunca importan `src/routes`.
- Los datos llegan por acciones del store (`src/store`), nunca de `src/pb`.
- El título del documento lo pone la pantalla con `useDocumentTitle("Mis tareas")` de `src/ui`.

---

## 11. Abierto para las fases siguientes

- **Fase 5 (resuelto en la 5b):** la fase es un corchete dibujado por el template, sin parches (7.2).
- **Avance de las fases:** 6.6.1 dice que se muestra calculado; `/core` hoy no lo calcula. El Gantt y la Lista muestran
  el guardado y no dejan editarlo. Falta la regla en `/core` (por ejemplo, promedio ponderado por duración).
- **Tooltip de la barra:** hoy es el nativo del navegador (7.2). Si se quiere uno propio (400 ms, con avatar), va como
  componente de `/src/ui`.
- **Fase 6 (resuelto en la 6b):** ayuda de atajos (`?`, 6.6). (La paginación del historial quedó en 6.8 y la vista de
  usuarios en celular, en 6.10.)
- **Realtime en el proyecto (6.6):** el `Tag` "Sin conexión" y el resaltado de la fila cambiada por otra persona
  necesitan que el store exponga el estado de la suscripción (`SyncEngine` / `useProject` no lo tienen); los ids
  remotos ya llegan en `lastChange`.
- **Tema y borradores:** si en el uso real molesta perder un borrador al cambiar de tema, evaluar mantener siempre
  `Willow` y resolver el oscuro solo con variables (ver `docs/ui-ux.md` §2.5 y el reporte de la Fase 3).
