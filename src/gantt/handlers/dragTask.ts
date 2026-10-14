// `drag-task`: mientras se arrastra o redimensiona una barra, SVAR solo mueve la barra en pantalla (`$x`/`$w`);
// al soltar manda un `update-task` con `diff`. Si /core rechaza ese cambio, la barra tiene que volver a donde estaba:
// acá se guarda la geometría que tenía al empezar y se restaura con el mismo `drag-task {inProgress: false}` que usa
// SVAR cuando se suelta sin mover (también reacomoda las hijas de una fase).
import type { IApi } from '@svar-ui/react-gantt';
import { FROM_CORE, fromSvarId } from '../mapping';
import { isFromCore } from './context';

interface Geometry {
  left: number;
  width: number;
}

export class DragGeometry {
  private readonly started = new Map<string, Geometry>();
  private readonly api: IApi;

  constructor(api: IApi) {
    this.api = api;
  }

  /** Vuelve la barra a la geometría que tenía antes del arrastre (si se registró). */
  restore(id: string): void {
    const geometry = this.started.get(id);
    this.started.delete(id);
    if (!geometry) return;
    void this.api.exec('drag-task', { id, left: geometry.left, width: geometry.width, inProgress: false, [FROM_CORE]: true });
  }

  clear(id: string): void {
    this.started.delete(id);
  }

  register(tag: symbol): void {
    this.api.intercept(
      'drag-task',
      (ev) => {
        if (isFromCore(ev)) return true;
        const id = fromSvarId(ev.id);
        const horizontal = ev.left !== undefined || ev.width !== undefined;
        if (ev.inProgress && horizontal && !this.started.has(id)) {
          const task = this.api.getTask(ev.id);
          if (typeof task?.$x === 'number' && typeof task.$w === 'number') this.started.set(id, { left: task.$x, width: task.$w });
        }
        if (ev.inProgress === false) this.started.delete(id);
        return true;
      },
      { tag },
    );
  }
}
