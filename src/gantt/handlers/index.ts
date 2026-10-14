// Registro único de los handlers del Gantt (AGENTS §8.3): un archivo por acción, todos con el mismo `tag` para
// quitarlos juntos (`api.detach(tag)`).
import type { IApi } from '@svar-ui/react-gantt';
import { registerAddLink } from './addLink';
import { registerAddTask } from './addTask';
import type { HandlerDeps } from './context';
import { registerDeleteLink } from './deleteLink';
import { registerDeleteTask } from './deleteTask';
import { DragGeometry } from './dragTask';
import { registerGuards } from './guards';
import { registerMoveTask } from './moveTask';
import { registerSelectTask } from './selectTask';
import { registerShowEditor } from './showEditor';
import { registerUpdateTask } from './updateTask';

export type { GanttCallbacks, HandlerDeps } from './context';

/** Registra todos los handlers en la api de SVAR. Devuelve el `tag` para quitarlos con `api.detach(tag)`. */
export function registerHandlers(api: IApi, deps: HandlerDeps): symbol {
  const tag = Symbol('gantt-pm');
  const drags = new DragGeometry(api);
  drags.register(tag);
  registerUpdateTask(api, deps, drags, tag);
  registerAddTask(api, deps, tag);
  registerMoveTask(api, deps, tag);
  registerDeleteTask(api, deps, tag);
  registerAddLink(api, deps, tag);
  registerDeleteLink(api, deps, tag);
  registerShowEditor(api, deps, tag);
  registerSelectTask(api, deps, tag);
  registerGuards(api, tag);
  return tag;
}
