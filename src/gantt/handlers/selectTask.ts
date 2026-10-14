// `select-task`: la selección es una sola tarea (el search param `task` de la URL). Se normaliza a selección simple
// (sin Ctrl/Shift) y, una vez aplicada, se avisa a la pantalla. Lo que selecciona el adapter porque la URL cambió
// (`__fromCore`) no se avisa: la pantalla ya lo sabe.
import type { IApi } from '@svar-ui/react-gantt';
import { fromSvarId } from '../mapping';
import { type HandlerDeps, isFromCore } from './context';

export function registerSelectTask(api: IApi, deps: HandlerDeps, tag: symbol): void {
  api.intercept(
    'select-task',
    (ev) => {
      if (isFromCore(ev)) return true;
      ev.toggle = false;
      ev.range = false;
      return true;
    },
    { tag },
  );

  api.on(
    'select-task',
    (ev) => {
      if (isFromCore(ev) || ev.id === undefined || ev.id === null) return;
      deps.callbacks().onSelectTask?.(fromSvarId(ev.id));
    },
    { tag },
  );
}
