// Dónde queda una tarea en el árbol (fase y orden entre hermanas) cuando SVAR pide agregarla o moverla.
// Es traducción de la intención de SVAR (`target` + `mode`) a campos del dominio: el `sort` lo calcula
// `sortBetween` de /core y la validez (fase existente, sin ciclos) la decide /core.
import type { TID } from '@svar-ui/react-gantt';
import { type ProjectState, sortBetween, type Task } from '@core/domain';
import { domainNeighbours, type ProjectView } from '../bridge';
import { fromSvarId } from '../mapping';

export interface Placement {
  parent: string | null;
  sort: number;
}

/** `sort` para quedar entre `prev` y `next` (hermanas en el dominio). */
export function sortAfter(prev: Task | null, next: Task | null): number {
  return sortBetween(prev?.sort ?? null, next?.sort ?? null);
}

/**
 * Lugar pedido con un `target` y un `mode` de SVAR (`add-task`, `move-task` directo). `exclude` es la tarea que se
 * mueve (no cuenta como hermana). `null` si no se puede ubicar (por ejemplo, `up` siendo la primera).
 */
export function placementFor(
  view: ProjectView,
  state: ProjectState,
  request: { target?: TID | null; mode?: string; index?: number; exclude?: string; parent?: string | null },
): Placement | null {
  const exclude = request.exclude;
  const siblingsOf = (parent: string | null) => (view.children.get(parent) ?? []).filter((t) => t.id !== exclude);
  const target = request.target === undefined || request.target === null || request.target === 0 ? null : fromSvarId(request.target);

  if (target !== null && request.mode !== 'child') {
    if (target === exclude) return null;
    if (!view.parentOf.has(target)) return null;
    const parent = view.parentOf.get(target) ?? null;
    const siblings = siblingsOf(parent);
    const index = siblings.findIndex((t) => t.id === target);
    const at = request.mode === 'before' ? index : index + 1;
    return { parent, sort: sortAfter(siblings[at - 1] ?? null, siblings[at] ?? null) };
  }

  const parent = target ?? request.parent ?? null;
  if (parent !== null && !state.tasks.has(parent)) return null;
  const siblings = siblingsOf(parent);
  const index = typeof request.index === 'number' && request.index >= 0 && request.index < siblings.length ? request.index : siblings.length;
  return { parent, sort: sortAfter(siblings[index - 1] ?? null, siblings[index] ?? null) };
}

/** `move-task` con `mode` `up`/`down`: una posición entre sus hermanas. `null` si ya está en el borde. */
export function stepPlacement(view: ProjectView, id: string, direction: 'up' | 'down'): Placement | null {
  const parent = view.parentOf.get(id) ?? null;
  const { prev, next } = domainNeighbours(view, id);
  const siblings = (view.children.get(parent) ?? []).filter((t) => t.id !== id);
  if (direction === 'up') {
    if (!prev) return null;
    const index = siblings.findIndex((t) => t.id === prev.id);
    return { parent, sort: sortAfter(siblings[index - 1] ?? null, prev) };
  }
  if (!next) return null;
  const index = siblings.findIndex((t) => t.id === next.id);
  return { parent, sort: sortAfter(next, siblings[index + 1] ?? null) };
}
