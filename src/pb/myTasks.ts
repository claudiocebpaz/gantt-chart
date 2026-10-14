// "Mis tareas": las asignadas al usuario en todos sus proyectos (no archivados), sin las borradas.
import type { Task } from '@core/domain';
import type PocketBase from 'pocketbase';
import { type TaskRecord, toTask } from './records';

/** `open`: avance < 100; `done`: avance = 100; `all`: todas. */
export type MyTasksStatus = 'open' | 'done' | 'all';

export interface MyTasksQuery {
  status?: MyTasksStatus;
  /** Solo las de este proyecto. */
  project?: string | null;
}

export interface MyTask {
  task: Task;
  project: { id: string; name: string };
}

const STATUS_FILTER: Record<MyTasksStatus, string> = {
  open: ' && progress < 100',
  done: ' && progress = 100',
  all: '',
};

/**
 * Tareas asignadas a `userId`, de cualquier tipo, ordenadas por inicio. Las API rules limitan el
 * resultado a los proyectos donde el usuario es miembro (o a todos, si es admin). Se excluyen las
 * de proyectos archivados.
 */
export async function listMyTasks(pb: PocketBase, userId: string, query: MyTasksQuery = {}): Promise<MyTask[]> {
  const status = query.status ?? 'open';
  let filter = pb.filter('assignee = {:user} && deleted = false && project.archived = false', { user: userId });
  filter += STATUS_FILTER[status];
  if (query.project) filter += pb.filter(' && project = {:project}', { project: query.project });

  const records = await pb.collection('tasks').getFullList<TaskRecord>({
    filter,
    sort: 'start,sort,id',
    expand: 'project',
    batch: 500,
    requestKey: null,
  });
  return records.map((r) => ({
    task: toTask(r),
    project: { id: r.project, name: r.expand?.project?.name ?? '' },
  }));
}
