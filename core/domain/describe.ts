// Textos legibles en español para el `summary` de los changesets (uso interno).
// El nombre del usuario no va acá: la UI lo muestra aparte.

import type { Calendar } from './calendar';
import { diffFields, TASK_FIELDS } from './changesets';
import { quote } from './errors';
import type { Change, ProjectState, Task, TaskData, TaskField, TaskType } from './types';

const ARTICLE_NOUN: Record<TaskType, string> = { task: 'la tarea', summary: 'la fase', milestone: 'el hito' };
const NOUN: Record<TaskType, string> = { task: 'tarea', summary: 'fase', milestone: 'hito' };

const days = (n: number) => `${n} ${Math.abs(n) === 1 ? 'día' : 'días'}`;
const signedDays = (n: number) => (n > 0 ? `+${days(n)}` : days(n));
const tasks = (n: number) => `${n} ${n === 1 ? 'tarea' : 'tareas'}`;

/** Tareas del changeset distintas de la principal. */
export function affectedCount(changes: readonly Change[], primaryId: string | null): number {
  return changes.filter((c) => c.entity === 'task' && c.id !== primaryId).length;
}

/** Sufijo " (afectó N tareas)" si la acción tocó otras tareas además de la principal. */
export function affected(n: number): string {
  return n > 0 ? ` (afectó ${tasks(n)})` : '';
}

export function describeCreate(task: Task): string {
  return `Creó ${ARTICLE_NOUN[task.type]} ${quote(task.text)}`;
}

export function describeDelete(task: Task, descendants: number): string {
  return descendants > 0 ? `Borró ${quote(task.text)} y ${tasks(descendants)} más` : `Borró ${quote(task.text)}`;
}

export function describeLink(verb: 'Vinculó' | 'Desvinculó', source: string, target: string): string {
  return `${verb} ${quote(source)} → ${quote(target)}`;
}

/** Nombre de una tarea del estado, o su id si no está cargada. */
export function taskName(state: ProjectState, id: string): string {
  return state.tasks.get(id)?.text ?? id;
}

/** Texto para la edición o el movimiento de una tarea (sin el sufijo de afectadas). */
export function describeTaskChange(before: Task, after: Task, calendar: Calendar, state: ProjectState): string {
  const nameOf = (id: string | null) => (id === null ? '' : taskName(state, id));
  const changed = diffFields<TaskData>(TASK_FIELDS, before, after);
  const only = (...fields: TaskField[]) => changed.length > 0 && changed.every((f) => fields.includes(f));
  const name = quote(before.text);

  if (only('start', 'end')) {
    const durationBefore = calendar.diffDays(before.end, before.start);
    const durationAfter = calendar.diffDays(after.end, after.start);
    if (durationBefore === durationAfter) return `Movió ${name} ${signedDays(calendar.diffDays(after.start, before.start))}`;
    if (before.start === after.start) return `Cambió la duración de ${name} a ${days(durationAfter)}`;
    return `Cambió las fechas de ${name}`;
  }
  if (changed.includes('type') && only('type', 'start', 'end')) return `Convirtió ${name} en ${NOUN[after.type]}`;
  if (changed.includes('parent') && only('parent', 'sort', 'start', 'end')) {
    return after.parent !== null
      ? `Movió ${name} a la fase ${quote(nameOf(after.parent))}`
      : `Sacó ${name} de ${quote(nameOf(before.parent))}`;
  }
  if (only('text')) return `Renombró ${name} a ${quote(after.text)}`;
  if (only('progress')) return `Cambió el avance de ${name} a ${after.progress}%`;
  if (only('assignee')) return after.assignee !== null ? `Cambió el responsable de ${name}` : `Quitó el responsable de ${name}`;
  if (only('sort')) return `Reordenó ${name}`;
  return `Editó ${name}`;
}
