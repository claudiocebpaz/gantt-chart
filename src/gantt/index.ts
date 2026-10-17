/**
 * Adapter de SVAR Gantt y Grid (AGENTS §8). Es lo único que las pantallas usan del Gantt y la Lista: ningún tipo de
 * SVAR sale de acá. Contrato en src/gantt/README.md.
 */
export { GanttView, useGanttStore } from './GanttView';
export type { GanttViewProps, ProjectStore } from './GanttView';
export { ListView } from './ListView';
export type { ListViewProps } from './ListView';
export { GanttToolbar, useGanttToolbarItems } from './GanttToolbar';
export type { GanttToolbarProps } from './GanttToolbar';
export { GanttOwnerLegend } from './OwnerLegend';
export type { GanttOwnerLegendProps } from './OwnerLegend';
export { useDeleteTask, useTaskMenu, taskMenuItems } from './taskMenu';
export type { TaskMenuContext } from './taskMenu';
export { NEW_TASK_TEXT, newTaskAction } from './commands';
export type { NewTaskOptions } from './commands';
export { DEFAULT_COLUMNS, DEFAULT_ZOOM_LEVELS, ROW_HEIGHT, SCALE_HEIGHT } from './config';
export {
  ASSIGNEE_COLUMN,
  DURATION_COLUMN,
  END_COLUMN,
  GANTT_COLUMNS,
  GANTT_COLUMNS_COMPACT,
  GANTT_COLUMNS_FULL,
  NAME_COLUMN,
  PROGRESS_COLUMN,
  START_COLUMN,
} from './columns';
export { ZOOM_LEVELS, highlightDay } from './zoom';
export { TaskBar } from './templates/TaskBar';
export type {
  GanttBarProps,
  GanttCellProps,
  GanttColorBy,
  GanttColumn,
  GanttContextTarget,
  GanttScale,
  GanttScaleUnit,
  GanttTaskView,
  GanttViewHandle,
  GanttZoom,
  GanttZoomLevel,
} from './types';
