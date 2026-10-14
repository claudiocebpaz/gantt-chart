// Fases (summaries): sus fechas son el mínimo inicio y el máximo fin de sus hijas activas.
import { maxDate, minDate } from './calendar';
import { buildGraph, type ProjectGraph } from './graph';
import type { DateOnly, ProjectState, Task } from './types';

export interface Span {
  start: DateOnly;
  end: DateOnly;
}

function deriveSpan(g: ProjectGraph, task: Task, seen: Set<string>): Span {
  const own = { start: task.start, end: task.end };
  // `seen` protege de jerarquías circulares en datos cargados a mano.
  if (seen.has(task.id)) return own;
  seen.add(task.id);
  const [first, ...rest] = g.children(task.id).map((child) => deriveSpan(g, child, seen));
  if (!first) return own;
  return rest.reduce((acc, c) => ({ start: minDate(acc.start, c.start), end: maxDate(acc.end, c.end) }), first);
}

/**
 * Rango efectivo de una tarea: el derivado de sus hijas activas si las tiene (recursivo), o sus
 * propias fechas si no. Lee el estado actual del grafo.
 */
export function spanOfTask(g: ProjectGraph, task: Task): Span {
  return deriveSpan(g, task, new Set());
}

/** Rango derivado de una fase con hijas activas, o `null` si no es una fase con hijas. */
export function summarySpan(state: ProjectState, id: string): Span | null {
  const g = buildGraph(state);
  const task = g.task(id);
  return task && g.isContainer(id) ? spanOfTask(g, task) : null;
}
