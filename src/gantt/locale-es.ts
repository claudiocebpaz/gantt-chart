// Textos en español de SVAR Gantt 2.8.1 y SVAR Grid 2.7.6 (sus paquetes de locale traen solo inglés y chino).
//
// Base: TODAS las claves de `en` de `@svar-ui/gantt-locales` 2.8.1 y `@svar-ui/grid-locales` 2.7.5 (la que usa
// react-grid 2.7.6). Gantt y Grid completan con inglés lo que falte (`locale.extend(en, true)`), así que una clave
// que no esté acá se vería en inglés: el test de contrato `locale.test.tsx` compara contra los paquetes instalados.
// Vocabulario de docs/ui-ux.md §7.5 y §9.2: tarea, fase, hito, inicio, fin, duración, avance, responsable,
// predecesoras. Muchas claves son de funciones que no usamos (PRO, editor y toolbar de SVAR): se traducen igual.
//
// Se aplica con `LocaleTexts` de /src/ui, que se suma al locale `es` que ya pone `AppProviders` (core y calendario).

/** Textos de SVAR Gantt (grupo `gantt`). */
export const GANTT_TEXTS_ES = {
  // Encabezados y grilla
  'Task name': 'Nombre',
  'Start date': 'Inicio',
  'Add task': 'Agregar tarea',
  Duration: 'Duración',
  Task: 'Tarea',
  Milestone: 'Hito',
  'Summary task': 'Fase',
  Resources: 'Recursos',
  WBS: 'EDT',
  Hours: 'Horas',
  Capacity: 'Capacidad',

  // Editor
  Save: 'Guardar',
  Delete: 'Eliminar',
  Name: 'Nombre',
  Description: 'Descripción',
  Type: 'Tipo',
  'End date': 'Fin',
  Progress: 'Avance',
  Manual: 'Manual',
  Inactive: 'Inactiva',
  'Skip resource calendars': 'Ignorar calendarios de recursos',
  Predecessors: 'Predecesoras',
  Successors: 'Sucesoras',
  'Add task name': 'Escribí el nombre de la tarea',
  'Add description': 'Agregá una descripción',
  'End-to-start': 'Fin a inicio',
  'Start-to-start': 'Inicio a inicio',
  'End-to-end': 'Fin a fin',
  'Start-to-end': 'Inicio a fin',
  'No links': 'Sin dependencias',
  'No assignments': 'Sin asignaciones',
  'No segments': 'Sin segmentos',
  'Add resource': 'Agregar recurso',
  Resource: 'Recurso',
  General: 'General',
  Scheduling: 'Planificación',
  Deadline: 'Fecha límite',
  None: 'Ninguna',
  'Start no earlier than': 'Empieza no antes del',
  'Start no later than': 'Empieza no después del',
  'Finish no earlier than': 'Termina no antes del',
  'Finish no later than': 'Termina no después del',
  'Must start on': 'Tiene que empezar el',
  'Must finish on': 'Tiene que terminar el',
  Constraint: 'Restricción',
  Links: 'Dependencias',
  Lag: 'Desfase',
  Segments: 'Segmentos',
  Ungrouped: 'Sin agrupar',
  Unassigned: 'Sin asignar',
  Unschedule: 'Quitar fechas',

  // Menú contextual y toolbar
  Add: 'Agregar',
  'Child task': 'Tarea dentro',
  'Task above': 'Tarea arriba',
  'Task below': 'Tarea debajo',
  'Convert to': 'Convertir en',
  Edit: 'Editar',
  Cut: 'Cortar',
  Copy: 'Copiar',
  Paste: 'Pegar',
  Move: 'Mover',
  Up: 'Arriba',
  Down: 'Abajo',
  Indent: 'Meter en la fase de arriba',
  Outdent: 'Quitar de la fase',
  Split: 'Dividir',
  Segment: 'Segmento',

  // Toolbar
  'New task': 'Nueva tarea',
  'Move up': 'Subir',
  'Move down': 'Bajar',
  Undo: 'Deshacer',
  Redo: 'Rehacer',

  // Formatos
  Week: 'Semana',
  Q: 'Trimestre',

  // Conflictos
  Conflicts: 'Conflictos',
  'No conflicts found': 'No hay conflictos',
  'Link violation': 'Dependencia no respetada',
  'Constraint violation': 'Restricción no respetada',
  'From link': 'Por dependencia',
  'Remove link': 'Quitar dependencia',
  'Move task': 'Mover tarea',
  'Remove constraint': 'Quitar restricción',
} as const;

/** Textos de SVAR Grid (grupo `grid`), los de su menú contextual y toolbar. */
export const GRID_TEXTS_ES = {
  'Add before': 'Agregar arriba',
  'Add after': 'Agregar debajo',
  Copy: 'Copiar',
  Cut: 'Cortar',
  Paste: 'Pegar',
  Delete: 'Eliminar',
  'New row': 'Nueva fila',
  'Move up': 'Subir',
  'Move down': 'Bajar',
  Undo: 'Deshacer',
  Redo: 'Rehacer',
  selected: 'seleccionadas',
} as const;

/** Lo que se pasa a `LocaleTexts`: un grupo por componente de SVAR. Estable (constante de módulo). */
export const GANTT_LOCALE_ES = { gantt: GANTT_TEXTS_ES, grid: GRID_TEXTS_ES } as const;
