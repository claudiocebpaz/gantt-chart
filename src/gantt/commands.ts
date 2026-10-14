// Acciones del menú contextual y de las toolbars, traducidas a `Action` del dominio. Solo traducen la intención
// (dónde va una tarea nueva, a qué fase pasa): lo que vale o no lo decide /core al despachar.
import {
  type Action,
  addCalendarDays,
  type DateOnly,
  type ProjectState,
  sortBetween,
  type Task,
  type TaskType,
  toDisplayEnd,
} from '@core/domain';
import { domainNeighbours, projectView } from './bridge';
import { todayDateOnly } from './mapping';

/** Nombre de una tarea nueva según su tipo (docs/ui-ux.md §6.6). */
export const NEW_TASK_TEXT: Record<TaskType, string> = { task: 'Nueva tarea', summary: 'Nueva fase', milestone: 'Nuevo hito' };

function active(state: ProjectState, id: string | null | undefined): Task | null {
  if (!id) return null;
  const task = state.tasks.get(id);
  return task && !task.deleted ? task : null;
}

export interface NewTaskOptions {
  type?: TaskType;
  /** Crearla debajo de esta tarea, en su misma fase (con selección, §6.6). */
  below?: string | null;
  /** Crearla dentro de esta fase, al final. */
  inside?: string | null;
  /** Para tests. */
  today?: DateOnly;
}

/**
 * `create-task` para una tarea nueva de 1 día (un hito, de 0):
 * - `below`: misma fase, justo debajo; arranca el día después del fin de esa tarea;
 * - `inside`: dentro de la fase, al final; arranca con la fase;
 * - si no, al final de la raíz; arranca hoy.
 */
export function newTaskAction(state: ProjectState, projectId: string, options: NewTaskOptions = {}): Action {
  const type = options.type ?? 'task';
  const view = projectView(state);
  const base = { project: projectId, text: NEW_TASK_TEXT[type], type };
  const below = active(state, options.below);
  if (below) {
    const parent = view.parentOf.get(below.id) ?? null;
    const { next } = domainNeighbours(view, below.id);
    return {
      type: 'create-task',
      task: { ...base, parent, sort: sortBetween(below.sort, next?.sort ?? null), start: addCalendarDays(toDisplayEnd(below), 1) },
    };
  }
  const inside = active(state, options.inside);
  if (inside) {
    const children = view.children.get(inside.id) ?? [];
    const last = children[children.length - 1] ?? null;
    return { type: 'create-task', task: { ...base, parent: inside.id, sort: sortBetween(last?.sort ?? null, null), start: inside.start } };
  }
  const roots = view.children.get(null) ?? [];
  const last = roots[roots.length - 1] ?? null;
  return {
    type: 'create-task',
    task: { ...base, parent: null, sort: sortBetween(last?.sort ?? null, null), start: options.today ?? todayDateOnly() },
  };
}

/** La fase de arriba a la que se puede meter una tarea (su hermana anterior, si es una fase), o `null`. */
export function indentTarget(state: ProjectState, id: string): Task | null {
  const { prev } = domainNeighbours(projectView(state), id);
  return prev && prev.type === 'summary' ? prev : null;
}

/** Meter la tarea al final de la fase de arriba, o `null` si no hay. */
export function indentAction(state: ProjectState, id: string): Action | null {
  const target = indentTarget(state, id);
  if (!target) return null;
  const children = projectView(state).children.get(target.id) ?? [];
  const last = children[children.length - 1] ?? null;
  return { type: 'update-task', id, fields: { parent: target.id, sort: sortBetween(last?.sort ?? null, null) } };
}

/** Sacar la tarea de su fase: queda justo debajo de la fase, un nivel más arriba. `null` si está en la raíz. */
export function outdentAction(state: ProjectState, id: string): Action | null {
  const view = projectView(state);
  const parentId = view.parentOf.get(id) ?? null;
  const parent = active(state, parentId);
  if (!parent) return null;
  const { next } = domainNeighbours(view, parent.id);
  return {
    type: 'update-task',
    id,
    fields: { parent: view.parentOf.get(parent.id) ?? null, sort: sortBetween(parent.sort, next?.sort ?? null) },
  };
}

/** Cambiar el tipo de una tarea (/core ajusta las fechas: un hito dura 0 días; una tarea que era hito, 1). */
export function convertAction(id: string, type: TaskType): Action {
  return { type: 'update-task', id, fields: { type } };
}

/** ¿La tarea tiene tareas adentro (visibles)? */
export function hasChildren(state: ProjectState, id: string): boolean {
  return (projectView(state).children.get(id)?.length ?? 0) > 0;
}

/** Cantidad de tareas adentro de una fase, en todos los niveles. */
export function descendantCount(state: ProjectState, id: string): number {
  const view = projectView(state);
  let count = 0;
  const visit = (parent: string) => {
    for (const child of view.children.get(parent) ?? []) {
      count += 1;
      visit(child.id);
    }
  };
  visit(id);
  return count;
}
