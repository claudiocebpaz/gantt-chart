// Arnés de los tests de contrato del Gantt: un store del proyecto real (`createProjectStore`) sobre el transport en
// memoria de los tests del sync engine, y el `GanttView` real montado en Chromium con SVAR. Sin PocketBase.
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import type { IApi, ITask } from '@svar-ui/react-gantt';
import { expect } from 'vitest';
import type { Link, Task } from '@core/domain';
import { GanttView, type GanttViewProps, type ProjectStore } from '@/gantt';
import { projectView } from '@/gantt/bridge';
import { fromSvarDate } from '@/gantt/mapping';
import { useNotifications } from '@/store/notifications';
import { createProjectStore } from '@/store/project';
import { AppProviders } from '@/ui';
import { FakeServer, FakeTransport, Notifications } from '../core/sync/fakes';
import { link, milestone, PROJECT, summary, task, USER } from '../core/helpers';

export { link, milestone, summary, task };
export { PROJECT, USER };

/**
 * Proyecto de prueba (septiembre de 2026: el 6 no tiene medianoche en Santiago).
 *
 * F (fase) 01–08 ── A 01–04 → B 04–08 → C 08–10 · M (hito) 11 · D 14–16
 */
export function standardProject(): { tasks: Task[]; links: Link[] } {
  return {
    tasks: [
      summary('F', '2026-09-01', '2026-09-08', { text: 'Fase', sort: 0 }),
      task('A', '2026-09-01', '2026-09-04', { text: 'Diseño', parent: 'F', sort: 0 }),
      task('B', '2026-09-04', '2026-09-08', { text: 'Desarrollo', parent: 'F', sort: 1 }),
      task('C', '2026-09-08', '2026-09-10', { text: 'Pruebas', sort: 1 }),
      milestone('M', '2026-09-11', { text: 'Entrega', sort: 2 }),
      task('D', '2026-09-14', '2026-09-16', { text: 'Soporte', sort: 3 }),
    ],
    links: [link('A', 'B'), link('B', 'C')],
  };
}

export interface Harness {
  server: FakeServer;
  transport: FakeTransport;
  store: ProjectStore;
  /** Avisos del sync engine (errores de guardado). Los del adapter van a `useNotifications`. */
  engineNotifications: Notifications;
}

/** Un store de proyecto con transport falso, todavía sin abrir. */
export function createProject(tasks: Task[], links: Link[] = []): Harness {
  const server = new FakeServer(tasks, links);
  const transport = new FakeTransport(server);
  const engineNotifications = new Notifications();
  let next = 0;
  const store = createProjectStore({
    transport,
    notify: engineNotifications.notify,
    newId: () => `id${String(++next).padStart(13, '0')}`,
  });
  return { server, transport, store, engineNotifications };
}

/** Abre un proyecto con estas tareas y links en un store con transport falso. */
export async function openProject(tasks: Task[], links: Link[] = []): Promise<Harness> {
  const harness = createProject(tasks, links);
  await harness.store.getState().open(PROJECT, USER);
  useNotifications.getState().clear();
  return harness;
}

export interface Mounted {
  api: IApi;
  container: HTMLElement;
  /** Re-renderiza con otras props (mismo store). */
  update(props: Partial<GanttViewProps>): void;
  unmount(): void;
  /** Cuántas veces cambió la api (re-montajes del Gantt). */
  apis: (IApi | null)[];
}

/** Monta el GanttView real (tema claro, 1200×600) y espera a que SVAR entregue la api. */
export async function mountGantt(store: ProjectStore, props: Partial<GanttViewProps> = {}): Promise<Mounted> {
  const apis: (IApi | null)[] = [];
  const onApi = (api: IApi | null) => apis.push(api);
  const view = (p: Partial<GanttViewProps>) => (
    <AppProviders forceTheme="light">
      <div style={{ height: 600, width: 1200 }}>
        <GanttView zoom="day" store={store} onApi={onApi} {...props} {...p} />
      </div>
    </AppProviders>
  );
  let current: Partial<GanttViewProps> = {};
  const utils = render(view(current));
  await waitFor(() => expect(apis.at(-1)).toBeTruthy());
  await settle();
  await layoutSettled();
  return {
    get api() {
      const api = apis.at(-1);
      if (!api) throw new Error('El Gantt no está montado');
      return api;
    },
    container: utils.container,
    update(p) {
      current = { ...current, ...p };
      utils.rerender(view(current));
    },
    unmount: utils.unmount,
    apis,
  };
}

