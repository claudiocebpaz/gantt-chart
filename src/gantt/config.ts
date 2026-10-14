// Configuración tipada del Gantt: escalas por zoom, columnas y las props de SVAR que usamos.
// Solo expone props de la edición MIT (AGENTS §8.1): `MitGanttProps` es una lista blanca y un chequeo de tipos
// impide que se cuele una prop PRO. Lo visual fino (formatos, anchos, locale, fines de semana) lo afina la Fase 5b.
import { createElement, type ComponentProps, type ComponentType, type FC } from 'react';
import type { Gantt, IColumnConfig, IScaleConfig, ITask } from '@svar-ui/react-gantt';
import type { DateOnly } from '@core/domain';
import { Icon, type IconName } from '@/ui';
import { GANTT_COLUMNS } from './columns';
import { fromSvarDate, toTaskView } from './mapping';
import type { GanttBarProps, GanttCellProps, GanttColumn, GanttScale, GanttZoomLevel } from './types';
import { ZOOM_LEVELS } from './zoom';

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
  | 'gridWidth'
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

/** Escalas por zoom por defecto (docs/ui-ux.md §7.3): las de `zoom.ts`. */
export const DEFAULT_ZOOM_LEVELS = ZOOM_LEVELS;

/** Columnas por defecto de la grilla del Gantt (docs/ui-ux.md §7.1): las de `columns.tsx`. */
export const DEFAULT_COLUMNS = GANTT_COLUMNS;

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

// Encabezado con ícono (estable por ícono). El título queda como nombre accesible y tooltip.
type SvarHeaderCell = FC<{ cell: { text?: string } }>;
const headerCache = new Map<IconName, SvarHeaderCell>();

function iconHeader(icon: IconName): SvarHeaderCell {
  let cell = headerCache.get(icon);
  if (!cell) {
    const Header: SvarHeaderCell = ({ cell: header }) =>
      createElement('span', { className: 'gantt-header-icon', title: header.text }, createElement(Icon, { name: icon, size: 16, label: header.text ?? '' }));
    Header.displayName = `GanttHeaderIcon(${icon})`;
    cell = Header;
    headerCache.set(icon, cell);
  }
  return cell;
}

/** Columnas propias → columnas de SVAR. */
export function toSvarColumns(columns: readonly GanttColumn[]): IColumnConfig[] {
  return columns.map((column) => {
    const svar: IColumnConfig = {
      id: column.id,
      header: column.headerIcon ? { text: column.header, cell: iconHeader(column.headerIcon) } : column.header,
      align: column.align ?? 'left',
    };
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
