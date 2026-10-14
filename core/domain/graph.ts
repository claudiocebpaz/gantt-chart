// Índices del proyecto (jerarquía, predecesoras y sucesoras) y orden topológico.
//
// Solo participan las tareas activas y los links activos cuyos dos extremos están activos.
// Una tarea activa cuyo padre está borrado (dato inconsistente) se trata como raíz.
//
// Grafo de planificación: cada tarea X tiene dos nodos, `in` (cuándo puede arrancar) y `out`
// (cuándo termina). Aristas:
//   - link P → X:                  out(P) → in(X)
//   - fase S con hija C:           in(S) → in(C)  (la restricción de la fase se hereda)
//                                  out(C) → out(S) (la fase termina cuando terminan sus hijas)
//   - tarea sin hijas activas:     in(X) → out(X)
// Un ciclo en este grafo es un ciclo de dependencias, aunque pase por la jerarquía.

import type { Link, ProjectState, Task } from './types';

export interface ProjectGraph {
  /** Tarea activa con ese id. El objeto se lee en vivo: ve las fechas que cambian durante la cascada. */
  task(id: string): Task | undefined;
  isActive(id: string): boolean;
  /** Padre efectivo: `null` si está en la raíz o si su padre no está activo. */
  parentOf(id: string): string | null;
  /** Hijas activas de una fase (o de la raíz con `null`), ordenadas por `sort` y después por id. */
  children(id: string | null): Task[];
  /** Tiene hijas activas: sus fechas se derivan de ellas. */
  isContainer(id: string): boolean;
  /** Links activos que llegan a la tarea, ordenados por id. */
  incoming(id: string): readonly Link[];
  /** Links activos que salen de la tarea, ordenados por id. */
  outgoing(id: string): readonly Link[];
  /** Ancestros, del padre hacia la raíz. */
  ancestors(id: string): string[];
  /** Descendientes activos, en orden de árbol (preorden). */
  descendants(id: string): string[];
}

const EMPTY_LINKS: readonly Link[] = [];

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Índices del estado. La **estructura** (qué está activo, padres, links) se calcula al construirlo;
 * las **fechas** se leen en vivo de `state.tasks`. Así la cascada puede mover fechas en un draft
 * sin reconstruir el grafo. Si cambia la estructura (borrar, reparent, links), hay que construir otro.
 */
export function buildGraph(state: ProjectState): ProjectGraph {
  const tasks = state.tasks;
  const activeTasks = [...tasks.values()].filter((t) => !t.deleted);
  const activeIds = new Set(activeTasks.map((t) => t.id));
  const parents = new Map<string, string | null>();
  for (const t of activeTasks) parents.set(t.id, t.parent !== null && activeIds.has(t.parent) ? t.parent : null);
  const active = (id: string): Task | undefined => (activeIds.has(id) ? tasks.get(id) : undefined);
  const parentOf = (id: string): string | null => parents.get(id) ?? null;

  // Jerarquía: ids de hijas por padre efectivo (null = raíz).
  const childIds = new Map<string | null, string[]>();
  const sorted = activeTasks.sort((a, b) => a.sort - b.sort || byId(a, b));
  for (const t of sorted) {
    const p = parentOf(t.id);
    childIds.set(p, [...(childIds.get(p) ?? []), t.id]);
  }

  // Links activos entre tareas activas.
  const incoming = new Map<string, Link[]>();
  const outgoing = new Map<string, Link[]>();
  const links = [...state.links.values()]
    .filter((l) => !l.deleted && activeIds.has(l.source) && activeIds.has(l.target))
    .sort(byId);
  for (const l of links) {
    incoming.set(l.target, [...(incoming.get(l.target) ?? []), l]);
    outgoing.set(l.source, [...(outgoing.get(l.source) ?? []), l]);
  }

  const graph: ProjectGraph = {
    task: active,
    isActive: (id) => activeIds.has(id),
    parentOf,
    children: (id) => (childIds.get(id) ?? []).map((cid) => tasks.get(cid)).filter((t): t is Task => t !== undefined),
    isContainer: (id) => (childIds.get(id)?.length ?? 0) > 0,
    incoming: (id) => incoming.get(id) ?? EMPTY_LINKS,
    outgoing: (id) => outgoing.get(id) ?? EMPTY_LINKS,
    ancestors(id) {
      const out: string[] = [];
      const seen = new Set<string>([id]);
      for (let p = parentOf(id); p !== null && !seen.has(p); p = parentOf(p)) {
        out.push(p);
        seen.add(p);
      }
      return out;
    },
    descendants(id) {
      const out: string[] = [];
      const seen = new Set<string>([id]);
      const visit = (pid: string) => {
        for (const cid of childIds.get(pid) ?? []) {
          // `seen` protege de jerarquías circulares en datos cargados a mano.
          if (seen.has(cid)) continue;
          seen.add(cid);
          out.push(cid);
          visit(cid);
        }
      };
      visit(id);
      return out;
    },
  };
  return graph;
}

