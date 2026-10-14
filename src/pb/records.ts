// Registros de PocketBase y su mapeo al dominio. Único lugar que conoce el formato de PB:
// - fechas: PB guarda `"YYYY-MM-DD 00:00:00.000Z"`; el dominio usa `"YYYY-MM-DD"`. La conversión
//   es por string (slice / concatenación), sin `Date`, así no hay corrimientos por zona horaria;
// - relaciones vacías: PB usa `''`; el dominio usa `null`.
import type { Change, ChangesetDraft, DateOnly, Link, LinkData, Task, TaskData, TaskType } from '@core/domain';
import type { ChangesetEntry, ProjectInfo, UserSummary } from '@core/sync';
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

export type Role = 'admin' | 'member';

export interface UserRecord extends RecordModel {
  name: string;
  avatar: string;
  role: Role;
  disabled: boolean;
  /** Solo visible para uno mismo o el admin. */
  email?: string;
  created?: string;
}

export interface ProjectRecord extends RecordModel {
  name: string;
  description: string;
  owner: string;
  members: string[];
  archived: boolean;
  created: string;
  updated: string;
  expand?: { members?: UserRecord[]; owner?: UserRecord };
}

export interface TaskRecord extends RecordModel {
  project: string;
  text: string;
  /** `"YYYY-MM-DD 00:00:00.000Z"` */
  start: string;
  /** Exclusivo. `"YYYY-MM-DD 00:00:00.000Z"` */
  end: string;
  progress: number;
  type: TaskType;
  parent: string;
  assignee: string;
  sort: number;
  version: number;
  deleted: boolean;
  expand?: { project?: ProjectRecord; parent?: TaskRecord };
}

export interface LinkRecord extends RecordModel {
  project: string;
  source: string;
  target: string;
  type: Link['type'];
  version: number;
  deleted: boolean;
}

export interface ChangesetRecord extends RecordModel {
  project: string;
  user: string;
  summary: string;
  changes: ChangesetDraft['changes'];
  reverts: string;
  created: string;
  expand?: { user?: UserRecord };
}

// ---------------------------------------------------------------------------
// Fechas y relaciones
// ---------------------------------------------------------------------------

/** `"2026-03-02 00:00:00.000Z"` → `"2026-03-02"`. */
export function fromPbDate(value: string): DateOnly {
  return value.slice(0, 10);
}

/** `"2026-03-02"` → `"2026-03-02 00:00:00.000Z"`. */
export function toPbDate(date: DateOnly): string {
  return `${date} 00:00:00.000Z`;
}

function fromRelation(value: string | null | undefined): string | null {
  return value ? value : null;
}

function toRelation(value: string | null | undefined): string {
  return value ?? '';
}

// ---------------------------------------------------------------------------
// Dominio ← PocketBase
// ---------------------------------------------------------------------------

export function toTask(r: TaskRecord): Task {
  return {
    id: r.id,
    project: r.project,
    text: r.text,
    start: fromPbDate(r.start),
    end: fromPbDate(r.end),
    progress: r.progress ?? 0,
    type: r.type,
    parent: fromRelation(r.parent),
    assignee: fromRelation(r.assignee),
    sort: r.sort ?? 0,
    version: r.version ?? 0,
    deleted: Boolean(r.deleted),
  };
}

export function toLink(r: LinkRecord): Link {
  return {
    id: r.id,
    project: r.project,
    source: r.source,
    target: r.target,
    type: r.type,
    version: r.version ?? 0,
    deleted: Boolean(r.deleted),
  };
}

/** Usuario para la UI, con los thumbs del avatar (40x40 y 100x100). */
export function toUserSummary(pb: PocketBase, r: UserRecord): UserSummary {
  return {
    id: r.id,
    name: r.name,
    avatarUrl: r.avatar ? pb.files.getURL(r, r.avatar, { thumb: '40x40' }) : null,
    avatarLargeUrl: r.avatar ? pb.files.getURL(r, r.avatar, { thumb: '100x100' }) : null,
  };
}

