// Cambios que NO vienen del adapter: otros usuarios (`remote`), un guardado que falló (`rollback`), la recarga tras
// un conflicto (`reload`), la toolbar o el TaskDrawer (`local`, dispatch directo al store) y una carga (`load`).
// El GanttView los lleva a SVAR con `__fromCore`; lo que los handlers ya re-emitieron no se repite.
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Link, Task } from '@core/domain';
import { PROJECT, USER } from '../core/helpers';
import {
  createProject,
  dragBar,
  expectInSync,
  link,
  mountGantt,
  openProject,
  settle,
  spyAction,
  standardProject,
  storeDates,
  svarDates,
  svarLinks,
  svarOrder,
  svarParent,
  task,
} from './harness';

async function standard() {
  const { tasks, links } = standardProject();
  const h = await openProject(tasks, links);
  const g = await mountGantt(h.store);
  return { ...h, g };
}

function current(h: { store: { getState(): { state: { tasks: ReadonlyMap<string, Task> } } } }, id: string): Task {
  const t = h.store.getState().state.tasks.get(id);
  if (!t) throw new Error(id);
  return t;
}

describe('remote: cambios de otros usuarios por realtime', () => {
  it('una tarea movida por otro se ve movida, sin guardar nada', async () => {
    const h = await standard();
    const moved = { ...current(h, 'C'), start: '2026-09-09', end: '2026-09-11', version: 2 };

    await act(async () => {
      h.server.write(moved);
      h.transport.emitTask('update', moved);
    });
    await settle();

    expect(svarDates(h.g.api, 'C')).toEqual({ start: '2026-09-09', end: '2026-09-11' });
    expect(h.store.getState().lastChange?.origin).toBe('remote');
    expect(h.transport.commits).toHaveLength(0);
    expectInSync(h.g.api, h.store);
  });

  it('una tarea y un link nuevos de otro aparecen en su lugar del árbol', async () => {
    const h = await standard();
    // El changeset del otro usuario: la tarea, el link y la fase recalculada (eventos sueltos, en cualquier orden).
    const created = task('E', '2026-09-08', '2026-09-09', { text: 'Ajustes', parent: 'F', sort: 2, version: 0 });
    const newLink: Link = { ...link('B', 'E'), version: 0 };
    const phase = { ...current(h, 'F'), end: '2026-09-09', version: 2 };

    await act(async () => {
      h.transport.emitLink('create', newLink); // llega antes que su tarea: todavía no se puede dibujar
      h.transport.emitTask('update', phase);
      h.transport.emitTask('create', created);
    });
    await settle();

    expect(svarOrder(h.g.api)).toEqual(['F', 'A', 'B', 'E', 'C', 'M', 'D']);
    expect(svarParent(h.g.api, 'E')).toBe('F');
    expect(svarLinks(h.g.api)).toContain('B>E');
    expect(svarDates(h.g.api, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-09' });
    expectInSync(h.g.api, h.store);
  });

  it('un borrado lógico de otro saca la tarea y sus links', async () => {
    const h = await standard();
    const b = { ...current(h, 'B'), deleted: true, version: 2 };
    const ab = { ...link('A', 'B'), deleted: true, version: 2 };
    const bc = { ...link('B', 'C'), deleted: true, version: 2 };
    const phase = { ...current(h, 'F'), end: '2026-09-04', version: 2 };

    await act(async () => {
      h.transport.emitLink('update', ab);
      h.transport.emitTask('update', b);
      h.transport.emitTask('update', phase);
      h.transport.emitLink('update', bc);
    });
    await settle();

    expect(svarOrder(h.g.api)).toEqual(['F', 'A', 'C', 'M', 'D']);
    expect(svarLinks(h.g.api)).toEqual([]);
    expectInSync(h.g.api, h.store);
  });

  it('eventos de un mismo cambio en cualquier orden: una hija restaurada antes que su fase termina adentro', async () => {
    const h = await openProject([
      task('F', '2026-09-01', '2026-09-04', { type: 'summary', deleted: true, sort: 0 }),
      task('A', '2026-09-01', '2026-09-04', { parent: 'F', deleted: true, sort: 0 }),
      task('C', '2026-09-08', '2026-09-10', { sort: 1 }),
    ]);
    const g = await mountGantt(h.store);
    expect(svarOrder(g.api)).toEqual(['C']);

    await act(async () => {
      h.transport.emitTask('update', { ...current(h, 'A'), deleted: false, version: 2 });
    });
    await settle();
    expect(svarParent(g.api, 'A')).toBeNull(); // su fase todavía está borrada: va a la raíz
    expectInSync(g.api, h.store);

    await act(async () => {
      h.transport.emitTask('update', { ...current(h, 'F'), deleted: false, version: 2 });
    });
    await settle();
    expect(svarOrder(g.api)).toEqual(['F', 'A', 'C']);
    expect(svarParent(g.api, 'A')).toBe('F');
    expectInSync(g.api, h.store);
  });

  it('el evento de una fase movida que llega antes que los de sus hijas no las corre por su cuenta', async () => {
    const h = await standard();
    const f = { ...current(h, 'F'), start: '2026-09-03', end: '2026-09-10', version: 2 };
    const a = { ...current(h, 'A'), start: '2026-09-03', end: '2026-09-06', version: 2 };
    const b = { ...current(h, 'B'), start: '2026-09-06', end: '2026-09-10', version: 2 };

    await act(async () => {
      h.transport.emitTask('update', f);
    });
    await settle();
    // Las hijas siguen donde estaban (SVAR no aplicó un corrimiento de la fase).
    expect(svarDates(h.g.api, 'A')).toEqual({ start: '2026-09-01', end: '2026-09-04' });
    expect(svarDates(h.g.api, 'B')).toEqual({ start: '2026-09-04', end: '2026-09-08' });

    await act(async () => {
      h.transport.emitTask('update', b);
      h.transport.emitTask('update', a);
    });
    await settle();
    expectInSync(h.g.api, h.store);
  });
});

describe('rollback y reload: un guardado que falla', () => {
  it('rollback: SVAR muestra lo optimista y, cuando el servidor lo rechaza, vuelve a lo anterior', async () => {
    const h = await standard();
    h.transport.mode = 'manual';

    await dragBar('A', 80);
    expect(svarDates(h.g.api, 'A')).toEqual({ start: '2026-09-03', end: '2026-09-06' });
    expect(svarDates(h.g.api, 'C')).toEqual({ start: '2026-09-10', end: '2026-09-12' });

    await act(async () => {
      h.transport.settle({ code: 'unknown', message: 'boom', status: 500 });
    });
    await settle();

    expect(h.store.getState().lastChange?.origin).toBe('rollback');
    expect(svarDates(h.g.api, 'A')).toEqual({ start: '2026-09-01', end: '2026-09-04' });
    expect(svarDates(h.g.api, 'C')).toEqual({ start: '2026-09-08', end: '2026-09-10' });
    expect(h.engineNotifications.items).toHaveLength(1);
    expectInSync(h.g.api, h.store);
  });

  it('reload: tras un conflicto de versión, SVAR muestra la versión del servidor', async () => {
    const h = await standard();
    h.transport.mode = 'manual';
    await dragBar('D', 40);
    expect(svarDates(h.g.api, 'D')).toEqual({ start: '2026-09-15', end: '2026-09-17' });

    // Otro usuario guardó antes.
    h.server.write({ ...current(h, 'D'), start: '2026-09-21', end: '2026-09-23', version: 7 });
    await act(async () => {
      h.transport.settle({ code: 'version-conflict', message: 'not found', status: 404, index: 0 });
    });
    await settle();

    expect(h.store.getState().lastChange?.origin).toBe('reload');
    expect(svarDates(h.g.api, 'D')).toEqual({ start: '2026-09-21', end: '2026-09-23' });
    expectInSync(h.g.api, h.store);
  });
});

describe('local: acciones de la toolbar o del TaskDrawer (dispatch directo al store)', () => {
  it('cambiar fechas, crear, reparentar, vincular y borrar se ven en SVAR', async () => {
    const h = await standard();
    const dispatch = async (action: Parameters<ReturnType<typeof h.store.getState>['dispatch']>[0]) => {
      await act(async () => {
        const result = h.store.getState().dispatch(action);
        expect(result.ok).toBe(true);
      });
      await settle();
    };

    await dispatch({ type: 'update-task', id: 'D', fields: { start: '2026-09-15', text: 'Soporte 2' } });
    expect(svarDates(h.g.api, 'D')).toEqual({ start: '2026-09-15', end: '2026-09-17' });
    expect(h.g.api.getTask('D').text).toBe('Soporte 2');

    await dispatch({ type: 'create-task', task: { project: PROJECT, text: 'Hito final', start: '2026-09-20', type: 'milestone' } });
    expectInSync(h.g.api, h.store);

    await dispatch({ type: 'update-task', id: 'C', fields: { parent: 'F' } });
    expect(svarParent(h.g.api, 'C')).toBe('F');
    expect(svarDates(h.g.api, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-10' });
    expectInSync(h.g.api, h.store);

    await dispatch({ type: 'create-link', source: 'M', target: 'D' });
    expectInSync(h.g.api, h.store);

    await dispatch({ type: 'delete-task', id: 'F' });
    expect(svarOrder(h.g.api)).not.toContain('F');
    expectInSync(h.g.api, h.store);
  });

  it('lo que los handlers ya re-emitieron no se repite (cada tarea una sola vez por acción)', async () => {
    const h = await standard();
    const calls = spyAction<{ id: string; __fromCore?: boolean }>(h.g.api, 'update-task');

    await dragBar('A', 80);

    const ids = calls.filter((c) => c.__fromCore).map((c) => c.id);
    expect(ids.sort()).toEqual(['A', 'B', 'C']); // F es fase con hijas: la deriva SVAR
    expectInSync(h.g.api, h.store);
  });
});

describe('load: una carga re-inicializa SVAR con un snapshot nuevo', () => {
  it('al reconectar, lo que cambió mientras tanto se ve (sin re-montar y conservando la apertura de las fases)', async () => {
    const h = await standard();
    await act(async () => {
      await h.g.api.exec('open-task', { id: 'F', mode: false });
    });
    await settle();
    const apis = h.g.apis.length;

    // Mientras no había conexión: otro movió C y creó E.
    h.server.write({ ...current(h, 'C'), start: '2026-09-12', end: '2026-09-14', version: 3 });
    h.server.write(task('E', '2026-09-20', '2026-09-21', { text: 'Nueva', sort: 9, version: 0 }));
    await act(async () => {
      h.transport.handlers?.reconnect?.();
    });
    await settle();

    expect(h.store.getState().lastChange?.origin).toBe('load');
    expect(h.g.apis.length).toBe(apis);
    expect(svarDates(h.g.api, 'C')).toEqual({ start: '2026-09-12', end: '2026-09-14' });
    expect(svarOrder(h.g.api)).toContain('E');
    expect(h.g.api.getTask('F').open).toBe(false);
    expectInSync(h.g.api, h.store);

    // Y sigue funcionando después de la re-inicialización.
    await dragBar('D', 40);
    expect(storeDates(h.store, 'D')).toEqual({ start: '2026-09-15', end: '2026-09-17' });
    expectInSync(h.g.api, h.store);
  });

  it('montado antes de abrir el proyecto: la carga inicial llena el Gantt', async () => {
    const { tasks, links } = standardProject();
    const h = createProject(tasks, links);
    const g = await mountGantt(h.store);
    expect(svarOrder(g.api)).toEqual([]);

    await act(async () => {
      await h.store.getState().open(PROJECT, USER);
    });
    await settle();

    expect(svarOrder(g.api)).toEqual(['F', 'A', 'B', 'C', 'M', 'D']);
    expectInSync(g.api, h.store);
  });
});
