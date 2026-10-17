// Cuántas tareas tiene cada persona (la leyenda del Gantt coloreado por responsable).
import type { Task } from './types';

export interface AssigneeCounts {
  /** Tareas e hitos activos por responsable. Un miembro sin tareas no aparece. */
  byAssignee: ReadonlyMap<string, number>;
  /** Tareas e hitos activos sin responsable, o con uno que ya no es miembro del proyecto. */
  unassigned: number;
}

/**
 * Cuenta las tareas e hitos activos de cada miembro. Las fases no cuentan: agrupan trabajo de otros y no se pintan
 * por persona. Un responsable que no está en `memberIds` cuenta como sin responsable.
 */
export function countTasksByAssignee(tasks: Iterable<Task>, memberIds: ReadonlySet<string>): AssigneeCounts {
  const byAssignee = new Map<string, number>();
  let unassigned = 0;
  for (const task of tasks) {
    if (task.deleted || task.type === 'summary') continue;
    if (task.assignee !== null && memberIds.has(task.assignee)) {
      byAssignee.set(task.assignee, (byAssignee.get(task.assignee) ?? 0) + 1);
    } else {
      unassigned++;
    }
  }
  return { byAssignee, unassigned };
}
