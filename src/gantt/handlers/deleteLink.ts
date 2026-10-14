// `delete-link` (seleccionar una flecha y borrarla): borrado lógico de /core. Borrar una dependencia no mueve
// ninguna tarea (la cascada solo empuja hacia adelante).
import type { IApi } from '@svar-ui/react-gantt';
import { fromSvarId } from '../mapping';
import { commit, type HandlerDeps, isFromCore } from './context';

export function registerDeleteLink(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'delete-link',
    (ev) => {
      if (isFromCore(ev)) return true;
      if (deps.readonly()) return false;
      commit(deps, { type: 'delete-link', id: fromSvarId(ev.id) });
      return false;
    },
    { tag },
  );
}
