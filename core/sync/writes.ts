// De un resultado del dominio a las escrituras del batch y a las entidades optimistas.
import type { ChangesetDraft, Link, LinkData, Task, TaskData, Updated } from '../domain';
import type { Write } from './types';

/** Campos de `after` que difieren de `before` (comparación por valor: todos son primitivos). */
function changedFields<T extends object>(before: T, after: T): Partial<T> {
  const fields: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (before[key] !== after[key]) fields[key] = after[key];
  }
  return fields;
}

export interface PreparedCommit {
  /** Escrituras en el orden del changeset (padres antes que hijas, tareas antes que links). */
  writes: Write[];
  /** Las entidades tal como quedan en el store: `version` 0 si se crean, `version + 1` si se actualizan. */
  optimistic: Updated;
}

/**
 * Arma las escrituras de una acción del dominio.
 *
 * - `create` → el registro completo con `version: 0`.
 * - `update` y `delete` (borrado lógico) → update con los campos que cambiaron y
 *   `version = versión_leída + 1`. El dominio devuelve las entidades con la versión que tenían.
 */
export function prepareCommit(changeset: ChangesetDraft, updated: Updated): PreparedCommit {
  const tasks = new Map(updated.tasks.map((t) => [t.id, t]));
  const links = new Map(updated.links.map((l) => [l.id, l]));
  const writes: Write[] = [];
  const optimistic: Updated = { tasks: [], links: [] };

  for (const change of changeset.changes) {
    if (change.entity === 'task') {
      const entity = tasks.get(change.id);
      if (!entity) throw new Error(`Invariante rota: la tarea ${change.id} del changeset no está en updated`);
      if (change.op === 'create') {
        const record: Task = { ...entity, version: 0 };
        writes.push({ entity: 'task', op: 'create', record });
        optimistic.tasks.push(record);
      } else {
        const version = entity.version + 1;
        const fields = changedFields<TaskData>(change.before as TaskData, change.after as TaskData);
        writes.push({ entity: 'task', op: 'update', id: entity.id, version, fields });
        optimistic.tasks.push({ ...entity, version });
      }
    } else {
      const entity = links.get(change.id);
      if (!entity) throw new Error(`Invariante rota: el link ${change.id} del changeset no está en updated`);
      if (change.op === 'create') {
        const record: Link = { ...entity, version: 0 };
        writes.push({ entity: 'link', op: 'create', record });
        optimistic.links.push(record);
      } else {
        const version = entity.version + 1;
        const fields = changedFields<LinkData>(change.before as LinkData, change.after as LinkData);
        writes.push({ entity: 'link', op: 'update', id: entity.id, version, fields });
        optimistic.links.push({ ...entity, version });
      }
    }
  }
  return { writes, optimistic };
}

/** Ids de tareas y links que toca una lista de escrituras. */
export function writtenIds(writes: readonly Write[]): { tasks: string[]; links: string[] } {
  const tasks = new Set<string>();
  const links = new Set<string>();
  for (const w of writes) {
    const id = w.op === 'create' ? w.record.id : w.id;
    (w.entity === 'task' ? tasks : links).add(id);
  }
  return { tasks: [...tasks], links: [...links] };
}
