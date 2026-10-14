// Conflictos: lo que revertir un changeset pisaría de lo que pasó después. La UI los muestra antes de revertir.
//
// 1. Directos: entidades del changeset cuyo estado actual ya no es su `after` (alguien las cambió después).
// 2. Colaterales: entidades activas que **no** están en el changeset y que revertir desactivaría por arrastre
//    (revertir una creación borra también las hijas y los links que se le agregaron después). Salen de un
//    dry-run de `revert`, así que coinciden siempre con lo que revert hace.
import { calendarDays } from './calendar';
import { diffFields, LINK_FIELDS, TASK_FIELDS, toLinkData, toTaskData } from './changesets';
import { revert } from './revert';
import type { ChangesetLike, Conflict, DomainContext, ProjectState } from './types';

export function detectConflicts(
  changeset: ChangesetLike,
  state: ProjectState,
  ctx: Pick<DomainContext, 'calendar'> = { calendar: calendarDays },
): Conflict[] {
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
  return [...conflicts, ...collateralDeletions(changeset, state, ctx)];
}

/** Lo que revertir desactivaría sin estar en el changeset original (dry-run de `revert`). */
function collateralDeletions(changeset: ChangesetLike, state: ProjectState, ctx: Pick<DomainContext, 'calendar'>): Conflict[] {
  const result = revert(changeset, state, { calendar: ctx.calendar, newId: () => 'dry-run', userId: '' });
  if (!result.ok) return []; // no se puede revertir: la UI muestra el motivo, no hay nada que pisar
  const inChangeset = new Set(changeset.changes.map((c) => `${c.entity}:${c.id}`));
  const conflicts: Conflict[] = [];
  for (const t of result.updated.tasks) {
    const found = state.tasks.get(t.id);
    if (!t.deleted || !found || found.deleted || inChangeset.has(`task:${t.id}`)) continue;
    const current = toTaskData(found);
    conflicts.push({ entity: 'task', id: t.id, fields: ['deleted'], expected: { ...current, deleted: true }, current, collateral: true });
  }
  for (const l of result.updated.links) {
    const found = state.links.get(l.id);
    if (!l.deleted || !found || found.deleted || inChangeset.has(`link:${l.id}`)) continue;
    const current = toLinkData(found);
    conflicts.push({ entity: 'link', id: l.id, fields: ['deleted'], expected: { ...current, deleted: true }, current, collateral: true });
  }
  return conflicts;
}
