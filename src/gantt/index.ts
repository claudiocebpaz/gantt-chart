/**
 * Adapter de SVAR Gantt (AGENTS §8). Es lo único que las pantallas usan del Gantt: ningún tipo de SVAR sale de acá.
 * Contrato en src/gantt/README.md.
 */
export { GanttView, useGanttStore } from './GanttView';
export type { GanttViewProps, ProjectStore } from './GanttView';
export { DEFAULT_COLUMNS, DEFAULT_ZOOM_LEVELS, ROW_HEIGHT, SCALE_HEIGHT, formatDayMonthYear } from './config';
export type {
  GanttBarProps,
  GanttCellProps,
  GanttColumn,
  GanttContextTarget,
  GanttScale,
  GanttScaleUnit,
  GanttTaskView,
  GanttViewHandle,
  GanttZoom,
  GanttZoomLevel,
} from './types';
