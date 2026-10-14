// Validación de links nuevos: ciclos, links a sí misma y links entre una tarea y su fase.
import { domainError, quote } from './errors';
import { buildGraph, inNode, outNode, reachable } from './graph';
import type { DomainError, ProjectState } from './types';

/**
 * ¿Agregar el link `source → target` rompería el grafo? Devuelve el error (truthy) o `null`.
 *
 * - `not-found`: alguna de las dos tareas no existe o está borrada.
 * - `self-link`: `source === target`.
 * - `link-to-ancestor`: una es fase (ancestro) de la otra.
 * - `cycle`: `target` ya precede a `source`, directa o indirectamente, también a través de fases
 *   (un link hacia una fase restringe a todas sus hijas).
 */
export function wouldCreateCycle(state: ProjectState, source: string, target: string): DomainError | null {
  const g = buildGraph(state);
  const s = g.task(source);
  const t = g.task(target);
  if (!s || !t) return domainError('not-found', 'La tarea no existe o fue borrada.');
  if (source === target) return domainError('self-link', 'Una tarea no puede depender de sí misma.');
  if (g.ancestors(source).includes(target) || g.ancestors(target).includes(source)) {
    const [inner, outer] = g.ancestors(source).includes(target) ? [s, t] : [t, s];
    return domainError(
      'link-to-ancestor',
      `${quote(inner.text)} está dentro de ${quote(outer.text)}: no se puede vincular una tarea con su fase.`,
    );
  }
  // El link agrega la arista out(source) → in(target): hay ciclo si in(target) ya llega a out(source).
  if (reachable(g, [inNode(target)]).has(outNode(source))) {
    return domainError(
      'cycle',
      `${quote(s.text)} ya depende de ${quote(t.text)}: el vínculo formaría un ciclo.`,
    );
  }
  return null;
}