/** Deja correr los timers de SVAR (setStateAsync usa setTimeout) y las promesas pendientes. */
export async function settle(ms = 30): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/**
 * Espera dos cuadros: el layout quedó medido y los `ResizeObserver` de SVAR ya avisaron (y React aplicó lo que
 * cambiaron). Hace falta antes de arrastrar: SVAR descarta un arrastre que deja la barra más allá del ancho del
 * timeline que midió con un `ResizeObserver`, y al montar ese ancho arranca chico (el de las tareas) y recién en el
 * cuadro siguiente pasa al del contenedor. Con la máquina cargada, `settle()` (un `setTimeout`) puede terminar antes
 * de ese cuadro y el arrastre se ignoraba sin error (el test "fases anidadas" fallaba de vez en cuando).
 */
export async function layoutSettled(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/** Fechas que muestra SVAR para una tarea, en "YYYY-MM-DD" (`end` exclusivo; en un hito, igual a `start`). */
export function svarDates(api: IApi, id: string): { start: string; end: string } {
  const t = api.getTask(id);
  if (!t) throw new Error(`SVAR no tiene la tarea ${id}`);
  const start = fromSvarDate(t.start as Date);
  return { start, end: t.end instanceof Date ? fromSvarDate(t.end) : start };
}

/** Fechas de una tarea en el store. */
export function storeDates(store: ProjectStore, id: string): { start: string; end: string } {
  const t = store.getState().state.tasks.get(id);
  if (!t) throw new Error(`El store no tiene la tarea ${id}`);
  return { start: t.start, end: t.end };
}

/** Ids de las tareas que muestra SVAR, en el orden del árbol (todas, abiertas o no). */
export function svarOrder(api: IApi): string[] {
  const out: string[] = [];
  const walk = (parent: string | number) => {
    const node = api.getState().tasks.byId(parent) as ITask | undefined;
    for (const child of node?.data ?? []) {
      out.push(String(child.id));
      walk(child.id as string);
    }
  };
  walk(0);
  return out;
}

/** Padre de una tarea en SVAR (`null` en la raíz). */
export function svarParent(api: IApi, id: string): string | null {
  const parent = api.getTask(id)?.parent;
  return parent === 0 || parent === undefined || parent === null ? null : String(parent);
}

/** Ids de los links que muestra SVAR. */
export function svarLinks(api: IApi): string[] {
  const ids: string[] = [];
  api.getState().links.forEach((l) => ids.push(String(l.id)));
  return ids.sort();
}

/** La barra de una tarea en el timeline. */
export function bar(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`.wx-bar[data-id=":${id}"]`);
  if (!el) throw new Error(`No hay barra para ${id}`);
  return el;
}

/**
 * Arrastra una barra `dx` píxeles como el usuario: mousedown sobre la barra (en el medio, o sobre el borde de
 * inicio o de fin para redimensionar), mousemove y mouseup en la ventana.
 */
export async function dragBar(id: string, dx: number, grip: 'move' | 'start' | 'end' = 'move'): Promise<void> {
  await layoutSettled();
  const el = bar(id);
  const rect = el.getBoundingClientRect();
  const x = grip === 'start' ? rect.left + 2 : grip === 'end' ? rect.right - 2 : rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  act(() => {
    fireEvent.mouseDown(el, { clientX: x, clientY: y, button: 0 });
  });
  act(() => {
    fireEvent.mouseMove(el, { clientX: x + dx, clientY: y });
  });
  act(() => {
    fireEvent.mouseMove(el, { clientX: x + dx, clientY: y });
  });
  act(() => {
    fireEvent.mouseUp(window, { clientX: x + dx, clientY: y });
  });
  await settle();
}

/** Arrastra el marcador de avance de una barra `dx` píxeles. */
export async function dragProgress(id: string, dx: number, steps = 3): Promise<void> {
  await layoutSettled();
  const el = bar(id);
  const marker = el.querySelector<HTMLElement>('.wx-progress-marker');
  if (!marker) throw new Error(`La barra ${id} no tiene marcador de avance`);
  const rect = marker.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  act(() => {
    fireEvent.mouseDown(marker, { clientX: x, clientY: y, button: 0 });
  });
  for (let i = 1; i <= steps; i++) {
    act(() => {
      fireEvent.mouseMove(el, { clientX: x + (dx * i) / steps, clientY: y });
    });
  }
  act(() => {
    fireEvent.mouseUp(window, { clientX: x + dx, clientY: y });
  });
  await settle();
}

