// "Mis tareas": las asignadas al usuario en todos sus proyectos, con filtros de estado y proyecto.
import type { Task } from '@core/domain';
import { create } from 'zustand';
import { pb } from '@/pb/client';
import { errorMessage } from '@/pb/errors';
import { listMyTasks, type MyTask, type MyTasksQuery, type MyTasksStatus } from '@/pb/myTasks';
import type { LoadStatus } from './result';

export type { MyTask, MyTasksStatus };

export interface MyTasksFilter {
  status: MyTasksStatus;
  project: string | null;
}

export interface MyTasksState {
  userId: string | null;
  filter: MyTasksFilter;
  /** Por inicio. */
  items: MyTask[];
  status: LoadStatus;
  error: string | null;
  /** Carga las tareas de `userId` con el filtro dado (o el actual). */
  load: (userId: string, filter?: Partial<MyTasksFilter>) => Promise<void>;
  /** Cambia el filtro y recarga (si ya hay usuario). */
  setFilter: (filter: Partial<MyTasksFilter>) => Promise<void>;
  reset: () => void;
}

export type MyTasksApi = (userId: string, query: MyTasksQuery) => Promise<MyTask[]>;

const DEFAULT_FILTER: MyTasksFilter = { status: 'open', project: null };

export function createMyTasksStore(api: MyTasksApi) {
  let request = 0;

  return create<MyTasksState>()((set, get) => ({
    userId: null,
    filter: DEFAULT_FILTER,
    items: [],
    status: 'idle',
    error: null,

    load: async (userId, filter = {}) => {
      const next = { ...get().filter, ...filter };
      const token = ++request;
      set({ userId, filter: next, status: 'loading', error: null });
      try {
        const items = await api(userId, next);
        if (token === request) set({ items, status: 'ready' });
      } catch (error) {
        if (token === request) set({ status: 'error', error: errorMessage(error) });
      }
    },

    setFilter: async (filter) => {
      const { userId } = get();
      if (userId) await get().load(userId, filter);
      else set((s) => ({ filter: { ...s.filter, ...filter } }));
    },

    reset: () => {
      request += 1;
      set({ userId: null, filter: DEFAULT_FILTER, items: [], status: 'idle', error: null });
    },
  }));
}

export const useMyTasks = createMyTasksStore((userId, query) => listMyTasks(pb, userId, query));

// ---------------------------------------------------------------------------
// Selectores (referencias estables mientras no cambien los items)
// ---------------------------------------------------------------------------

export interface MyTasksGroup {
  project: { id: string; name: string };
  tasks: Task[];
  /** Nombre de la fase de cada tarea, por id de tarea. Solo las que están dentro de una fase. */
  phases: ReadonlyMap<string, string>;
}

const groupsCache = new WeakMap<MyTask[], MyTasksGroup[]>();

/** Tareas agrupadas por proyecto (proyectos por nombre; dentro, por inicio), con el nombre de su fase. */
export function selectMyTasksByProject(s: Pick<MyTasksState, 'items'>): MyTasksGroup[] {
  const cached = groupsCache.get(s.items);
  if (cached) return cached;
  const groups = new Map<string, { project: MyTasksGroup['project']; tasks: Task[]; phases: Map<string, string> }>();
  for (const { task, project, phase } of s.items) {
    const group = groups.get(project.id) ?? { project, tasks: [], phases: new Map<string, string>() };
    group.tasks.push(task);
    if (phase) group.phases.set(task.id, phase.name);
    groups.set(project.id, group);
  }
  const result = [...groups.values()].sort((a, b) => a.project.name.localeCompare(b.project.name, 'es'));
  groupsCache.set(s.items, result);
  return result;
}