export function toProjectInfo(r: ProjectRecord): ProjectInfo {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    owner: fromRelation(r.owner),
    archived: Boolean(r.archived),
  };
}

/** Miembros expandidos, en el orden de la relación. */
export function toMembers(pb: PocketBase, r: ProjectRecord): UserSummary[] {
  return (r.expand?.members ?? []).map((u) => toUserSummary(pb, u));
}

export function toChangesetEntry(pb: PocketBase, r: ChangesetRecord): ChangesetEntry {
  const author = r.expand?.user;
  return {
    id: r.id,
    project: r.project,
    user: r.user,
    summary: r.summary,
    changes: Array.isArray(r.changes) ? r.changes.map(toChange) : [],
    reverts: fromRelation(r.reverts),
    created: r.created,
    author: author ? toUserSummary(pb, author) : null,
  };
}

/**
 * Un snapshot guardado en un changeset, llevado al contrato del dominio (`TaskData` / `LinkData`):
 * sin `version`, relaciones vacías como `null` y fechas date-only. Los changesets de la app ya
 * vienen así; esto cubre los viejos o escritos por fuera (un seed, un script), que si no
 * `detectConflicts` marcaría como conflictos falsos. Solo toca las claves presentes.
 */
function toSnapshot<T extends TaskData | LinkData>(entity: Change['entity'], value: T | null): T | null {
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = { ...value };
  delete out.version;
  if (entity === 'task') {
    for (const key of ['parent', 'assignee'] as const) {
      if (key in out) out[key] = fromRelation(out[key] as string | null | undefined);
    }
    for (const key of ['start', 'end'] as const) {
      if (typeof out[key] === 'string') out[key] = fromPbDate(out[key]);
    }
  }
  return out as T;
}

function toChange(change: Change): Change {
  if (change === null || typeof change !== 'object') return change;
  return change.entity === 'task'
    ? { ...change, before: toSnapshot('task', change.before), after: toSnapshot('task', change.after) }
    : { ...change, before: toSnapshot('link', change.before), after: toSnapshot('link', change.after) };
}

// ---------------------------------------------------------------------------
// Dominio → PocketBase (cuerpos de create y update)
// ---------------------------------------------------------------------------

/** Cuerpo de alta de una tarea (con su id generado en el cliente). */
export function taskCreateBody(t: Task): Record<string, unknown> {
  return {
    id: t.id,
    project: t.project,
    text: t.text,
    start: toPbDate(t.start),
    end: toPbDate(t.end),
    progress: t.progress,
    type: t.type,
    parent: toRelation(t.parent),
    assignee: toRelation(t.assignee),
    sort: t.sort,
    version: t.version,
    deleted: t.deleted,
  };
}

/** Cuerpo de un update parcial de una tarea (sin `version`: la agrega quien llama). */
export function taskPatchBody(fields: Partial<TaskData>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields) as [keyof TaskData, unknown][]) {
    if (key === 'id') continue;
    if (key === 'start' || key === 'end') body[key] = toPbDate(value as DateOnly);
    else if (key === 'parent' || key === 'assignee') body[key] = toRelation(value as string | null);
    else body[key] = value;
  }
  return body;
}

export function linkCreateBody(l: Link): Record<string, unknown> {
  return {
    id: l.id,
    project: l.project,
    source: l.source,
    target: l.target,
    type: l.type,
    version: l.version,
    deleted: l.deleted,
  };
}

export function linkPatchBody(fields: Partial<LinkData>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields) as [keyof LinkData, unknown][]) {
    if (key !== 'id') body[key] = value;
  }
  return body;
}

export function changesetCreateBody(c: ChangesetDraft): Record<string, unknown> {
  return {
    id: c.id,
    project: c.project,
    user: c.user,
    summary: c.summary,
    changes: c.changes,
    reverts: toRelation(c.reverts),
  };
}
