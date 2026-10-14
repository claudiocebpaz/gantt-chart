// Cascada de fechas (finish-to-start, sin lag) y la acción de editar una tarea.
//
// Reglas (ver core/README.md):
// - Solo empuja hacia adelante. Una tarea arranca, como mínimo, en `calendar.nextStart` del fin
//   de su *última* predecesora, y conserva su duración (en unidades del calendario).
// - Un link hacia una fase restringe a todas sus descendientes (la restricción se hereda).
//   Una fase empujada empuja a las hijas que arrancarían antes de la fecha mínima.
// - Las fases se derivan: min/max de sus hijas activas, recalculadas hacia arriba.
// - Orden topológico sobre el grafo de planificación (graph.ts): cada nodo se procesa una vez.
// - Solo se recorre lo alcanzable desde lo que cambió el usuario.

import { type Calendar, compareDates, isDateOnly, maxDate } from './calendar';
import { affected, affectedCount, describeTaskChange } from './describe';
import { assemble, diffStates, type Diff } from './changesets';
import { domainError, failure, NO_CHANGES, quote } from './errors';
import {
  buildGraph,
  inNode,
  isInNode,
  type NodeKey,
  nodeTask,
  outNode,
  type ProjectGraph,
  reachable,
  sortNodes,
} from './graph';
import { Draft } from './state';
import { spanOfTask } from './summaries';
import type { ActionResult, DateOnly, DomainContext, DomainError, ProjectState, Task, TaskUpdate } from './types';
import { checkPlacement, checkProgress, checkSort, checkText, nextSort, normalizeRef, resolveDates } from './validate';

export interface Scheduler {
  readonly graph: ProjectGraph;
  /** Inicio mínimo de una tarea por sus predecesoras y las de sus fases, o `null` si no tiene. */
  requiredStart(id: string): DateOnly | null;
  /**
   * Reprograma lo alcanzable desde `seedsIn` (tareas cuyo inicio hay que revisar) y `seedsOut`
   * (fases cuyo rango hay que recalcular). Modifica el draft. Devuelve un error si hay un ciclo.
   */
  run(seedsIn: Iterable<string>, seedsOut?: Iterable<string>): DomainError | null;
}

/** Motor de la cascada sobre un draft. La estructura (padres, links, borrados) no cambia durante `run`. */
export function createScheduler(draft: Draft, calendar: Calendar): Scheduler {
  const g = buildGraph(draft);
  const required = new Map<string, DateOnly | null>();

  function requiredStart(id: string): DateOnly | null {
    if (required.has(id)) return required.get(id) ?? null;
    const parent = g.parentOf(id);
    let req = parent === null ? null : requiredStart(parent);
    const predecessors = g
      .incoming(id)
      .map((l) => g.task(l.source))
      .filter((t): t is Task => t !== undefined);
    for (const p of predecessors) {
      // El fin de una fase predecesora es el de su última hija.
      const candidate = calendar.nextStart(spanOfTask(g, p).end);
      req = req === null ? candidate : maxDate(req, candidate);
    }
    required.set(id, req);
    return req;
  }

  function run(seedsIn: Iterable<string>, seedsOut: Iterable<string> = []): DomainError | null {
    const seeds: NodeKey[] = [];
    for (const id of seedsIn) if (g.isActive(id)) seeds.push(inNode(id));
    for (const id of seedsOut) if (g.isActive(id)) seeds.push(outNode(id));
    const order = sortNodes(g, reachable(g, seeds));
    if (!order) return domainError('cycle', 'El cambio formaría un ciclo de dependencias.');

    for (const key of order) {
      const id = nodeTask(key);
      const task = draft.task(id);
      if (isInNode(key)) {
        // Inicio: una tarea sin hijas se empuja a su fecha mínima. En una fase solo se calcula su
        // fecha mínima, que heredan las hijas.
        const req = requiredStart(id);
        if (g.isContainer(id) || req === null || compareDates(task.start, req) >= 0) continue;
        const duration = calendar.diffDays(task.end, task.start);
        draft.setTask({ ...task, start: req, end: calendar.endFor(req, duration) });
      } else if (g.isContainer(id)) {
        // Fin de una fase: min/max de sus hijas (ya están en su lugar).
        const span = spanOfTask(g, task);
        if (span.start !== task.start || span.end !== task.end) {
          draft.setTask({ ...task, start: span.start, end: span.end });
        }
      }
    }
    return null;
  }

  return { graph: g, requiredStart, run };
}

/**
 * Desplaza una tarea `days` unidades del calendario. Una fase con hijas se mueve como bloque
 * (todas sus descendientes con el mismo delta); hacia atrás, el bloque se frena en la fecha
 * mínima que le imponen sus predecesoras. No propaga: eso lo hace `createScheduler(...).run`.
 */
export function shiftTask(draft: Draft, calendar: Calendar, id: string, days: number): void {
  const scheduler = createScheduler(draft, calendar);
  const g = scheduler.graph;
  const shiftLeaf = (task: Task, delta: number) => {
    const start = calendar.snapStart(calendar.addDays(task.start, delta));
    draft.setTask({ ...task, start, end: calendar.endFor(start, calendar.diffDays(task.end, task.start)) });
  };
  if (!g.isContainer(id)) {
    shiftLeaf(draft.task(id), days);
    return;
  }
  let delta = days;
  const req = scheduler.requiredStart(id);
  const span = spanOfTask(g, draft.task(id));
  if (delta < 0 && req !== null && compareDates(span.start, req) >= 0) {
    delta = Math.max(delta, -calendar.diffDays(span.start, req));
  }
  if (delta === 0) return;
  for (const cid of g.descendants(id)) {
    if (!g.isContainer(cid)) shiftLeaf(draft.task(cid), delta);
  }
}