/** La fila de una tarea en la grilla del Gantt. */
export function row(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`.wx-table-container .wx-row[data-id=":${id}"]`);
  if (!el) throw new Error(`No hay fila para ${id}`);
  return el;
}

/** Arrastra una fila de la grilla hasta quedar debajo de otra (el reorder de SVAR usa elementFromPoint). */
export async function dragRowBelow(id: string, targetId: string): Promise<void> {
  await layoutSettled();
  const source = row(id);
  const sourceRect = source.getBoundingClientRect();
  const targetRect = row(targetId).getBoundingClientRect();
  const x = sourceRect.left + 20;
  const targetY = targetRect.top + targetRect.height / 2;
  act(() => {
    fireEvent.mouseDown(source, { clientX: x, clientY: sourceRect.top + sourceRect.height / 2, button: 0 });
  });
  const direction = targetY < sourceRect.top ? -1 : 1;
  for (const y of [sourceRect.top + sourceRect.height / 2 + direction * 10, targetY + 2, targetY + 4, targetY + 6]) {
    act(() => {
      fireEvent.mouseMove(source, { clientX: x, clientY: y });
    });
  }
  act(() => {
    fireEvent.mouseUp(window, { clientX: x, clientY: targetY + 6 });
  });
  await settle();
}

export async function click(el: Element, init: MouseEventInit = {}): Promise<void> {
  act(() => {
    fireEvent.click(el, init);
  });
  await settle();
}

/** Tecla con el foco dentro del Gantt (los atajos de SVAR escuchan en el documento). */
export async function pressKey(key: string, code: string, init: KeyboardEventInit = {}): Promise<void> {
  const layout = document.querySelector<HTMLElement>('.wx-gantt .wx-layout');
  if (!layout) throw new Error('No está el layout del Gantt');
  layout.focus();
  act(() => {
    fireEvent.keyDown(layout, { key, code, ...init });
  });
  await settle();
}

/**
 * El invariante del adapter: SVAR muestra exactamente las tareas visibles y los links activos del dominio, en el
 * mismo árbol y orden, con las mismas fechas (también las fases: las que deriva SVAR coinciden con las de /core).
 */
export function expectInSync(api: IApi, store: ProjectStore): void {
  const state = store.getState().state;
  const view = projectView(state);
  expect(svarOrder(api)).toEqual(view.order.map((t) => t.id));
  for (const t of view.order) {
    const svar = api.getTask(t.id);
    expect({ id: t.id, ...svarDates(api, t.id) }).toEqual({ id: t.id, start: t.start, end: t.type === 'milestone' ? t.start : t.end });
    expect({ id: t.id, parent: svarParent(api, t.id) }).toEqual({ id: t.id, parent: view.parentOf.get(t.id) ?? null });
    expect({ id: t.id, text: svar.text, type: svar.type, progress: svar.progress, assignee: (svar.assignee as string | null | undefined) ?? null }).toEqual({
      id: t.id,
      text: t.text,
      type: t.type,
      progress: t.progress,
      assignee: t.assignee,
    });
  }
  const active = [...state.links.values()]
    .filter((l) => !l.deleted && view.parentOf.has(l.source) && view.parentOf.has(l.target))
    .map((l) => l.id)
    .sort();
  expect(svarLinks(api)).toEqual(active);
}

/** Registra lo que SVAR emite para una acción, antes que los handlers del adapter (el último intercept corre primero). */
export function spyAction<T = Record<string, unknown>>(api: IApi, action: string): T[] {
  const calls: T[] = [];
  api.intercept(action, (ev: T) => {
    calls.push(snapshotPayload(ev));
    return true;
  });
  return calls;
}

function snapshotPayload<T>(ev: T): T {
  const copy = (value: unknown): unknown => {
    if (value instanceof Date) return new Date(value.getTime());
    if (Array.isArray(value)) return value.map(copy);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'data').map(([k, v]) => [k, copy(v)]));
    }
    return value;
  };
  return copy(ev) as T;
}

export function notificationTexts(): string[] {
  return useNotifications.getState().items.map((n) => n.text);
}
