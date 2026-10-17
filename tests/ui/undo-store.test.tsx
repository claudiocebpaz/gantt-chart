import type { CommitError } from '@core/sync';
import { afterEach, describe, expect, it } from 'vitest';
import { createProjectStore, selectCanRedo, selectCanUndo, selectNextUndo } from '@/store/project';
import { link, PROJECT, task, USER } from '../core/helpers';
import { FakeServer, FakeTransport, flush } from '../core/sync/fakes';

// Deshacer / rehacer en el store del proyecto (src/store/project.ts) sobre el sync engine real y un servidor en
// memoria: qué entra en la pila y qué pasa cuando un guardado no llega.

const CONFLICT: CommitError = { code: 'version-conflict', message: 'not found', status: 404, index: 0 };

let stores: ReturnType<typeof createProjectStore>[] = [];

afterEach(async () => {
  for (const s of stores) await s.getState().close();
  stores = [];
});

/** A → B (link), C suelta; todas con version 1. */
async function open() {
  const server = new FakeServer(
    [task('A', '2026-03-02', '2026-03-04'), task('B', '2026-03-04', '2026-03-06'), task('C', '2026-03-10', '2026-03-11')],
    [link('A', 'B')],
  );
  const transport = new FakeTransport(server);
  let ids = 0;
  const store = createProjectStore({ transport, notify: () => undefined, newId: () => `n${++ids}` });
  stores.push(store);
  await store.getState().open(PROJECT, USER);
  const stackIds = () => ({
    undo: store.getState().undoStack.undo.map((e) => e.id),
    redo: store.getState().undoStack.redo.map((e) => e.id),
  });
  const start = (id: string) => store.getState().state.tasks.get(id)?.start;
  return { server, transport, store, stack: stackIds, start };
}

function okId(result: { ok: boolean; changeset?: { id: string } }): string {
  if (!result.ok || !result.changeset) throw new Error('esperaba ok');
  return result.changeset.id;
}

describe('pila de deshacer del proyecto', () => {
  it('dispatch y revert suman entradas; deshacer y rehacer las pasan de pila; una acción nueva vacía rehacer', async () => {
    const { store, stack, start } = await open();
    expect(selectCanUndo(store.getState())).toBe(false);

    const moved = okId(store.getState().dispatch({ type: 'move-task', id: 'A', days: 2 }));
    expect(stack()).toEqual({ undo: [moved], redo: [] });
    expect(selectNextUndo(store.getState())?.summary).toContain('«A»');
    expect(start('B')).toBe('2026-03-06');

    const undone = okId(await store.getState().step('undo', moved));
    expect(stack()).toEqual({ undo: [], redo: [undone] });
    expect([start('A'), start('B')]).toEqual(['2026-03-02', '2026-03-04']);

    const redone = okId(await store.getState().step('redo', undone));
    expect(stack()).toEqual({ undo: [redone], redo: [] });
    expect([start('A'), start('B')]).toEqual(['2026-03-04', '2026-03-06']);

    await store.getState().step('undo', redone);
    expect(selectCanRedo(store.getState())).toBe(true);
    const renamed = okId(store.getState().dispatch({ type: 'update-task', id: 'C', fields: { text: 'Otra' } }));
    expect(stack().redo).toEqual([]);

    // Revertir desde el Historial también se puede deshacer.
    await flush();
    const reverted = okId(await store.getState().revert(renamed));
    expect(stack().undo.at(-1)).toBe(reverted);
  });

  it('con un id que ya no está arriba no hace nada', async () => {
    const { store, stack } = await open();
    const moved = okId(store.getState().dispatch({ type: 'move-task', id: 'A', days: 2 }));
    const result = await store.getState().step('undo', 'otro');
    expect(result.ok).toBe(false);
    expect(stack().undo).toEqual([moved]);
    expect((await store.getState().step('redo', moved)).ok).toBe(false);
  });

  it('un cambio cuyo guardado se rechaza sale de la pila', async () => {
    const { store, transport, stack, start } = await open();
    transport.failNext = CONFLICT;
    store.getState().dispatch({ type: 'move-task', id: 'C', days: 1 });
    await flush();
    expect(start('C')).toBe('2026-03-10');
    expect(stack()).toEqual({ undo: [], redo: [] });
  });

  it('si se rechaza el guardado de un deshacer, el cambio vuelve a deshacer (sigue aplicado)', async () => {
    const { store, transport, stack, start } = await open();
    const moved = okId(store.getState().dispatch({ type: 'move-task', id: 'C', days: 1 }));
    await flush();
    transport.failNext = CONFLICT;
    await store.getState().step('undo', moved);
    await flush();
    expect(start('C')).toBe('2026-03-11');
    expect(stack()).toEqual({ undo: [moved], redo: [] });
  });

  it('si se rechaza un commit anterior de la cola, el deshacer descartado devuelve su entrada', async () => {
    const { store, transport, stack, start } = await open();
    const movedC = okId(store.getState().dispatch({ type: 'move-task', id: 'C', days: 1 }));
    await flush();
    transport.mode = 'manual';
    store.getState().dispatch({ type: 'update-task', id: 'A', fields: { text: 'A2' } });
    // El deshacer de un cambio anterior (C) queda en cola detrás del de A.
    const undoneA = okId(await store.getState().step('undo', stack().undo.at(-1)!));
    const undoneC = okId(await store.getState().step('undo', movedC));
    expect(stack()).toEqual({ undo: [], redo: [undoneA, undoneC] });
    transport.settle(CONFLICT); // el cambio de A
    await flush();
    // A y su deshacer se perdieron; C sigue movida y se puede deshacer de nuevo.
    expect(start('C')).toBe('2026-03-11');
    expect(stack()).toEqual({ undo: [movedC], redo: [] });
  });

  it('si el original se rechaza después de encolar su deshacer, salen los dos', async () => {
    const { store, transport, stack } = await open();
    transport.mode = 'manual';
    const moved = okId(store.getState().dispatch({ type: 'move-task', id: 'C', days: 1 }));
    await store.getState().step('undo', moved);
    transport.settle(CONFLICT);
    await flush();
    expect(stack()).toEqual({ undo: [], redo: [] });
  });

  it('previewStep descarta una entrada que ya no cambiaría nada', async () => {
    const { server, transport, store, stack } = await open();
    const moved = okId(store.getState().dispatch({ type: 'move-task', id: 'C', days: 1 }));
    await flush();
    // Otra persona la devuelve a donde estaba.
    const back = { ...server.tasks.get('C')!, start: '2026-03-10', end: '2026-03-11', version: 3 };
    server.write(back);
    transport.emitTask('update', back);
    const step = await store.getState().previewStep('undo');
    expect(step?.entry.id).toBe(moved);
    expect(step?.preview.ok && step.preview.result.ok).toBe(false);
    expect(stack().undo).toEqual([]);
  });

  it('cerrar el proyecto vacía la pila', async () => {
    const { store, stack } = await open();
    store.getState().dispatch({ type: 'move-task', id: 'C', days: 1 });
    await store.getState().close();
    expect(stack()).toEqual({ undo: [], redo: [] });
  });
});
