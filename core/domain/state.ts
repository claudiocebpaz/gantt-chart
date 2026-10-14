// Construcción y actualización inmutable de `ProjectState`.
import type { Link, ProjectState, Task, Updated } from './types';

/** Arma un estado a partir de arrays (por ejemplo, lo que devuelve el transport). */
export function createState(tasks: Iterable<Task> = [], links: Iterable<Link> = []): ProjectState {
  return {
    tasks: new Map([...tasks].map((t) => [t.id, t])),
    links: new Map([...links].map((l) => [l.id, l])),
  };
}

/** Estado nuevo con las entidades de `updated` (nuevas o reemplazadas). No modifica `state`. */
export function applyUpdated(state: ProjectState, updated: Updated): ProjectState {
  const tasks = new Map(state.tasks);
  const links = new Map(state.links);
  for (const t of updated.tasks) tasks.set(t.id, t);
  for (const l of updated.links) links.set(l.id, l);
  return { tasks, links };
}

/**
 * Copia de trabajo mutable de un estado (uso interno). Las entidades nunca se mutan:
 * se reemplazan por objetos nuevos, así `base` queda intacto.
 */
export class Draft implements ProjectState {
  readonly base: ProjectState;
  readonly tasks: Map<string, Task>;
  readonly links: Map<string, Link>;

  constructor(base: ProjectState) {
    this.base = base;
    this.tasks = new Map(base.tasks);
    this.links = new Map(base.links);
  }

  setTask(task: Task): void {
    this.tasks.set(task.id, task);
  }

  setLink(link: Link): void {
    this.links.set(link.id, link);
  }

  /** Tarea que tiene que existir (invariante interna): tira si no está. */
  task(id: string): Task {
    const t = this.tasks.get(id);
    if (!t) throw new Error(`Invariante rota: no existe la tarea ${id}`);
    return t;
  }
}
