// Contrato de cada acción que intercepta el adapter, con el payload real que emite SVAR React Gantt 2.8.1 (MIT)
// ante la interacción del usuario (eventos de mouse y teclado sobre el DOM real, en Chromium). Después de cada
// acción, SVAR muestra exactamente lo que decidió /core (`expectInSync`).
import { act, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fromSvarDate, toSvarDate } from '@/gantt/mapping';
import { ONLY_FINISH_TO_START } from '@/gantt/handlers/addLink';
import {
  bar,
  click,
  dragBar,
  dragProgress,
  dragRowBelow,
  expectInSync,
  link,
  mountGantt,
  notificationTexts,
  openProject,
  pressKey,
  settle,
  spyAction,
  standardProject,
  storeDates,
  summary,
  svarDates,
  svarLinks,
  svarOrder,
  task,
} from './harness';

interface UpdatePayload {
  id: string;
  diff?: number;
  inProgress?: boolean;
  eventSource?: string;
  __fromCore?: boolean;
  task: { start?: Date; end?: Date; progress?: number };
}

async function standard(props: Parameters<typeof mountGantt>[1] = {}) {
  const { tasks, links } = standardProject();
  const h = await openProject(tasks, links);
  const g = await mountGantt(h.store, props);
  expectInSync(g.api, h.store);
  return { ...h, g };
}

/** Lo que mandó el usuario (sin re-emisiones del adapter ni internos de SVAR). */
function userCalls<T extends { __fromCore?: boolean; eventSource?: string }>(calls: T[]): T[] {
  return calls.filter((c) => !c.__fromCore && !c.eventSource);
}

