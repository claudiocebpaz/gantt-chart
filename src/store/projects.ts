// Lista de proyectos visibles y su gestión (admin). Las mutaciones devuelven un `MutationResult`
// y actualizan la lista; no avisan por su cuenta (lo decide la pantalla).
import { create } from 'zustand';
import { pb } from '@/pb/client';
import { errorMessage } from '@/pb/errors';
import {
  addProjectMember,
  createProject,
  type ListProjectsOptions,
  listProjects,
  type NewProject,
  type ProjectPatch,
  type ProjectSummary,
  removeProjectMember,
  setProjectArchived,
  setProjectMembers,
  updateProject,
} from '@/pb/projects';
import { failure, type LoadStatus, type MutationResult, ok } from './result';

export type { NewProject, ProjectPatch, ProjectSummary };

export interface ProjectsState {
  /** Por nombre. Sin los archivados, salvo con `includeArchived`. */
  items: ProjectSummary[];
  includeArchived: boolean;
  status: LoadStatus;
  error: string | null;
  load: (options?: ListProjectsOptions) => Promise<void>;
  /** Admin. */
  create: (input: NewProject) => Promise<MutationResult<ProjectSummary>>;
  /** Admin: nombre y descripción. */
  update: (id: string, patch: ProjectPatch) => Promise<MutationResult<ProjectSummary>>;
  /** Admin: archivar (`true`) o desarchivar (`false`). */
  setArchived: (id: string, archived: boolean) => Promise<MutationResult<ProjectSummary>>;
  /** Admin: reemplaza los miembros. */
  setMembers: (id: string, members: string[]) => Promise<MutationResult<ProjectSummary>>;
  /** Admin. */
  addMember: (id: string, userId: string) => Promise<MutationResult<ProjectSummary>>;
  /** Admin. */
  removeMember: (id: string, userId: string) => Promise<MutationResult<ProjectSummary>>;
  /** Vuelve al estado inicial y descarta las cargas en curso (al cerrar sesión). */
  reset: () => void;
}

export interface ProjectsApi {
  list: (options: ListProjectsOptions) => Promise<ProjectSummary[]>;
  create: (input: NewProject) => Promise<ProjectSummary>;
  update: (id: string, patch: ProjectPatch) => Promise<ProjectSummary>;
  setArchived: (id: string, archived: boolean) => Promise<ProjectSummary>;
  setMembers: (id: string, members: string[]) => Promise<ProjectSummary>;
  addMember: (id: string, userId: string) => Promise<ProjectSummary>;
  removeMember: (id: string, userId: string) => Promise<ProjectSummary>;
}

function byName(a: ProjectSummary, b: ProjectSummary): number {
  return a.name.localeCompare(b.name, 'es') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function createProjectsStore(api: ProjectsApi) {
  let request = 0;
  // Sube con cada `reset`: una mutación que termina después (de la sesión anterior) no toca la lista.
  let epoch = 0;

  return create<ProjectsState>()((set, get) => {
    /** Reemplaza (o agrega) un proyecto en la lista, respetando el filtro de archivados. */
    const upsert = (project: ProjectSummary) => {
      set((s) => {
        const rest = s.items.filter((p) => p.id !== project.id);
        const items = project.archived && !s.includeArchived ? rest : [...rest, project].sort(byName);
        return { items };
      });
    };
    const mutate = async (run: () => Promise<ProjectSummary>): Promise<MutationResult<ProjectSummary>> => {
      const mine = epoch;
      try {
        const project = await run();
        if (mine === epoch) upsert(project);
        return ok(project);
      } catch (error) {
        return failure(error);
      }
    };

    return {
      items: [],
      includeArchived: false,
      status: 'idle',
      error: null,

      load: async (options = {}) => {
        const includeArchived = options.includeArchived ?? get().includeArchived;
        const token = ++request;
        set({ includeArchived, status: 'loading', error: null });
        try {
          const items = await api.list({ includeArchived });
          if (token === request) set({ items, status: 'ready' });
        } catch (error) {
          if (token === request) set({ status: 'error', error: errorMessage(error) });
        }
      },
      create: (input) => mutate(() => api.create(input)),
      update: (id, patch) => mutate(() => api.update(id, patch)),
      setArchived: (id, archived) => mutate(() => api.setArchived(id, archived)),
      setMembers: (id, members) => mutate(() => api.setMembers(id, members)),
      addMember: (id, userId) => mutate(() => api.addMember(id, userId)),
      removeMember: (id, userId) => mutate(() => api.removeMember(id, userId)),
      reset: () => {
        request += 1;
        epoch += 1;
        set({ items: [], includeArchived: false, status: 'idle', error: null });
      },
    };
  });
}

export function projectsApi(client = pb): ProjectsApi {
  return {
    list: (options) => listProjects(client, options),
    create: (input) => createProject(client, input),
    update: (id, patch) => updateProject(client, id, patch),
    setArchived: (id, archived) => setProjectArchived(client, id, archived),
    setMembers: (id, members) => setProjectMembers(client, id, members),
    addMember: (id, userId) => addProjectMember(client, id, userId),
    removeMember: (id, userId) => removeProjectMember(client, id, userId),
  };
}

export const useProjects = createProjectsStore(projectsApi());
