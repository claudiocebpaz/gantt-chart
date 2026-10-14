// `add-link` (unir el final de una barra con el inicio de otra): `create-link` de /core, que rechaza ciclos (también
// los que pasan por fases), links con una fase ancestro y duplicados. El id del link es el del dominio, nunca el
// temporal de SVAR. En v1 solo hay dependencias fin → inicio (`e2s`): otros tipos son v2 y se rechazan con aviso.
import type { IApi } from '@svar-ui/react-gantt';
import { fromSvarId } from '../mapping';
import { commit, type HandlerDeps, isFromCore } from './context';

export const ONLY_FINISH_TO_START =
  'Por ahora las dependencias son de fin a inicio: uní el final de una tarea con el inicio de la otra.';

export function registerAddLink(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'add-link',
    (ev) => {
      if (isFromCore(ev)) return true;
      if (deps.readonly()) return false;
      const { source, target, type } = ev.link ?? {};
      if (source === undefined || source === null || target === undefined || target === null) return false;
      if (type !== undefined && type !== 'e2s') {
        deps.notify({ kind: 'warning', text: ONLY_FINISH_TO_START });
        return false;
      }
      commit(deps, { type: 'create-link', source: fromSvarId(source), target: fromSvarId(target) });
      return false;
    },
    { tag },
  );
}
