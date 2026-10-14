// Proyectos: lista de los visibles y gestión (solo admin). No pasan por el sync engine: no son
// tareas ni links, no tienen `version` y sus rules no dependen de la transacción de un batch.
import type { ProjectInfo, UserSummary } from '@core/sync';
import type PocketBase from 'pocketbase';
import { type ProjectRecord, toMembers, toProjectInfo } from './records';

export interface ProjectSummary extends ProjectInfo {
  members: UserSummary[];
  /** `"YYYY-MM-DD HH:MM:SS.sssZ"` (UTC). */
  created: string;
  updated: string;
}

export interface ListProjectsOptions {
  /** Incluir los archivados. Por defecto, no. */
  includeArchived?: boolean;
}

export interface NewProject {
  name: string;
  description?: string;
  /** Dueño (normalmente el admin que lo crea). */
  owner: string;
  members?: string[];
}

export interface ProjectPatch {
  name?: string;
  description?: string;
}

const EXPAND = { expand: 'members', requestKey: null } as const;

function toSummary(pb: PocketBase, r: ProjectRecord): ProjectSummary {
  return { ...toProjectInfo(r), members: toMembers(pb, r), created: r.created, updated: r.updated };
}

/** Proyectos que el usuario ve (el admin, todos; un miembro, los suyos), por nombre, con sus miembros. */
export async function listProjects(pb: PocketBase, options: ListProjectsOptions = {}): Promise<ProjectSummary[]> {
  const records = await pb.collection('projects').getFullList<ProjectRecord>({
    ...EXPAND,
    sort: 'name,id',
    batch: 500,
    ...(options.includeArchived ? {} : { filter: 'archived = false' }),
  });
  return records.map((r) => toSummary(pb, r));
}

export async function getProject(pb: PocketBase, id: string): Promise<ProjectSummary> {
  return toSummary(pb, await pb.collection('projects').getOne<ProjectRecord>(id, EXPAND));
}

/** Admin: crea un proyecto. */
export async function createProject(pb: PocketBase, input: NewProject): Promise<ProjectSummary> {
  const record = await pb.collection('projects').create<ProjectRecord>(
    {
      name: input.name,
      description: input.description ?? '',
      owner: input.owner,
      members: input.members ?? [],
      archived: false,
    },
    EXPAND,
  );
  return toSummary(pb, record);
}

/** Admin: cambia nombre o descripción. */
export async function updateProject(pb: PocketBase, id: string, patch: ProjectPatch): Promise<ProjectSummary> {
  return toSummary(pb, await pb.collection('projects').update<ProjectRecord>(id, patch, EXPAND));
}

/** Admin: archiva o desarchiva. */
export async function setProjectArchived(pb: PocketBase, id: string, archived: boolean): Promise<ProjectSummary> {
  return toSummary(pb, await pb.collection('projects').update<ProjectRecord>(id, { archived }, EXPAND));
}

/** Admin: reemplaza la lista de miembros. */
export async function setProjectMembers(pb: PocketBase, id: string, members: string[]): Promise<ProjectSummary> {
  return toSummary(pb, await pb.collection('projects').update<ProjectRecord>(id, { members }, EXPAND));
}

/** Admin: suma un miembro (modificador `members+` de PocketBase: no pisa cambios concurrentes). */
export async function addProjectMember(pb: PocketBase, id: string, userId: string): Promise<ProjectSummary> {
  return toSummary(pb, await pb.collection('projects').update<ProjectRecord>(id, { 'members+': userId }, EXPAND));
}

/** Admin: quita un miembro (modificador `members-`). */
export async function removeProjectMember(pb: PocketBase, id: string, userId: string): Promise<ProjectSummary> {
  return toSummary(pb, await pb.collection('projects').update<ProjectRecord>(id, { 'members-': userId }, EXPAND));
}
