// `move-task`: reordenar o cambiar de fase → `update-task {parent, sort}` de /core.
//
// Dos casos:
// - **Arrastre de una fila en la grilla.** SVAR manda `move-task {inProgress: true}` mientras se arrastra (mueve la
//   fila en su árbol para mostrarlo) y cierra con `move-task {inProgress: false}`. Ese cierre NO se bloquea: en su
//   propio handler SVAR limpia el estado del arrastre (`$reorder`, las fases que tocó). Después de que SVAR lo cierra
//   (`api.on`), se lee dónde quedó la fila, /core decide, y si rechaza la fila vuelve a su lugar.
// - **Movimiento directo** (sin `inProgress`: indentar, cortar y pegar, la API): se traduce antes de que pase y se
//   bloquea; si /core acepta, la re-emisión la pone en su lugar.
import type { IApi, ITask, TID } from '@svar-ui/react-gantt';
import type { TaskPatch } from '@core/domain';
import { domainNeighbours, projectView } from '../bridge';
import { fromSvarId, fromSvarParent } from '../mapping';
import { commit, type HandlerDeps, isFromCore } from './context';
import { type Placement, placementFor, sortAfter, stepPlacement } from './placement';

/** Campos para /core a partir de un lugar, o `null` si la tarea ya está ahí. */
function fieldsFor(deps: HandlerDeps, id: string, placement: Placement): TaskPatch | null {
  const task = deps.state().tasks.get(id);
  if (!task) return null;
  const fields: TaskPatch = {};
  if (placement.parent !== task.parent) fields.parent = placement.parent;
  if (placement.sort !== task.sort) fields.sort = placement.sort;
  return Object.keys(fields).length > 0 ? fields : null;
}

/** Dónde dejó SVAR la fila al soltarla, en términos del dominio (o `null` si quedó donde estaba). */
function dropped(api: IApi, deps: HandlerDeps, svarId: TID): TaskPatch | null {
  const id = fromSvarId(svarId);
  const node = api.getTask(svarId);
  if (!node) return null;
  const state = deps.state();
  const view = projectView(state);
  const parent = fromSvarParent(node.parent);
  const branch = (api.getState().tasks.byId(node.parent ?? 0) as ITask | undefined)?.data ?? [];
  const index = branch.findIndex((t) => t.id === svarId);
  const prevId = index > 0 && branch[index - 1]?.id !== undefined ? fromSvarId(branch[index - 1]!.id!) : null;
  const nextId = branch[index + 1]?.id !== undefined ? fromSvarId(branch[index + 1]!.id!) : null;

  const current = domainNeighbours(view, id);
  if (parent === (view.parentOf.get(id) ?? null) && prevId === (current.prev?.id ?? null) && nextId === (current.next?.id ?? null)) {
    return null;
  }
  const prev = prevId === null ? null : (state.tasks.get(prevId) ?? null);
  const next = nextId === null ? null : (state.tasks.get(nextId) ?? null);
  return fieldsFor(deps, id, { parent, sort: sortAfter(prev, next) });
}

export function registerMoveTask(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'move-task',
    (ev) => {
      if (isFromCore(ev)) return true;
      // Arrastre de fila en curso: SVAR la mueve en pantalla. Al cerrarlo decide el `on` de abajo.
      if (ev.inProgress === true) return !deps.readonly();
      if (ev.inProgress === false) return true;

      if (deps.readonly()) return false;
      const id = fromSvarId(ev.id);
      const state = deps.state();
      const view = projectView(state);
      const placement =
        ev.mode === 'up' || ev.mode === 'down'
          ? stepPlacement(view, id, ev.mode)
          : placementFor(view, state, { target: ev.target, mode: ev.mode, exclude: id });
      const fields = placement ? fieldsFor(deps, id, placement) : null;
      if (fields) commit(deps, { type: 'update-task', id, fields });
      return false;
    },
    { tag },
  );

  // Después de que SVAR cerró el arrastre de una fila.
  api.on(
    'move-task',
    (ev) => {
      if (isFromCore(ev) || ev.inProgress !== false) return;
      const id = fromSvarId(ev.id);
      const fields = deps.readonly() ? null : dropped(api, deps, ev.id);
      if (fields) {
        const result = commit(deps, { type: 'update-task', id, fields });
        if (result.ok) return;
      }
      // Sin cambios, rechazado o solo lectura: la fila vuelve a su lugar en el dominio.
      deps.bridge.placeTask(id);
    },
    { tag },
  );
}
