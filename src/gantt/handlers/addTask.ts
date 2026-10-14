// `add-task` disparado por SVAR (columna "+" de la grilla, API): `create-task` de /core con el id que genera el
// dominio (nunca el temporal de SVAR). SVAR no crea nada: la tarea llega re-emitida con su id definitivo, y se
// selecciona como haría SVAR (la pantalla se entera por `onSelectTask`).
import type { IApi, ITask } from '@svar-ui/react-gantt';
import { addCalendarDays, type DateOnly, type NewTask, type ProjectState, type TaskType } from '@core/domain';
import { projectView } from '../bridge';
import { fromSvarDate, fromSvarId, fromSvarParent, todayDateOnly } from '../mapping';
import { commit, createdTaskId, type HandlerDeps, isFromCore } from './context';
import { placementFor } from './placement';

const DEFAULT_TEXT: Record<TaskType, string> = { task: 'Nueva tarea', summary: 'Nueva fase', milestone: 'Nuevo hito' };

function taskType(value: unknown): TaskType {
  return value === 'summary' || value === 'milestone' ? value : 'task';
}

/** Inicio de una tarea nueva: el que manda SVAR, o el de la tarea de referencia (o su fase), o hoy. */
function startFor(task: Partial<ITask>, state: ProjectState, reference: string | null): DateOnly {
  if (task.start instanceof Date) return fromSvarDate(task.start);
  const ref = reference === null ? undefined : state.tasks.get(reference);
  return ref && !ref.deleted ? ref.start : todayDateOnly();
}

export function registerAddTask(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'add-task',
    (ev) => {
      if (isFromCore(ev)) return true;
      const project = deps.projectId();
      if (deps.readonly() || project === null) return false;

      const state = deps.state();
      const svar: Partial<ITask> = ev.task ?? {};
      const placement = placementFor(projectView(state), state, {
        target: ev.target,
        mode: ev.mode,
        index: ev.index,
        parent: fromSvarParent(svar.parent),
      });
      if (!placement) return false;

      const type = taskType(svar.type);
      const start = startFor(svar, state, ev.target ? fromSvarId(ev.target) : placement.parent);
      const task: NewTask = {
        project,
        text: typeof svar.text === 'string' && svar.text.trim() !== '' ? svar.text.trim() : DEFAULT_TEXT[type],
        start,
        type,
        parent: placement.parent,
        sort: placement.sort,
      };
      if (svar.end instanceof Date) task.end = fromSvarDate(svar.end);
      else if (typeof svar.duration === 'number' && svar.duration >= 1) task.end = addCalendarDays(start, svar.duration);
      if (typeof svar.progress === 'number') task.progress = svar.progress;

      const result = commit(deps, { type: 'create-task', task });
      const id = createdTaskId(result);
      if (id !== null && ev.select !== false) {
        // Como SVAR: la tarea nueva queda seleccionada y a la vista (y la pantalla se entera por onSelectTask).
        void api.exec('select-task', { id, show: true });
      }
      return false;
    },
    { tag },
  );
}
