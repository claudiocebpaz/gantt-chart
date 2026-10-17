// Tipos públicos del adapter del Gantt, en términos del dominio. Ningún tipo de SVAR sale de acá:
// las pantallas (Fase 6) y la parte visual (Fase 5b) trabajan con estos.
import type { ComponentType } from 'react';
import type { DateOnly, TaskType } from '@core/domain';
import type { IconName } from '@/ui';

/** Nivel de zoom del timeline (search param `zoom`). */
export type GanttZoom = 'day' | 'week' | 'month';

/** Cómo se colorean las barras (search param `color`): por tipo de tarea o por responsable. */
export type GanttColorBy = 'type' | 'owner';

/** Una tarea tal como la muestra el Gantt (lo que reciben el template de barra y las celdas). */
export interface GanttTaskView {
  id: string;
  text: string;
  type: TaskType;
  /** Primer día. */
  start: DateOnly;
  /** Fin **exclusivo** (como en el dominio). Hito: igual a `start`. Para mostrar: `toDisplayEnd`. */
  end: DateOnly;
  /** 0..100 */
  progress: number;
  /** Id del responsable, o `null`. */
  assignee: string | null;
  /** Fase que la contiene en el Gantt, o `null` en la raíz. */
  parent: string | null;
}

/** Props del template de barra (Fase 5b). */
export interface GanttBarProps {
  task: GanttTaskView;
  /** Ancho de la barra en px (0 en un hito). Sirve para decidir si el nombre entra adentro. */
  width: number;
  /** Alto de la barra en px. */
  height: number;
}

/** Props de una celda propia de la grilla del Gantt. */
export interface GanttCellProps {
  task: GanttTaskView;
}

/** Columna de la grilla del Gantt. */
export interface GanttColumn {
  /**
   * `text` es la columna del árbol (sangría y toggle de fase los pone SVAR: no le pongas `cell`).
   * `start` y `end` son las fechas. Cualquier otro id es una columna propia (con `text` o `cell`).
   */
  id: string;
  /** Título de la columna (también el nombre accesible si va un ícono). */
  header: string;
  /** Ícono en lugar del título (columnas angostas, como la del avatar del responsable). */
  headerIcon?: IconName;
  width?: number;
  /** Reparte el ancho que sobra (en vez de `width`). */
  flexgrow?: number;
  align?: 'left' | 'center' | 'right';
  /** Texto de la celda. */
  text?: (task: GanttTaskView) => string;
  /** Componente de la celda (si está, gana sobre `text`). */
  cell?: ComponentType<GanttCellProps>;
}

export type GanttScaleUnit = 'year' | 'quarter' | 'month' | 'week' | 'day';

/** Una fila de la escala del timeline. */
export interface GanttScale {
  unit: GanttScaleUnit;
  step: number;
  /**
   * Formato de SVAR (`'%F %Y'`, `'%j'`, `'%M'`…, con el locale activo) o una función que recibe el inicio de la
   * celda y el inicio de la siguiente (fin exclusivo).
   */
  format: string | ((start: DateOnly, next: DateOnly) => string);
  /** Clase CSS extra para la celda que arranca en `date`. */
  css?: (date: DateOnly) => string;
}

/** Escalas y ancho de celda (de la unidad más chica) de un nivel de zoom. */
export interface GanttZoomLevel {
  scales: GanttScale[];
  cellWidth: number;
}

/** Dónde se abrió el menú contextual. */
export interface GanttContextTarget {
  /** Tarea bajo el puntero (barra o fila), o `null` si fue sobre un espacio vacío. */
  taskId: string | null;
  /** Posición del puntero (en `0, 0` si se abrió con el teclado: usar `anchor`). */
  x: number;
  y: number;
  /** Elemento sobre el que se abrió (barra, fila o el contenedor). */
  anchor: HTMLElement;
}

/** Métodos imperativos del Gantt (por `ref`). */
export interface GanttViewHandle {
  /** Lleva el timeline a una fecha (queda en el borde izquierdo). */
  scrollToDate(date: DateOnly): void;
  /** Centra el timeline en hoy (botón "Hoy"). */
  scrollToToday(): void;
  /** Abre todas las fases. */
  expandAll(): void;
  /** Cierra todas las fases. */
  collapseAll(): void;
}
