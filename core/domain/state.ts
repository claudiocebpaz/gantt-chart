// STUB (commit de tests en rojo).
import type { Link, ProjectState, Task, Updated } from './types';

export function createState(_tasks: Iterable<Task> = [], _links: Iterable<Link> = []): ProjectState {
  throw new Error('no implementado');
}

export function applyUpdated(_state: ProjectState, _updated: Updated): ProjectState {
  throw new Error('no implementado');
}
