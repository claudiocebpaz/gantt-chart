// Changesets: el diff de una acción del usuario, con la cascada incluida.
//
// Orden estable de `changes` (y de `updated`):
//   1. tareas creadas, padres antes que hijas (profundidad) y después por id;
//   2. el resto de las tareas, por id;
//   3. links, por id.
// Así un batch puede crear una fase y su hija en el mismo changeset, y los tests son deterministas.

import type {
  Change,
  ChangeOp,
  ChangesetDraft,
  DomainContext,
  Link,
  LinkData,
  LinkField,
  LinkChange,
  ProjectState,
  Task,
  TaskChange,
  TaskData,
  TaskField,
  Updated,
} from './types';

export const TASK_FIELDS: readonly TaskField[] = [
  'id',
  'project',
  'text',
  'start',
  'end',
  'progress',
  'type',
  'parent',
  'assignee',
  'sort',
  'deleted',
];

export const LINK_FIELDS: readonly LinkField[] = ['id', 'project', 'source', 'target', 'type', 'deleted'];

export function toTaskData(task: Task): TaskData {
  return {
    id: task.id,
    project: task.project,
    text: task.text,
    start: task.start,
    end: task.end,
    progress: task.progress,
    type: task.type,
    parent: task.parent,
    assignee: task.assignee,
    sort: task.sort,
    deleted: task.deleted,
  };
}

export function toLinkData(link: Link): LinkData {
  return {
    id: link.id,
    project: link.project,
    source: link.source,
    target: link.target,
    type: link.type,
    deleted: link.deleted,
  };
}

/** Campos de `fields` que difieren entre `a` y `b`. */
export function diffFields<T extends object>(fields: readonly (keyof T)[], a: T, b: T): (keyof T)[] {
  return fields.filter((f) => a[f] !== b[f]);
}

function opFor(before: { deleted: boolean } | null, after: { deleted: boolean }): ChangeOp {
  if (before === null) return 'create';
  return !before.deleted && after.deleted ? 'delete' : 'update';
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Diferencias entre dos estados (uso interno): los cambios y las entidades nuevas, en el mismo orden. */
export interface Diff {
  changes: Change[];
  updated: Updated;
}

/** Cambios entre dos estados, en orden estable. Las entidades que no están en `next` se ignoran. */
export function diffStates(original: ProjectState, next: ProjectState): Diff {
  const tasks: { change: TaskChange; entity: Task }[] = [];
  for (const [id, t] of next.tasks) {
    const prev = original.tasks.get(id);
    if (prev === t) continue;
    const before = prev ? toTaskData(prev) : null;
    const after = toTaskData(t);
    if (before && diffFields(TASK_FIELDS, before, after).length === 0) continue;
    tasks.push({ change: { entity: 'task', id, op: opFor(before, after), before, after }, entity: t });
  }

  const links: { change: LinkChange; entity: Link }[] = [];
  for (const [id, l] of next.links) {
    const prev = original.links.get(id);
    if (prev === l) continue;
    const before = prev ? toLinkData(prev) : null;
    const after = toLinkData(l);
    if (before && diffFields(LINK_FIELDS, before, after).length === 0) continue;
    links.push({ change: { entity: 'link', id, op: opFor(before, after), before, after }, entity: l });
  }

  // Profundidad en el estado nuevo (para crear padres antes que hijas).
  const depth = (task: Task): number => {
    let d = 0;
    const seen = new Set<string>([task.id]);
    for (let p = next.tasks.get(task.parent ?? ''); p && !seen.has(p.id); p = next.tasks.get(p.parent ?? '')) {
      seen.add(p.id);
      d++;
    }
    return d;
  };
  const rank = (c: TaskChange) => (c.op === 'create' ? 0 : 1);
  tasks.sort(
    (a, b) =>
      rank(a.change) - rank(b.change) ||
      (rank(a.change) === 0 ? depth(a.entity) - depth(b.entity) : 0) ||
      compareIds(a.change.id, b.change.id),
  );
  links.sort((a, b) => compareIds(a.change.id, b.change.id));
  return {
    changes: [...tasks.map((x) => x.change), ...links.map((x) => x.change)],
    updated: { tasks: tasks.map((x) => x.entity), links: links.map((x) => x.entity) },
  };
}

export interface ChangesetMeta {
  project: string;
  /** Texto legible en español. */
  summary: string;
  reverts?: string | null;
}

/** Arma el changeset a partir de un diff ya calculado (uso interno de las acciones). */
export function assemble(
  diff: Diff,
  meta: ChangesetMeta,
  ctx: Pick<DomainContext, 'newId' | 'userId'>,
): { changeset: ChangesetDraft; updated: Updated } {
  const changeset: ChangesetDraft = {
    id: ctx.newId(),
    project: meta.project,
    user: ctx.userId,
    summary: meta.summary,
    changes: diff.changes,
    reverts: meta.reverts ?? null,
  };
  return { changeset, updated: diff.updated };
}

/**
 * Un changeset con todos los cambios entre `original` y `next` (cascada incluida), o `null` si no
 * hay cambios. Los snapshots no llevan `version`; `updated` trae las entidades con la que tenían.
 */
export function buildChangeset(
  original: ProjectState,
  next: ProjectState,
  meta: ChangesetMeta,
  ctx: Pick<DomainContext, 'newId' | 'userId'>,
): { changeset: ChangesetDraft; updated: Updated } | null {
  const diff = diffStates(original, next);
  return diff.changes.length > 0 ? assemble(diff, meta, ctx) : null;
}
