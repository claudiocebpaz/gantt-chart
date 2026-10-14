// `update-task`: arrastrar o redimensionar una barra, el avance y la edición de fechas o texto → `propagate` de /core
// (acción `update-task`). La cascada y las fases las calcula /core; SVAR solo muestra el resultado.
//
// Pasan sin persistir:
// - lo que re-emite el adapter (`__fromCore`);
// - los `update-task` internos de SVAR (traen `eventSource`: derivar una fase, mover sus hijas, normalizar un alta);
// - el arrastre del avance en curso (`inProgress: true`): se persiste solo el final.
import type { IApi } from '@svar-ui/react-gantt';
import { dragModeOf, dragPatch, fromSvarId, fromSvarTask } from '../mapping';
import { commit, type HandlerDeps, isFromCore } from './context';
import type { DragGeometry } from './dragTask';

export function registerUpdateTask(api: IApi, deps: HandlerDeps, drags: DragGeometry, tag: symbol): void {
  api.intercept(
    'update-task',
    (ev) => {
      if (isFromCore(ev) || ev.eventSource || ev.inProgress === true) return true;
      const id = fromSvarId(ev.id);
      const mode = ev.diff ? dragModeOf(ev.task) : null;
      const restore = () => {
        if (mode) drags.restore(id);
        deps.bridge.restoreTask(id);
      };

      const domain = deps.state().tasks.get(id);
      if (!domain || domain.deleted || deps.readonly()) {
        restore();
        return false;
      }
      const fields = mode && ev.diff ? dragPatch(mode, ev.diff, domain) : fromSvarTask(ev.task, domain);
      if (Object.keys(fields).length === 0) {
        restore();
        return false;
      }
      const result = commit(deps, { type: 'update-task', id, fields });
      if (result.ok) drags.clear(id);
      else restore();
      return false;
    },
    { tag },
  );
}
