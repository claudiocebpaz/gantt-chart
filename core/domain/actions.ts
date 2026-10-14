// Acciones del usuario. Cada una produce exactamente un changeset, con la cascada incluida.
import { wouldCreateCycle } from './cycles';
import {
  affected,
  affectedCount,
  describeCreate,
  describeDelete,
  describeLink,
  describeTaskChange,
  taskName,
} from './describe';
import { failure, quote } from './errors';
import { buildGraph } from './graph';
import { commit, propagate, shiftTask } from './propagate';
import { Draft } from './state';
import type { Action, ActionResult, DomainContext, LinkType, NewTask, ProjectState, Task } from './types';
import { checkPlacement, checkProgress, checkSort, checkText, nextSort, normalizeRef, resolveDates } from './validate';

const TASK_NOT_FOUND = 'La tarea no existe o fue borrada.';

/** Aplica una acción del usuario. Pura: no modifica `state`. */
export function applyAction(state: ProjectState, action: Action, ctx: DomainContext): ActionResult {
  switch (action.type) {
    case 'create-task':
      return createTask(state, action.task, ctx);
    case 'update-task':
      return propagate(state, { id: action.id, fields: action.fields }, ctx);
    case 'move-task':
      return moveTask(state, action.id, action.days, ctx);
    case 'delete-task':
      return deleteTask(state, action.id, ctx);
    case 'create-link':
      return createLink(state, action.source, action.target, action.linkType ?? 'e2s', ctx);
    case 'delete-link':
      return deleteLink(state, action.id, ctx);
  }
}

function createTask(state: ProjectState, input: NewTask, ctx: DomainContext): ActionResult {
  const draft = new Draft(state);
  const g = buildGraph(draft);
  const type = input.type ?? 'task';
  const parent = normalizeRef(input.parent);
  const progress = input.progress ?? 0;

  const error =
    checkText(input.text) ??
    checkProgress(progress) ??
    (input.sort === undefined ? null : checkSort(input.sort)) ??
    checkPlacement(draft, null, input.project, parent);
  if (error) return { ok: false, error };
  const dates = resolveDates(null, type, input.start, input.end, ctx.calendar);
  if ('code' in dates) return { ok: false, error: dates };

  const task: Task = {
    id: ctx.newId(),
    project: input.project,
    text: input.text.trim(),
    start: dates.start,
    end: dates.end,
    progress,
    type,
    parent,
    assignee: normalizeRef(input.assignee),
    sort: input.sort ?? nextSort(g, parent, null),
    version: 0,
    deleted: false,
  };
  draft.setTask(task);
  // Dentro de una fase con predecesoras, la tarea nueva arranca después de ellas.
  return commit(state, draft, ctx, {
    seedsIn: [task.id],
    project: task.project,
    describe: (diff) => describeCreate(task) + affected(affectedCount(diff.changes, task.id)),
  });
}

function moveTask(state: ProjectState, id: string, days: number, ctx: DomainContext): ActionResult {
  if (!Number.isInteger(days)) {
    return failure('invalid-delta', 'El desplazamiento tiene que ser un número entero de días.');
  }
  const draft = new Draft(state);
  const base = buildGraph(draft).task(id);
  if (!base) return failure('not-found', TASK_NOT_FOUND);
  if (days === 0) return failure('no-changes', 'La tarea ya está en esas fechas.');

  shiftTask(draft, ctx.calendar, id, days);
  return commit(state, draft, ctx, {
    seedsIn: [id],
    project: base.project,
    describe: (diff) =>
      describeTaskChange(base, draft.task(id), ctx.calendar, draft) +
      affected(affectedCount(diff.changes, id)),
  });
}

function deleteTask(state: ProjectState, id: string, ctx: DomainContext): ActionResult {
  const draft = new Draft(state);
  const g = buildGraph(draft);
  const base = g.task(id);
  if (!base) return failure('not-found', TASK_NOT_FOUND);

  // El grafo lee el draft en vivo: la estructura se consulta antes de borrar.
  const parent = g.parentOf(id);
  const doomed = new Set([id, ...g.descendants(id)]);
  // Borrado lógico de la tarea, sus descendientes y todos los links que tocan a alguna.
  for (const tid of doomed) draft.setTask({ ...draft.task(tid), deleted: true });
  for (const l of state.links.values()) {
    if (!l.deleted && (doomed.has(l.source) || doomed.has(l.target))) draft.setLink({ ...l, deleted: true });
  }
  // La fase que la contenía se recalcula (se achica); nadie se empuja.
  return commit(state, draft, ctx, {
    seedsIn: [],
    seedsOut: parent === null ? [] : [parent],
    project: base.project,
    describe: () => describeDelete(base, doomed.size - 1),
  });
}

function createLink(
  state: ProjectState,
  source: string,
  target: string,
  type: LinkType,
  ctx: DomainContext,
): ActionResult {
  const draft = new Draft(state);
  const g = buildGraph(draft);
  const s = g.task(source);
  const t = g.task(target);
  if (!s || !t) return failure('not-found', TASK_NOT_FOUND);
  if (s.project !== t.project) return failure('cross-project', 'Las dos tareas tienen que ser del mismo proyecto.');
  const invalid = wouldCreateCycle(draft, source, target);
  if (invalid) return { ok: false, error: invalid };

  const existing = [...state.links.values()].find((l) => l.source === source && l.target === target);
  if (existing && !existing.deleted) {
    return failure('duplicate-link', `${quote(s.text)} y ${quote(t.text)} ya están vinculadas.`);
  }
  // Hay un índice único source+target en la base: un link borrado se restaura, no se recrea.
  draft.setLink(
    existing
      ? { ...existing, type, deleted: false }
      : { id: ctx.newId(), project: s.project, source, target, type, version: 0, deleted: false },
  );
  return commit(state, draft, ctx, {
    seedsIn: [target],
    project: s.project,
    describe: (diff) => describeLink('Vinculó', s.text, t.text) + affected(affectedCount(diff.changes, null)),
  });
}

function deleteLink(state: ProjectState, id: string, ctx: DomainContext): ActionResult {
  const link = state.links.get(id);
  if (!link || link.deleted) return failure('not-found', 'El vínculo no existe o fue borrado.');
  const draft = new Draft(state);
  draft.setLink({ ...link, deleted: true });
  // Sin cascada: sacar una dependencia nunca empuja (y no se tira para atrás a nadie).
  return commit(state, draft, ctx, {
    seedsIn: [],
    project: link.project,
    describe: () => describeLink('Desvinculó', taskName(state, link.source), taskName(state, link.target)),
  });
}

/**
 * `sort` para insertar entre dos hermanas (`null` = sin hermana de ese lado). Sirve para reordenar
 * sin tocar las demás: el resultado va en `update-task` con `fields.sort`.
 */
export function sortBetween(prev: number | null, next: number | null): number {
  if (prev === null) return next === null ? 0 : next - 1;
  if (next === null) return prev + 1;
  return (prev + next) / 2;
}
