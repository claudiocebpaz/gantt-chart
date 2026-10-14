// STUB (commit de tests en rojo).
import type { ChangesetDraft, DomainContext, Link, LinkData, ProjectState, Task, TaskData, Updated } from './types';

export interface ChangesetMeta {
  project: string;
  summary: string;
  reverts?: string | null;
}

export function buildChangeset(
  _original: ProjectState,
  _next: ProjectState,
  _meta: ChangesetMeta,
  _ctx: Pick<DomainContext, 'newId' | 'userId'>,
): { changeset: ChangesetDraft; updated: Updated } | null {
  throw new Error('no implementado');
}

export function toTaskData(_task: Task): TaskData {
  throw new Error('no implementado');
}

export function toLinkData(_link: Link): LinkData {
  throw new Error('no implementado');
}
