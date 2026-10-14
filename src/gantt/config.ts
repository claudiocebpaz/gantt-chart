// Configuración tipada del Gantt: escalas por zoom, columnas y las props de SVAR que usamos.
// Solo expone props de la edición MIT (AGENTS §8.1): `MitGanttProps` es una lista blanca y un chequeo de tipos
// impide que se cuele una prop PRO. Lo visual fino (formatos, anchos, locale, fines de semana) lo afina la Fase 5b.
import { createElement, type ComponentProps, type ComponentType, type FC } from 'react';
import type { Gantt, IColumnConfig, IScaleConfig, ITask } from '@svar-ui/react-gantt';
import { addCalendarDays, type DateOnly, toDisplayEnd } from '@core/domain';
import { fromSvarDate, toTaskView } from './mapping';
import type { GanttBarProps, GanttCellProps, GanttColumn, GanttScale, GanttZoom, GanttZoomLevel } from './types';

type GanttProps = ComponentProps<typeof Gantt>;

/**
 * Props de SVAR Gantt que usa el adapter. Todas MIT (ver SVAR_SURFACE.md). Para sumar una: verificar en los tipos
 * instalados y en la doc que no sea PRO, agregarla acá y en SVAR_SURFACE.md, con su test de contrato.
 */
export type MitGanttProps = Pick<
  GanttProps,
  | 'tasks'
  | 'links'
  | 'scales'
  | 'columns'
  | 'cellWidth'
  | 'cellHeight'
  | 'scaleHeight'
  | 'lengthUnit'
  | 'durationUnit'
  | 'readonly'
  | 'taskTemplate'
  | 'highlightTime'
  | 'cellBorders'
  | 'init'
>;

/** Props que la documentación de SVAR marca como PRO. En MIT tipan pero no hacen nada: nunca se usan. */
type ProGanttProps =
  | 'schedule'
  | 'criticalPath'
  | 'baselines'
  | 'undo'
  | 'calendar'
  | 'calendars'
  | 'splitTasks'
  | 'summary'
  | 'markers'
  | 'resources'
  | 'assignments'
  | 'groupBy'
  | 'wbs'
  | 'placeholderRow'
  | 'unscheduledTasks'
  | 'inactiveTasks'
  | 'slack'
  | 'deadlines'
  | 'progressLine'
  | 'sCurve'
  | 'rollups'
  | 'projectStart'
  | 'projectEnd';

// Falla en compilación si alguien agrega una prop PRO a la lista blanca.
type NoPro<T> = [Extract<keyof T, ProGanttProps>] extends [never] ? true : never;
export const MIT_ONLY: NoPro<MitGanttProps> = true;

/** Medidas base (docs/ui-ux.md §7.1). */
export const ROW_HEIGHT = 36;
export const SCALE_HEIGHT = 28;

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-10-12" → "12". */
function dayOf(date: DateOnly): string {
  return String(Number(date.slice(8, 10)));
}