// ---------------------------------------------------------------------------
// Grafo de planificación (uso interno de propagate, cycles y revert)
// ---------------------------------------------------------------------------

/** Nodo del grafo de planificación: `i:<id>` (inicio) u `o:<id>` (fin). */
export type NodeKey = string;

export const inNode = (id: string): NodeKey => `i:${id}`;
export const outNode = (id: string): NodeKey => `o:${id}`;
export const isInNode = (key: NodeKey): boolean => key.startsWith('i:');
export const nodeTask = (key: NodeKey): string => key.slice(2);

export function nodeSuccessors(g: ProjectGraph, key: NodeKey): NodeKey[] {
  const id = nodeTask(key);
  if (isInNode(key)) {
    const kids = g.children(id);
    return kids.length > 0 ? kids.map((k) => inNode(k.id)) : [outNode(id)];
  }
  const next: NodeKey[] = [];
  const parent = g.parentOf(id);
  if (parent !== null) next.push(outNode(parent));
  for (const l of g.outgoing(id)) next.push(inNode(l.target));
  return next;
}

/** Nodos alcanzables desde `seeds` (incluidos). */
export function reachable(g: ProjectGraph, seeds: Iterable<NodeKey>): Set<NodeKey> {
  const seen = new Set<NodeKey>();
  const stack = [...seeds];
  for (let key = stack.pop(); key !== undefined; key = stack.pop()) {
    if (seen.has(key)) continue;
    seen.add(key);
    stack.push(...nodeSuccessors(g, key));
  }
  return seen;
}

/** Orden topológico (Kahn) del subgrafo inducido por `nodes`, o `null` si tiene un ciclo. */
export function sortNodes(g: ProjectGraph, nodes: ReadonlySet<NodeKey>): NodeKey[] | null {
  const indegree = new Map<NodeKey, number>();
  for (const key of nodes) indegree.set(key, 0);
  for (const key of nodes) {
    for (const n of nodeSuccessors(g, key)) {
      const d = indegree.get(n);
      if (d !== undefined) indegree.set(n, d + 1);
    }
  }
  const order = [...nodes].filter((key) => indegree.get(key) === 0);
  for (let i = 0; i < order.length; i++) {
    for (const n of nodeSuccessors(g, order[i] as NodeKey)) {
      const d = indegree.get(n);
      if (d === undefined) continue;
      indegree.set(n, d - 1);
      if (d === 1) order.push(n);
    }
  }
  return order.length === nodes.size ? order : null;
}

/**
 * Orden en que se planifican las tareas activas: cada una aparece una vez, después de sus
 * predecesoras y de su fase. `null` si hay un ciclo de dependencias.
 */
export function topologicalOrder(state: ProjectState): string[] | null {
  const g = buildGraph(state);
  // Primero en orden de árbol (raíces y descendientes), así el resultado sigue el orden visible;
  // después lo que no cuelga de una raíz (solo pasa con jerarquías circulares, que son un ciclo).
  const ids = g.children(null).flatMap((t) => [t.id, ...g.descendants(t.id)]);
  for (const t of state.tasks.values()) if (g.isActive(t.id)) ids.push(t.id);
  const nodes = new Set<NodeKey>(ids.flatMap((id) => [inNode(id), outNode(id)]));
  const order = sortNodes(g, nodes);
  return order ? order.filter(isInNode).map(nodeTask) : null;
}
