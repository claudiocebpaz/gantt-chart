// STUB (commit de tests en rojo).
import type { Link, ProjectState, Task } from './types';

export interface ProjectGraph {
  task(id: string): Task | undefined;
  isActive(id: string): boolean;
  children(id: string | null): Task[];
  isContainer(id: string): boolean;
  incoming(id: string): readonly Link[];
  outgoing(id: string): readonly Link[];
  ancestors(id: string): string[];
  descendants(id: string): string[];
}

export function buildGraph(_state: ProjectState): ProjectGraph {
  throw new Error('no implementado');
}

export function topologicalOrder(_state: ProjectState): string[] | null {
  throw new Error('no implementado');
}
