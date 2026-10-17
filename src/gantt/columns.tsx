// Columnas de la grilla del Gantt (docs/ui-ux.md §7.1): Nombre (árbol), Responsable (avatar), Inicio y Fin
// (**inclusivo**). Duración y Avance están definidas para quien las quiera sumar (`GANTT_COLUMNS_FULL`); por defecto
// no van, para que el timeline sea el protagonista (están en la Lista, §6.7).
import { type DateOnly, diffCalendarDays, toDisplayEnd } from '@core/domain';
import { Avatar } from '@/ui';
import { useMember, useOwnerColor } from './storeContext';
import type { GanttCellProps, GanttColumn, GanttTaskView } from './types';

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "2026-10-12" → "12 oct" (sin año: la escala del timeline lo muestra). */
export function formatCellDate(date: DateOnly): string {
  if (date.length !== 10) return '';
  return `${Number(date.slice(8, 10))} ${MONTHS_SHORT[Number(date.slice(5, 7)) - 1]}`;
}

/** "2026-10-12" → "12 de octubre de 2026" (tooltip y nombre accesible). */
export function formatLongDate(date: DateOnly): string {
  if (date.length !== 10) return '';
  return `${Number(date.slice(8, 10))} de ${MONTHS[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
}

/** Días de una tarea (fin inclusivo − inicio + 1). Un hito, 0. */
export function durationDays(task: Pick<GanttTaskView, 'start' | 'end' | 'type'>): number {
  return task.type === 'milestone' ? 0 : diffCalendarDays(task.end, task.start);
}

/** "5 d" (un hito, "—"). */
export function formatDurationDays(type: GanttTaskView['type'], days: number): string {
  return type === 'milestone' ? '—' : `${days} d`;
}

/** Duración de una tarea: "5 d" (un hito, "—"). */
export function formatDuration(task: Pick<GanttTaskView, 'start' | 'end' | 'type'>): string {
  return formatDurationDays(task.type, durationDays(task));
}

/** Avatar del responsable (sin responsable, vacío). Coloreando por responsable, las iniciales van en su color. */
export function AssigneeAvatarCell({ task }: GanttCellProps) {
  const member = useMember(task.assignee);
  const color = useOwnerColor(task.assignee);
  if (!member) return null;
  return (
    <span className="gantt-cell-avatar">
      <Avatar user={member} size={20} color={color} />
    </span>
  );
}

function DateCell({ date }: { date: DateOnly }) {
  return (
    <span className="gantt-cell-date" title={formatLongDate(date)}>
      {formatCellDate(date)}
    </span>
  );
}

export function StartDateCell({ task }: GanttCellProps) {
  return <DateCell date={task.start} />;
}

export function EndDateCell({ task }: GanttCellProps) {
  return <DateCell date={toDisplayEnd(task)} />;
}

export const NAME_COLUMN: GanttColumn = { id: 'text', header: 'Nombre', flexgrow: 1 };
export const ASSIGNEE_COLUMN: GanttColumn = {
  id: 'assignee',
  header: 'Responsable',
  headerIcon: 'account',
  width: 44,
  align: 'center',
  cell: AssigneeAvatarCell,
};
export const START_COLUMN: GanttColumn = { id: 'start', header: 'Inicio', width: 64, cell: StartDateCell };
export const END_COLUMN: GanttColumn = { id: 'end', header: 'Fin', width: 64, cell: EndDateCell };
export const DURATION_COLUMN: GanttColumn = {
  id: 'duration',
  header: 'Duración',
  width: 76,
  align: 'right',
  text: formatDuration,
};
export const PROGRESS_COLUMN: GanttColumn = {
  id: 'progress',
  header: 'Avance',
  width: 68,
  align: 'right',
  text: (t) => (t.type === 'milestone' ? '' : `${t.progress}%`),
};

/** Columnas por defecto del Gantt (§7.1). Estables: constantes de módulo. */
export const GANTT_COLUMNS: readonly GanttColumn[] = [NAME_COLUMN, ASSIGNEE_COLUMN, START_COLUMN, END_COLUMN];
/** Con Duración y Avance. */
export const GANTT_COLUMNS_FULL: readonly GanttColumn[] = [...GANTT_COLUMNS, DURATION_COLUMN, PROGRESS_COLUMN];
/** En pantallas angostas (< 768 px): solo el nombre (§7.1). */
export const GANTT_COLUMNS_COMPACT: readonly GanttColumn[] = [NAME_COLUMN];

/** Ancho inicial de la grilla del Gantt (redimensionable con el separador). */
export const GANTT_GRID_WIDTH = 360;
export const GANTT_GRID_WIDTH_COMPACT = 200;
