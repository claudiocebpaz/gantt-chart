// Conflictos: entidades de un changeset cuyo estado actual ya no es su `after` (alguien las
// cambió después). La UI los muestra antes de revertir.
import { diffFields, LINK_FIELDS, TASK_FIELDS, toLinkData, toTaskData } from './changesets';
import type { ChangesetLike, Conflict, ProjectState } from './types';

export function detectConflicts(changeset: ChangesetLike, state: ProjectState): Conflict[] {
  const conflicts: Conflict[] = [];
  for (const change of changeset.changes) {
    if (change.entity === 'task') {
      if (change.after === null) continue;
      const found = state.tasks.get(change.id);
      const current = found ? toTaskData(found) : null;
      const fields = current ? diffFields(TASK_FIELDS, change.after, current) : [];
      if (!current || fields.length > 0) {
        conflicts.push({ entity: 'task', id: change.id, fields, expected: change.after, current });
      }
    } else {
      if (change.after === null) continue;
      const found = state.links.get(change.id);
      const current = found ? toLinkData(found) : null;
      const fields = current ? diffFields(LINK_FIELDS, change.after, current) : [];
      if (!current || fields.length > 0) {
        conflicts.push({ entity: 'link', id: change.id, fields, expected: change.after, current });
      }
    }
  }
  return conflicts;
}
