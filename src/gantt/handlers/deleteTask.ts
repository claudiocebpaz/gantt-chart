// `delete-task` disparado por SVAR (Backspace o Ctrl+D con una tarea seleccionada): borrado lógico de /core (la
// tarea, sus descendientes y sus links, en un changeset). Si la pantalla pasó `onDeleteTask`, el pedido se le
// delega (para confirmar si tiene hijas, docs/ui-ux.md §4.5) y ella despacha.
import type { IApi } from '@svar-ui/react-gantt';
import { fromSvarId } from '../mapping';
import { commit, type HandlerDeps, isFromCore } from './context';

export function registerDeleteTask(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'delete-task',
    (ev) => {
      if (isFromCore(ev)) return true;
      if (deps.readonly()) return false;
      const id = fromSvarId(ev.id);
      const delegate = deps.callbacks().onDeleteTask;
      if (delegate) delegate(id);
      else commit(deps, { type: 'delete-task', id });
      return false;
    },
    { tag },
  );
}
