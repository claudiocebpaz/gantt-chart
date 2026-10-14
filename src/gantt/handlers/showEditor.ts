// `show-editor` (doble clic en una barra o una fila): el editor de SVAR no se usa. Se avisa a la pantalla, que abre
// su propio TaskDrawer (Fase 6b), y se bloquea para que SVAR no marque una tarea activa.
import type { IApi } from '@svar-ui/react-gantt';
import { fromSvarId } from '../mapping';
import { type HandlerDeps, isFromCore } from './context';

export function registerShowEditor(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'show-editor',
    (ev) => {
      if (!isFromCore(ev) && ev.id !== undefined && ev.id !== null) deps.callbacks().onOpenTask?.(fromSvarId(ev.id));
      return false;
    },
    { tag },
  );
}
