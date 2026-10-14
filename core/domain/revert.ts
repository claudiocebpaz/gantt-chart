// Revertir: un changeset nuevo que vuelve a los `before` del original. Nunca modifica el original.
//
// - Se revierten solo los campos que el changeset original cambió (diff entre `before` y `after`);
//   lo que otros cambiaron después en otros campos se conserva. Los conflictos (entidades que
//   cambiaron después) se detectan aparte con `detectConflicts`, y la UI decide si seguir.
// - Revertir una creación es un borrado lógico (con sus descendientes y links, como `delete-task`).
// - Revertir un borrado restaura. Un link no se restaura si alguna de sus tareas sigue borrada.
// - Las fechas pasan por la cascada: si al restaurar algo queda antes de lo que permiten sus
//   predecesoras actuales, se empuja.

import { type Calendar, compareDates } from './calendar';
import { diffFields, LINK_FIELDS, TASK_FIELDS, toLinkData, toTaskData } from './changesets';
import { domainError, failure, quote } from './errors';
import { commit } from './propagate';
import { Draft } from './state';
import type { ActionResult, ChangesetLike, DomainContext, Link, ProjectState, Task, TaskData } from './types';
import { checkPlacement } from './validate';

/** Los campos que cambió el original, con su valor de `before`. Sin `after`, todos los de `before`. */
function revertPatch<T extends object>(fields: readonly (keyof T)[], before: T, after: T | null): Partial<T> {
  const patch: Partial<T> = {};
  for (const f of after === null ? fields : diffFields(fields, before, after)) patch[f] = before[f];
  return patch;
}

/** Ajusta fechas que quedarían inválidas para el tipo actual (el tipo pudo cambiar después). */
function normalizeDates(task: Task, before: TaskData, calendar: Calendar): Task {
  if (task.type === 'milestone') return task.end === task.start ? task : { ...task, end: task.start };
  if (compareDates(task.end, task.start) > 0) return task;
  const duration = Math.max(1, calendar.diffDays(before.end, before.start));
  return { ...task, end: calendar.endFor(task.start, duration) };
}

export function revert(changeset: ChangesetLike, state: ProjectState, ctx: DomainContext): ActionResult {
  const draft = new Draft(state);
  const seedsIn = new Set<string>();
  const seedsOut = new Set<string>();
  const touched: string[] = [];
  const deactivated: string[] = [];

  // 1. Tareas.
  for (const change of changeset.changes) {
    if (change.entity !== 'task') continue;
    const current = state.tasks.get(change.id);
    if (!current) {
      if (change.before === null) continue; // se creó y no está: no hay nada que deshacer
      return failure('not-found', `No se puede revertir: ${quote(change.before.text)} ya no existe.`);
    }
    const next: Task =
      change.before === null
        ? { ...current, deleted: true }
        : normalizeDates({ ...current, ...revertPatch(TASK_FIELDS, change.before, change.after) }, change.before, ctx.calendar);
    if (diffFields(TASK_FIELDS, toTaskData(current), toTaskData(next)).length === 0) continue;
    draft.setTask(next);
    touched.push(next.id);
    if (!next.deleted) seedsIn.add(next.id);
    if (current.parent !== null) seedsOut.add(current.parent);
    if (next.parent !== null) seedsOut.add(next.parent);
    if (!current.deleted && next.deleted) deactivated.push(next.id);
  }

  // 2. Lo que se borra arrastra a sus descendientes activas y a sus links (como delete-task).
  const doomed = new Set(deactivated);
  const childrenOf = new Map<string, Task[]>();
  for (const t of draft.tasks.values()) {
    if (!t.deleted && t.parent !== null) childrenOf.set(t.parent, [...(childrenOf.get(t.parent) ?? []), t]);
  }
  const queue = [...deactivated];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    for (const child of childrenOf.get(id) ?? []) {
      doomed.add(child.id);
      queue.push(child.id);
      draft.setTask({ ...child, deleted: true });
    }
  }
  for (const l of draft.links.values()) {
    if (!l.deleted && (doomed.has(l.source) || doomed.has(l.target))) draft.setLink({ ...l, deleted: true });
  }

  // 3. Links.
  const isActive = (id: string) => draft.tasks.get(id)?.deleted === false;
  for (const change of changeset.changes) {
    if (change.entity !== 'link') continue;
    const current = draft.links.get(change.id);
    if (!current) {
      if (change.before === null) continue;
      return failure('not-found', 'No se puede revertir: uno de los vínculos ya no existe.');
    }
    const next: Link =
      change.before === null
        ? { ...current, deleted: true }
        : { ...current, ...revertPatch(LINK_FIELDS, change.before, change.after) };
    // Un vínculo hacia una tarea que sigue borrada no se restaura.
    if (!next.deleted && (!isActive(next.source) || !isActive(next.target))) continue;
    if (diffFields(LINK_FIELDS, toLinkData(current), toLinkData(next)).length === 0) continue;
    draft.setLink(next);
    if (current.deleted && !next.deleted) seedsIn.add(next.target);
  }

  // 4. Cada tarea restaurada o movida de fase tiene que quedar en una fase válida.
  for (const id of touched) {
    const t = draft.task(id);
    if (t.deleted) continue;
    const error = checkPlacement(draft, t.id, t.project, t.parent);
    if (error?.code === 'invalid-parent') {
      return failure('invalid-parent', `No se puede revertir: la fase de ${quote(t.text)} está borrada o ya no es una fase.`);
    }
    if (error) return { ok: false, error: domainError(error.code, `No se puede revertir: ${error.message}`) };
  }

  // 5. Cascada y changeset.
  const result = commit(state, draft, ctx, {
    seedsIn,
    seedsOut,
    project: changeset.project,
    describe: () => `Revirtió: ${changeset.summary}`,
    reverts: changeset.id,
  });
  if (!result.ok && result.error.code === 'cycle') {
    return failure('cycle', 'No se puede revertir: restaurar estos cambios formaría un ciclo de dependencias.');
  }
  return result;
}