describe('update-task: arrastrar y redimensionar barras', () => {
  it('mover una barra: un solo update-task con diff y las fechas previas → /core propaga la cascada', async () => {
    const { g, store, transport } = await standard();
    const calls = spyAction<UpdatePayload>(g.api, 'update-task');

    await dragBar('A', 80); // 2 celdas de 40 px = 2 días

    const user = userCalls(calls);
    expect(user).toHaveLength(1);
    expect(user[0]?.diff).toBe(2);
    expect(user[0]?.inProgress).toBeUndefined();
    expect(fromSvarDate(user[0]!.task.start!)).toBe('2026-09-01');
    expect(fromSvarDate(user[0]!.task.end!)).toBe('2026-09-04');

    expect(storeDates(store, 'A')).toEqual({ start: '2026-09-03', end: '2026-09-06' });
    expect(storeDates(store, 'B')).toEqual({ start: '2026-09-06', end: '2026-09-10' });
    expect(storeDates(store, 'C')).toEqual({ start: '2026-09-10', end: '2026-09-12' });
    expect(storeDates(store, 'F')).toEqual({ start: '2026-09-03', end: '2026-09-10' });
    expect(transport.commits).toHaveLength(1);
    expect(transport.commits[0]?.changeset.summary).toBe("Movió «Diseño» +2 días (afectó 3 tareas)");
    expectInSync(g.api, store);
  });

  it('redimensionar el fin: SVAR manda solo end; /core alarga la tarea', async () => {
    const { g, store } = await standard();
    const calls = spyAction<UpdatePayload>(g.api, 'update-task');

    await dragBar('D', 80, 'end');

    const user = userCalls(calls);
    expect(user).toHaveLength(1);
    expect(user[0]?.diff).toBe(2);
    expect(Object.keys(user[0]!.task)).toEqual(['end']);
    expect(storeDates(store, 'D')).toEqual({ start: '2026-09-14', end: '2026-09-18' });
    expectInSync(g.api, store);
  });

  it('redimensionar el inicio: SVAR manda solo start; /core cambia la duración y conserva el fin', async () => {
    const { g, store } = await standard();
    const calls = spyAction<UpdatePayload>(g.api, 'update-task');

    await dragBar('D', -40, 'start');

    const user = userCalls(calls);
    expect(user).toHaveLength(1);
    expect(user[0]?.diff).toBe(-1);
    expect(Object.keys(user[0]!.task)).toEqual(['start']);
    expect(storeDates(store, 'D')).toEqual({ start: '2026-09-13', end: '2026-09-16' });
    expectInSync(g.api, store);
  });

  it('soltar antes de que termine la predecesora: /core no lo acepta y la barra vuelve a su lugar', async () => {
    const { g, store, transport } = await standard();
    const before = bar('B').getBoundingClientRect();

    await dragBar('B', -80);

    expect(transport.commits).toHaveLength(0);
    expect(storeDates(store, 'B')).toEqual({ start: '2026-09-04', end: '2026-09-08' });
    expect(notificationTexts()).toEqual([]); // no-changes no es un error
    await settle();
    const after = bar('B').getBoundingClientRect();
    expect(after.left).toBeCloseTo(before.left, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    expectInSync(g.api, store);
  });

  it('una fase se arrastra como bloque: /core mueve las hijas y empuja a las sucesoras', async () => {
    const { g, store } = await standard();

    await dragBar('F', 40);

    expect(storeDates(store, 'A')).toEqual({ start: '2026-09-02', end: '2026-09-05' });
    expect(storeDates(store, 'B')).toEqual({ start: '2026-09-05', end: '2026-09-09' });
    expect(storeDates(store, 'C')).toEqual({ start: '2026-09-09', end: '2026-09-11' });
    expect(storeDates(store, 'F')).toEqual({ start: '2026-09-02', end: '2026-09-09' });
    expectInSync(g.api, store);
  });

  it('SVAR 2.8.1 (MIT) no ofrece redimensionar una fase: arrastrar su borde la mueve entera', async () => {
    const { g, store } = await standard();
    const calls = spyAction<UpdatePayload>(g.api, 'update-task');

    await dragBar('F', 40, 'start');

    const user = userCalls(calls);
    expect(user).toHaveLength(1);
    expect(Object.keys(user[0]!.task).sort()).toEqual(['end', 'start']);
    expect(storeDates(store, 'F')).toEqual({ start: '2026-09-02', end: '2026-09-09' });
    expectInSync(g.api, store);
  });

  it.each([
    ['inicio', 'start', '2026-08-31', -1],
    ['fin', 'end', '2026-09-09', 1],
  ] as const)(
    'redimensionar el %s de una fase con hijas (payload de resize): /core lo rechaza con aviso y la barra vuelve',
    async (_, edge, date, diff) => {
      const { g, store, transport } = await standard();
      const before = bar('F').getBoundingClientRect();

      // El payload que manda SVAR al soltar un borde: `diff` y solo la fecha del borde arrastrado.
      await act(async () => {
        await g.api.exec('update-task', { id: 'F', task: { [edge]: toSvarDate(date) }, diff });
      });
      await settle();

      expect(transport.commits).toHaveLength(0);
      expect(storeDates(store, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-08' });
      expect(storeDates(store, 'A')).toEqual({ start: '2026-09-01', end: '2026-09-04' });
      expect(notificationTexts()).toEqual([
        'Las fechas de «Fase» se calculan a partir de sus tareas: mové la fase o sus tareas.',
      ]);
      const after = bar('F').getBoundingClientRect();
      expect(after.left).toBeCloseTo(before.left, 0);
      expect(after.width).toBeCloseTo(before.width, 0);
      expectInSync(g.api, store);
    },
  );

  it('un hito se mueve', async () => {
    const { g, store } = await standard();

    await dragBar('M', 40);

    expect(storeDates(store, 'M')).toEqual({ start: '2026-09-12', end: '2026-09-12' });
    expectInSync(g.api, store);
  });
});

describe('update-task: avance', () => {
  it('el arrastre en curso (inProgress: true) no se persiste; el final sí, una vez', async () => {
    const { g, store, transport } = await standard();
    const commitsDuringDrag: number[] = [];
    g.api.intercept('update-task', (ev) => {
      if (ev.inProgress === true) commitsDuringDrag.push(transport.commits.length);
      return true;
    });
    const calls = spyAction<UpdatePayload>(g.api, 'update-task');

    await dragProgress('D', 40, 4);

    const user = userCalls(calls);
    const moving = user.filter((c) => c.inProgress === true);
    const final = user.filter((c) => c.inProgress === false);
    expect(moving.length).toBeGreaterThanOrEqual(3);
    expect(commitsDuringDrag.every((n) => n === 0)).toBe(true);
    expect(final).toHaveLength(1);
    expect(final[0]?.task).toEqual({ progress: 50 });
    expect(transport.commits).toHaveLength(1);
    expect(store.getState().state.tasks.get('D')?.progress).toBe(50);
    expectInSync(g.api, store);
  });
});

describe('update-task: edición de campos', () => {
  it('la grilla manda la tarea entera: a /core llegan solo los campos que cambiaron', async () => {
    const { g, store, transport } = await standard();
    const current = g.api.getTask('D');

    await act(async () => {
      await g.api.exec('update-task', { id: 'D', task: { ...current, text: 'Soporte técnico' } });
    });
    await settle();

    const change = transport.commits[0]?.changeset.changes[0];
    if (change?.entity !== 'task') throw new Error('Se esperaba un cambio de tarea');
    expect(change.id).toBe('D');
    expect(change.after?.start).toBe(change.before?.start);
    expect(transport.commits[0]?.changeset.summary).toBe("Renombró «Soporte» a «Soporte técnico»");
    expect(svarDates(g.api, 'D')).toEqual({ start: '2026-09-14', end: '2026-09-16' });
    expectInSync(g.api, store);
  });

  it('cambiar solo el fin de una fase con hijas: /core lo rechaza con aviso y SVAR no cambia', async () => {
    const { g, store, transport } = await standard();

    await act(async () => {
      await g.api.exec('update-task', { id: 'F', task: { end: toSvarDate('2026-09-12') } });
    });
    await settle();

    expect(transport.commits).toHaveLength(0);
    expect(notificationTexts()).toEqual([
      "Las fechas de «Fase» se calculan a partir de sus tareas: mové la fase o sus tareas.",
    ]);
    expectInSync(g.api, store);
  });

  it('en solo lectura nada se persiste y SVAR vuelve a lo del dominio', async () => {
    const { g, store, transport } = await standard({ readonly: true });
    expect(bar('D').querySelector('.wx-link')).toBeNull();

    await act(async () => {
      await g.api.exec('update-task', { id: 'D', task: { text: 'Otro' } });
    });
    await settle();

    expect(transport.commits).toHaveLength(0);
    expectInSync(g.api, store);
  });
});

describe('add-task', () => {
  it('la acción "+" de la grilla crea por /core con el id del dominio y la selecciona', async () => {
    const onSelectTask = vi.fn();
    const { g, store, transport } = await standard({ onSelectTask });

    // Payload de la columna "+" (ActionCell) sobre una fila.
    await act(async () => {
      await g.api.exec('add-task', { target: 'F', task: { text: 'New task' }, mode: 'child', show: true });
    });
    await settle();

    expect(transport.commits).toHaveLength(1);
    const created = transport.commits[0]?.changeset.changes.find((c) => c.op === 'create');
    const id = created?.id ?? '';
    expect(id).toMatch(/^id\d{13}$/);
    const t = store.getState().state.tasks.get(id);
    expect(t).toMatchObject({ parent: 'F', text: 'New task', start: '2026-09-01', end: '2026-09-02', type: 'task' });
    expect(svarOrder(g.api).some((x) => x.startsWith('temp://'))).toBe(false);
    expect(svarOrder(g.api)).toEqual(['F', 'A', 'B', id, 'C', 'M', 'D']);
    expect(g.api.getState().selected).toEqual([id]);
    expect(onSelectTask).toHaveBeenLastCalledWith(id);
    expectInSync(g.api, store);
  });

  it('agregar después de una tarea la deja entre ella y la siguiente', async () => {
    const { g, store } = await standard();

    await act(async () => {
      await g.api.exec('add-task', { target: 'C', task: { text: '' }, mode: 'after', select: false });
    });
    await settle();

    const order = svarOrder(g.api);
    const id = order[order.indexOf('C') + 1] ?? '';
    expect(store.getState().state.tasks.get(id)).toMatchObject({ parent: null, text: 'Nueva tarea', start: '2026-09-08' });
    expect(g.api.getState().selected).toEqual([]);
    expectInSync(g.api, store);
  });
});

describe('move-task', () => {
  it('arrastrar una fila: SVAR la mueve mientras se arrastra y al soltar /core guarda fase y orden', async () => {
    const { g, store, transport } = await standard();
    const calls = spyAction<{ id: string; mode: string; target: string; inProgress?: boolean; __fromCore?: boolean }>(
      g.api,
      'move-task',
    );

    await dragRowBelow('D', 'A');

    const user = calls.filter((c) => !c.__fromCore);
    expect(user.at(0)).toMatchObject({ id: 'D', mode: 'after', target: 'A', inProgress: true });
    expect(user.at(-1)).toMatchObject({ id: 'D', inProgress: false });
    expect(transport.commits).toHaveLength(1);
    expect(store.getState().state.tasks.get('D')).toMatchObject({ parent: 'F', sort: 0.5 });
    expect(transport.commits[0]?.changeset.summary).toBe("Movió «Soporte» a la fase «Fase» (afectó 1 tarea)");
    expect(storeDates(store, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-16' });
    expectInSync(g.api, store);
  });

  it('si /core rechaza dónde quedó la fila, vuelve a su lugar', async () => {
    // X es predecesora de la fase F: meterla adentro cerraría un ciclo.
    const h = await openProject(
      [
        task('X', '2026-08-25', '2026-08-28', { sort: 0 }),
        summary('F', '2026-09-01', '2026-09-04', { sort: 1 }),
        task('Y', '2026-09-01', '2026-09-04', { parent: 'F', sort: 0 }),
      ],
      [link('X', 'F')],
    );
    const g = await mountGantt(h.store);

    await dragRowBelow('X', 'Y');

    expect(h.transport.commits).toHaveLength(0);
    expect(notificationTexts()).toHaveLength(1);
    expect(svarOrder(g.api)).toEqual(['X', 'F', 'Y']);
    expectInSync(g.api, h.store);
  });

  it('un movimiento directo (sin inProgress) se traduce a parent y sort', async () => {
    const { g, store } = await standard();

    await act(async () => {
      await g.api.exec('move-task', { id: 'D', mode: 'before', target: 'C' });
    });
    await settle();

    expect(store.getState().state.tasks.get('D')).toMatchObject({ parent: null, sort: 0.5 });
    expect(svarOrder(g.api)).toEqual(['F', 'A', 'B', 'D', 'C', 'M']);
    expectInSync(g.api, store);
  });

  it('indentar bajo un hito: /core lo rechaza (solo una fase contiene tareas) y nada cambia', async () => {
    const { g, store, transport } = await standard();

    await act(async () => {
      await g.api.exec('indent-task', { id: 'D', mode: true });
    });
    await settle();

    expect(transport.commits).toHaveLength(0);
    expect(notificationTexts()).toEqual(["«Entrega» no es una fase: solo las fases pueden contener tareas."]);
    expectInSync(g.api, store);
  });
});

describe('delete-task', () => {
  it('Backspace borra la tarea seleccionada por /core: borrado lógico de la fase, sus hijas y sus links', async () => {
    const { g, store, transport } = await standard();
    await click(bar('F'));
    const calls = spyAction<{ id: string; __fromCore?: boolean }>(g.api, 'delete-task');

    await pressKey('Backspace', 'Backspace');

    expect(calls.filter((c) => !c.__fromCore)).toEqual([{ id: 'F' }]);
    expect(transport.commits).toHaveLength(1);
    const state = store.getState().state;
    expect(['F', 'A', 'B'].map((id) => state.tasks.get(id)?.deleted)).toEqual([true, true, true]);
    expect(['A>B', 'B>C'].map((id) => state.links.get(id)?.deleted)).toEqual([true, true]);
    expect(svarOrder(g.api)).toEqual(['C', 'M', 'D']);
    expect(svarLinks(g.api)).toEqual([]);
    expectInSync(g.api, store);
  });

  it('con onDeleteTask el pedido se delega a la pantalla y no se borra nada', async () => {
    const onDeleteTask = vi.fn();
    const { g, store, transport } = await standard({ onDeleteTask });

    await act(async () => {
      await g.api.exec('delete-task', { id: 'C' });
    });
    await settle();

    expect(onDeleteTask).toHaveBeenCalledWith('C');
    expect(transport.commits).toHaveLength(0);
    expectInSync(g.api, store);
  });
});

describe('add-link', () => {
  it('unir el final de una barra con el inicio de otra crea el link por /core, con su id', async () => {
    const { g, store, transport } = await standard();
    const calls = spyAction<{ link: Record<string, unknown>; __fromCore?: boolean }>(g.api, 'add-link');

    await click(bar('C').querySelector('.wx-link.wx-right')!);
    await click(bar('D').querySelector('.wx-link.wx-left')!);

    expect(calls.filter((c) => !c.__fromCore)).toEqual([{ link: { source: 'C', target: 'D', type: 'e2s' } }]);
    expect(transport.commits).toHaveLength(1);
    const created = [...store.getState().state.links.values()].find((l) => l.source === 'C' && l.target === 'D');
    expect(created?.id).toMatch(/^id\d{13}$/);
    expect(svarLinks(g.api)).toContain(created?.id);
    expectInSync(g.api, store);
  });

  it('un link que cierra un ciclo se rechaza con el aviso de /core', async () => {
    const { g, store, transport } = await standard();

    await click(bar('C').querySelector('.wx-link.wx-right')!);
    await click(bar('A').querySelector('.wx-link.wx-left')!);

    expect(transport.commits).toHaveLength(0);
    expect(notificationTexts()).toHaveLength(1);
    expect(notificationTexts()[0]).toMatch(/ciclo/);
    expectInSync(g.api, store);
  });

  it('una dependencia que no es fin → inicio se rechaza con aviso (v2)', async () => {
    const { g, store, transport } = await standard();

    await click(bar('C').querySelector('.wx-link.wx-left')!);
    await click(bar('D').querySelector('.wx-link.wx-left')!);

    expect(transport.commits).toHaveLength(0);
    expect(notificationTexts()).toEqual([ONLY_FINISH_TO_START]);
    expectInSync(g.api, store);
  });

  it('un link entre una tarea y su fase se rechaza (link-to-ancestor)', async () => {
    const { g, store, transport } = await standard();

    await act(async () => {
      await g.api.exec('add-link', { link: { source: 'A', target: 'F', type: 'e2s' } });
    });
    await settle();

    expect(transport.commits).toHaveLength(0);
    expect(notificationTexts()).toHaveLength(1);
    expectInSync(g.api, store);
  });
});

describe('delete-link', () => {
  it('seleccionar una flecha y borrarla: borrado lógico por /core, sin mover tareas', async () => {
    const { g, store, transport } = await standard();
    const calls = spyAction<{ id: string; __fromCore?: boolean }>(g.api, 'delete-link');
    const line = document.querySelector('.wx-links g[data-link-id=":B>C"]');
    expect(line).not.toBeNull();

    act(() => {
      line!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();
    await click(document.querySelector('.wx-delete-button-icon')!);

    expect(calls.filter((c) => !c.__fromCore)).toEqual([{ id: 'B>C' }]);
    expect(transport.commits).toHaveLength(1);
    expect(store.getState().state.links.get('B>C')?.deleted).toBe(true);
    expect(storeDates(store, 'C')).toEqual({ start: '2026-09-08', end: '2026-09-10' });
    expectInSync(g.api, store);
  });
});

describe('show-editor', () => {
  it('doble clic en una barra avisa onOpenTask y no abre el editor de SVAR', async () => {
    const onOpenTask = vi.fn();
    const { g } = await standard({ onOpenTask });
    const calls = spyAction<{ id: string }>(g.api, 'show-editor');

    act(() => {
      fireEvent.doubleClick(bar('D'));
    });
    await settle();

    expect(calls).toEqual([{ id: 'D' }]);
    expect(onOpenTask).toHaveBeenCalledWith('D');
    expect(g.api.getState().activeTask).toBeFalsy();
  });
});

describe('select-task', () => {
  it('clic en una barra: selección simple (aunque haya Ctrl) y onSelectTask', async () => {
    const onSelectTask = vi.fn();
    const { g } = await standard({ onSelectTask });
    const calls = spyAction<{ id: string; toggle?: boolean; range?: boolean }>(g.api, 'select-task');

    await click(bar('D'));
    await click(bar('C'), { ctrlKey: true });

    expect(calls[0]).toMatchObject({ id: 'D', toggle: false, range: false });
    expect(calls[1]).toMatchObject({ id: 'C', toggle: true });
    expect(g.api.getState().selected).toEqual(['C']);
    expect(onSelectTask.mock.calls).toEqual([['D'], ['C']]);
  });

  it('la selección que viene de afuera (la URL) se aplica sin avisar de vuelta; null deselecciona', async () => {
    const onSelectTask = vi.fn();
    const { g } = await standard({ onSelectTask });

    g.update({ selectedTaskId: 'B' });
    await settle();
    expect(g.api.getState().selected).toEqual(['B']);

    g.update({ selectedTaskId: null });
    await settle();
    expect(g.api.getState().selected).toEqual([]);
    expect(onSelectTask).not.toHaveBeenCalled();
  });

  it('la selección sobrevive a un cambio de zoom (SVAR se re-inicializa)', async () => {
    const { g } = await standard({ selectedTaskId: 'C' });
    expect(g.api.getState().selected).toEqual(['C']);

    g.update({ zoom: 'week' });
    await settle();

    expect(g.api.getState().selected).toEqual(['C']);
  });
});

describe('deshacer y rehacer de SVAR (PRO)', () => {
  it('en MIT Ctrl+Z / Ctrl+Y no llegan a SVAR: deshacer y rehacer los resuelve la pantalla del proyecto', async () => {
    const { g, transport } = await standard();
    await click(bar('D'));
    const hotkeys = spyAction<{ key: string }>(g.api, 'hotkey');
    const undo = spyAction(g.api, 'undo');
    const redo = spyAction(g.api, 'redo');

    await pressKey('z', 'KeyZ', { ctrlKey: true });
    await pressKey('y', 'KeyY', { ctrlKey: true });

    // Si un upgrade los habilita, hay que bloquearlos en guards.ts: saltearían /core.
    expect(hotkeys.map((h) => h.key)).toEqual([]);
    expect([undo, redo]).toEqual([[], []]);
    expect(transport.commits).toHaveLength(0);
  });
});

describe('acciones bloqueadas (modificarían datos por fuera de /core)', () => {
  it('copy-task, update-link y Ctrl+C / Ctrl+X / Ctrl+V no hacen nada', async () => {
    const { g, store, transport } = await standard();
    await click(bar('D'));

    await act(async () => {
      await g.api.exec('copy-task', { id: 'D', target: 'C', mode: 'after' });
      await g.api.exec('update-link', { id: 'A>B', link: { type: 's2s' } });
    });
    await pressKey('c', 'KeyC', { ctrlKey: true });
    await pressKey('v', 'KeyV', { ctrlKey: true });
    await pressKey('x', 'KeyX', { ctrlKey: true });

    expect(transport.commits).toHaveLength(0);
    expect(g.api.getState().links.byId('A>B')?.type).toBe('e2s');
    expectInSync(g.api, store);
  });
});
