// Presentación de "Mis tareas": vencimientos y orden de la lista (docs/ui-ux.md §6.9). Las fechas pasan por
// `@core/domain` (fin inclusivo con `toDisplayEnd`); "hoy" lo pone la pantalla.
import { compareDates, type Task, type TaskType, toDisplayEnd } from '@core/domain';
import type { MyTasksStatus } from './search';

export type DueState = 'overdue' | 'due-today' | null;

/** Hecha = avance 100 (docs/decisiones.md). */
export function isDone(task: Pick<Task, 'progress'>): boolean {
  return task.progress >= 100;
}

/** Vencida: su último día ya pasó y no está hecha. Vence hoy: su último día es hoy. */
export function dueState(task: Task, today: string): DueState {
  if (isDone(task)) return null;
  const cmp = compareDates(toDisplayEnd(task), today);
  return cmp < 0 ? 'overdue' : cmp === 0 ? 'due-today' : null;
}

function rank(task: Task, today: string): number {
  if (isDone(task)) return 3;
  const due = dueState(task, today);
  return due === 'overdue' ? 0 : due === 'due-today' ? 1 : 2;
}

/** Vencidas primero, después las que vencen hoy, el resto de las abiertas y al final las hechas; dentro, por fin. */
export function sortTasks(tasks: readonly Task[], today: string): Task[] {
  return [...tasks].sort(
    (a, b) =>
      rank(a, today) - rank(b, today) ||
      compareDates(toDisplayEnd(a), toDisplayEnd(b)) ||
      compareDates(a.start, b.start) ||
      a.text.localeCompare(b.text, 'es'),
  );
}

export function countOverdue(tasks: readonly Task[], today: string): number {
  return tasks.filter((t) => dueState(t, today) === 'overdue').length;
}

export const TYPE_LABEL: Record<TaskType, string> = { task: 'Tarea', summary: 'Fase', milestone: 'Hito' };

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Estado vacío según el filtro (docs/ui-ux.md §6.9). `project`: el filtro de proyecto (`name` puede no conocerse si
 * se entró con un link), o `null` si se ven todos.
 */
export function emptyCopy(
  status: MyTasksStatus,
  project: { name: string | null } | null,
): { title: string; description: string } {
  if (project !== null) {
    const projectName = project.name;
    const which = status === 'open' ? 'abiertas ' : status === 'done' ? 'completadas ' : '';
    return {
      title: projectName ? `No tenés tareas ${which}en «${projectName}»` : `No tenés tareas ${which}en este proyecto`,
      description: 'Probá con otro proyecto, o mirá las de todos.',
    };
  }
  if (status === 'done') {
    return {
      title: 'Todavía no completaste tareas',
      description: 'Cuando una tarea tuya llegue al 100% de avance, aparece acá.',
    };
  }
  if (status === 'all') {
    return { title: 'No tenés tareas asignadas', description: 'Cuando te asignen una, aparece acá.' };
  }
  return { title: 'No tenés tareas abiertas', description: 'Cuando te asignen una, aparece acá.' };
}