export interface CommitOptions {
  /** Tareas cuyo inicio hay que revisar (lo que cambió el usuario). */
  seedsIn: Iterable<string>;
  /** Fases cuyo rango hay que recalcular (por ejemplo, el padre viejo en un reparent). */
  seedsOut?: Iterable<string>;
  project: string;
  /** Texto del changeset, a partir del diff final. */
  describe: (diff: Diff) => string;
  reverts?: string | null;
}

/**
 * Cierra una acción: propaga desde las semillas, calcula el diff contra `state` y arma el changeset.
 * `no-changes` si no quedó nada distinto; `cycle` si el estado del draft tiene un ciclo.
 */
export function commit(state: ProjectState, draft: Draft, ctx: DomainContext, options: CommitOptions): ActionResult {
  const error = createScheduler(draft, ctx.calendar).run(options.seedsIn, options.seedsOut);
  if (error) return { ok: false, error };
  const diff = diffStates(state, draft);
  if (diff.changes.length === 0) return failure('no-changes', NO_CHANGES);
  const meta = { project: options.project, summary: options.describe(diff), reverts: options.reverts ?? null };
  return { ok: true, ...assemble(diff, meta, ctx) };
}

/**
 * Aplica un cambio directo del usuario sobre una tarea (fechas, texto, avance, tipo,
 * responsable, fase, orden) y propaga la cascada. Pura: no modifica `state`.
 *
 * - Fechas de una tarea: cambiar solo el inicio la mueve (conserva la duración); cambiar el fin
 *   la alarga o acorta. Si queda antes de lo que permiten sus predecesoras, vuelve a la fecha mínima.
 * - Fechas de una fase con hijas: cambiar el inicio mueve el bloque; el fin solo no se puede cambiar.
 * - Milestone: `end = start` siempre.
 */
export function propagate(state: ProjectState, change: TaskUpdate, ctx: DomainContext): ActionResult {
  const { calendar } = ctx;
  const f = change.fields;
  const draft = new Draft(state);
  const g = buildGraph(draft);
  const base = g.task(change.id);
  if (!base) return failure('not-found', 'La tarea no existe o fue borrada.');
  const next: Task = { ...base };

  if (f.text !== undefined) {
    const error = checkText(f.text);
    if (error) return { ok: false, error };
    next.text = f.text.trim();
  }
  if (f.progress !== undefined) {
    const error = checkProgress(f.progress);
    if (error) return { ok: false, error };
    next.progress = f.progress;
  }
  if (f.sort !== undefined) {
    const error = checkSort(f.sort);
    if (error) return { ok: false, error };
    next.sort = f.sort;
  }
  if (f.assignee !== undefined) next.assignee = normalizeRef(f.assignee);
  if (f.type !== undefined) next.type = f.type;

  const container = g.isContainer(base.id);
  if (container && next.type !== 'summary') {
    return failure('invalid-type', `${quote(base.text)} tiene tareas: no puede dejar de ser una fase.`);
  }

  let blockShift = 0;
  if (container) {
    const span = spanOfTask(g, base);
    const derived = () =>
      failure('invalid-dates', `Las fechas de ${quote(base.text)} se calculan a partir de sus tareas: mové la fase o sus tareas.`);
    if (f.start !== undefined && f.start !== span.start) {
      if (!isDateOnly(f.start)) return failure('invalid-dates', 'Fecha inválida: usá el formato AAAA-MM-DD.');
      // Un inicio nuevo con el fin explícito en su lugar es redimensionar el inicio, no mover: se rechaza igual que
      // cambiar solo el fin (sin el fin, o con otro fin, es mover el bloque y el fin sale de las tareas).
      if (f.end === span.end) return derived();
      blockShift = calendar.diffDays(f.start, span.start);
    } else if (f.end !== undefined && f.end !== span.end) {
      return derived();
    }
  } else {
    const dates = resolveDates(base, next.type, f.start, f.end, calendar);
    if ('code' in dates) return { ok: false, error: dates };
    next.start = dates.start;
    next.end = dates.end;
  }

  let oldParent: string | null = null;
  const parent = f.parent === undefined ? base.parent : normalizeRef(f.parent);
  if (parent !== base.parent) {
    const error = checkPlacement(draft, base.id, base.project, parent);
    if (error) return { ok: false, error };
    next.parent = parent;
    oldParent = base.parent;
    if (f.sort === undefined) next.sort = nextSort(g, parent, base.id);
  }

  draft.setTask(next);
  if (blockShift !== 0) shiftTask(draft, calendar, base.id, blockShift);

  return commit(state, draft, ctx, {
    seedsIn: [base.id],
    seedsOut: oldParent === null ? [] : [oldParent],
    project: base.project,
    describe: (diff) =>
      describeTaskChange(base, draft.task(base.id), calendar, draft) +
      affected(affectedCount(diff.changes, base.id)),
  });
}