/** "2026-10-12" → "12/10/2026". La Fase 5b lo cambia por el formato corto ("12 oct"). */
export function formatDayMonthYear(date: DateOnly): string {
  if (date.length !== 10) return '';
  return `${pad(Number(date.slice(8, 10)))}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

/** Escalas básicas por zoom (docs/ui-ux.md §7.3). La Fase 5b afina formatos, alturas y fines de semana. */
export const DEFAULT_ZOOM_LEVELS: Readonly<Record<GanttZoom, GanttZoomLevel>> = {
  day: {
    cellWidth: 40,
    scales: [
      { unit: 'month', step: 1, format: '%F %Y' },
      { unit: 'day', step: 1, format: '%j' },
    ],
  },
  week: {
    cellWidth: 120,
    scales: [
      { unit: 'month', step: 1, format: '%F %Y' },
      { unit: 'week', step: 1, format: (start, next) => `${dayOf(start)}–${dayOf(addCalendarDays(next, -1))}` },
    ],
  },
  month: {
    cellWidth: 120,
    scales: [
      { unit: 'year', step: 1, format: '%Y' },
      { unit: 'month', step: 1, format: '%M' },
    ],
  },
};

/** Columnas básicas de la grilla del Gantt (docs/ui-ux.md §7.1; el Responsable lo agrega la Fase 5b). */
export const DEFAULT_COLUMNS: readonly GanttColumn[] = [
  { id: 'text', header: 'Nombre', flexgrow: 1 },
  { id: 'start', header: 'Inicio', width: 96, align: 'center', text: (t) => formatDayMonthYear(t.start) },
  { id: 'end', header: 'Fin', width: 96, align: 'center', text: (t) => formatDayMonthYear(toDisplayEnd(t)) },
];

/** Escalas propias → escalas de SVAR (las funciones reciben "YYYY-MM-DD", nunca `Date`). */
export function toSvarScales(level: GanttZoomLevel): IScaleConfig[] {
  return level.scales.map((scale: GanttScale) => {
    const { format, css } = scale;
    const svar: IScaleConfig = {
      unit: scale.unit,
      step: scale.step,
      format: typeof format === 'string' ? format : (date: Date, next?: Date) => format(fromSvarDate(date), fromSvarDate(next ?? date)),
    };
    if (css) svar.css = (date: Date) => css(fromSvarDate(date));
    return svar;
  });
}

// Los componentes que SVAR recibe tienen que ser estables: se envuelven una vez por componente propio.
type SvarCell = NonNullable<IColumnConfig['cell']>;
const cellCache = new WeakMap<ComponentType<GanttCellProps>, SvarCell>();

function svarCell(cell: ComponentType<GanttCellProps>): SvarCell {
  let wrapped = cellCache.get(cell);
  if (!wrapped) {
    const Wrapped: SvarCell = ({ row }) => createElement(cell, { task: toTaskView(row as ITask) });
    Wrapped.displayName = `GanttCell(${cell.displayName ?? cell.name})`;
    wrapped = Wrapped;
    cellCache.set(cell, wrapped);
  }
  return wrapped;
}

/** Columnas propias → columnas de SVAR. */
export function toSvarColumns(columns: readonly GanttColumn[]): IColumnConfig[] {
  return columns.map((column) => {
    const svar: IColumnConfig = { id: column.id, header: column.header, align: column.align ?? 'left' };
    if (column.flexgrow !== undefined) svar.flexgrow = column.flexgrow;
    else if (column.width !== undefined) svar.width = column.width;
    if (column.cell) svar.cell = svarCell(column.cell);
    else if (column.text) {
      const text = column.text;
      svar.template = (_value: unknown, row) => text(toTaskView(row));
    }
    return svar;
  });
}

type SvarTemplate = NonNullable<GanttProps['taskTemplate']>;
const templateCache = new WeakMap<ComponentType<GanttBarProps>, SvarTemplate>();

/** Template de barra propio → template de SVAR (estable por componente). */
export function toSvarTemplate(template: ComponentType<GanttBarProps>): SvarTemplate {
  let wrapped = templateCache.get(template);
  if (!wrapped) {
    const Wrapped: FC<{ data: ITask }> = ({ data }) =>
      createElement(template, {
        task: toTaskView(data),
        width: typeof data.$w === 'number' ? data.$w : 0,
        height: typeof data.$h === 'number' ? data.$h : 0,
      });
    Wrapped.displayName = `GanttBar(${template.displayName ?? template.name})`;
    wrapped = Wrapped as SvarTemplate;
    templateCache.set(template, wrapped);
  }
  return wrapped;
}

/** `highlightTime` de SVAR a partir de una función propia por día. */
export function toSvarHighlight(highlight: (date: DateOnly) => string): NonNullable<GanttProps['highlightTime']> {
  return (date: Date, unit: 'day' | 'hour') => (unit === 'day' ? highlight(fromSvarDate(date)) : '');
}
