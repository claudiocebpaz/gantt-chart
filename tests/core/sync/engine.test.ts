import { describe, expect, it } from 'vitest';
import { type Calendar, calendarDays, type DomainContext, type Link, type Task, type TaskData, toTaskData } from '@core/domain';
import { MESSAGES, SyncEngine } from '@core/sync';
import { link, makeCtx, PROJECT, summary, task, USER } from '../helpers';
import { FakeServer, FakeTransport, flush, MemoryStore, Notifications } from './fakes';

// Escenario base: A → B (link), C suelta; todas con version 1 en el servidor.
function base(): { tasks: Task[]; links: Link[] } {
  return {
    tasks: [
      task('A', '2026-03-02', '2026-03-04'),
      task('B', '2026-03-04', '2026-03-06'),
      task('C', '2026-03-10', '2026-03-11'),
    ],
    links: [link('A', 'B')],
  };
}

/** Días corridos, registrando cada uso (para verificar qué calendario se usó). */
function countingCalendar(): { calendar: Calendar; calls: string[] } {
  const calls: string[] = [];
  const calendar: Calendar = {
    addDays: (d, n) => (calls.push('addDays'), calendarDays.addDays(d, n)),
    diffDays: (e, s) => (calls.push('diffDays'), calendarDays.diffDays(e, s)),
    snapStart: (d) => (calls.push('snapStart'), calendarDays.snapStart(d)),
    nextStart: (d) => (calls.push('nextStart'), calendarDays.nextStart(d)),
    endFor: (s, n) => (calls.push('endFor'), calendarDays.endFor(s, n)),
  };
  return { calendar, calls };
}

interface Setup {
  server: FakeServer;
  transport: FakeTransport;
  store: MemoryStore;
  notes: Notifications;
  engine: SyncEngine;
  ctx: DomainContext;
}

function setup(data = base()): Setup {
  const server = new FakeServer(data.tasks, data.links);
  const transport = new FakeTransport(server);
  const store = new MemoryStore();
  const notes = new Notifications();
  const ctx = makeCtx();
  const engine = new SyncEngine({ projectId: PROJECT, transport, store, ctx, notify: notes.notify });
  return { server, transport, store, notes, engine, ctx };
}

async function started(data = base()): Promise<Setup> {
  const s = setup(data);
  await s.engine.start();
  return s;
}

describe('start', () => {
  it('se suscribe antes de cargar y deja el estado listo', async () => {
    const s = setup();
    const snapshot = await s.engine.start();
    expect(s.transport.handlers).not.toBeNull();
    expect(snapshot.tasks).toHaveLength(3);
    expect(s.engine.status).toBe('ready');
    expect([...s.store.state.tasks.keys()]).toEqual(['A', 'B', 'C']);
    expect(s.store.changes).toEqual([{ origin: 'load', tasks: ['A', 'B', 'C'], links: ['A>B'] }]);
  });

  it('aplica al terminar los eventos que llegaron durante la carga, con la regla de versiones', async () => {
    const s = setup();
    s.transport.onLoad = () => {
      // Llegan mientras la carga está en vuelo: uno nuevo y uno viejo.
      s.transport.emitTask('update', task('A', '2026-03-02', '2026-03-05', { version: 2, text: 'A2' }));
      s.transport.emitTask('update', task('C', '2026-03-10', '2026-03-11', { version: 0, text: 'vieja' }));
    };
    await s.engine.start();
    expect(s.store.task('A')).toMatchObject({ text: 'A2', version: 2 });
    expect(s.store.task('C').text).toBe('C');
  });

  it('sin realtime avisa y carga igual', async () => {
    const s = setup();
    s.transport.subscribeError = new Error('EventSource is not defined');
    await s.engine.start();
    expect(s.engine.status).toBe('ready');
    expect(s.notes.items).toEqual([{ kind: 'warning', text: MESSAGES.realtimeUnavailable }]);
  });

  it('si la carga falla, se desuscribe y tira', async () => {
    const s = setup();
    s.transport.loadProject = () => Promise.reject(new Error('caído'));
    await expect(s.engine.start()).rejects.toThrow('caído');
    expect(s.transport.unsubscribed).toBe(true);
  });

  it('no se puede arrancar dos veces', async () => {
    const s = await started();
    await expect(s.engine.start()).rejects.toThrow(/una sola vez/);
  });

  it('dispatch antes de cargar devuelve un error y no manda nada', () => {
    const s = setup();
    const result = s.engine.dispatch({ type: 'update-task', id: 'A', fields: { text: 'x' } });
    expect(result.ok).toBe(false);
    expect(s.transport.commits).toHaveLength(0);
  });
});

describe('dispatch: commit OK', () => {
  it('devuelve el resultado del dominio sincrónico, aplica optimista y confirma en segundo plano', async () => {
    const s = await started();
    const result = s.engine.dispatch({ type: 'move-task', id: 'A', days: 2 });

    // Sincrónico: dominio + optimista ya en el store, con la versión incrementada.
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.updated.tasks.map((t) => [t.id, t.start, t.version])).toEqual([
      ['A', '2026-03-04', 2],
      ['B', '2026-03-06', 2],
    ]);
    expect(s.store.task('A')).toMatchObject({ start: '2026-03-04', version: 2 });
    expect(s.store.changes.at(-1)).toEqual({ origin: 'local', tasks: ['A', 'B'], links: [] });

    // El batch: un update por tarea (solo los campos cambiados + version) en el orden del changeset.
    expect(s.transport.commits).toHaveLength(1);
    expect(s.transport.commits[0]?.writes).toEqual([
      { entity: 'task', op: 'update', id: 'A', version: 2, fields: { start: '2026-03-04', end: '2026-03-06' } },
      { entity: 'task', op: 'update', id: 'B', version: 2, fields: { start: '2026-03-06', end: '2026-03-08' } },
    ]);
    expect(s.transport.commits[0]?.changeset).toBe(result.changeset);

    const outcome = await result.committed;
    expect(outcome.status).toBe('committed');
    expect(s.server.tasks.get('A')).toMatchObject({ start: '2026-03-04', version: 2 });
    // El changeset confirmado llega al historial una sola vez (su eco se ignora).
    expect(s.store.history.map((c) => c.id)).toEqual([result.changeset.id]);
    expect(s.store.history[0]?.author?.id).toBe(USER);
    expect(s.notes.items).toEqual([]);
    expect(s.store.statuses.at(-1)).toEqual({ pending: 0 });
  });

  it('crear manda version 0 y borrar es un update con deleted', async () => {
    const s = await started();
    const created = s.engine.dispatch({
      type: 'create-task',
      task: { project: PROJECT, text: 'Nueva', start: '2026-03-12' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.updated.tasks[0]?.id ?? '';
    expect(s.transport.commits[0]?.writes[0]).toMatchObject({ entity: 'task', op: 'create', record: { id, version: 0 } });
    await created.committed;

    const linked = s.engine.dispatch({ type: 'create-link', source: 'C', target: id });
    expect(s.transport.commits[1]?.writes).toHaveLength(1);
    expect(s.transport.commits[1]?.writes[0]).toMatchObject({
      entity: 'link',
      op: 'create',
      record: { source: 'C', target: id, version: 0 },
    });
    await linked.committed;

    const removed = s.engine.dispatch({ type: 'delete-task', id: 'C' });
    expect(s.transport.commits[2]?.writes).toEqual([
      { entity: 'task', op: 'update', id: 'C', version: 2, fields: { deleted: true } },
      expect.objectContaining({ entity: 'link', op: 'update', version: 1, fields: { deleted: true } }),
    ]);
    expect((await removed.committed).status).toBe('committed');
    expect(s.store.task('C').deleted).toBe(true);
  });

  it('un error del dominio no manda nada ni avisa', async () => {
    const s = await started();
    const result = s.engine.dispatch({ type: 'create-link', source: 'B', target: 'A' });
    expect(result).toMatchObject({ ok: false, error: { code: 'cycle' } });
    expect(await result.committed).toEqual({ status: 'skipped' });
    expect(s.transport.commits).toHaveLength(0);
    expect(s.notes.items).toEqual([]);
  });
});

describe('dispatch: errores del commit', () => {
  it('conflicto de versión: deshace lo optimista, recarga lo afectado y avisa', async () => {
    const s = await started();
    // Otro cliente movió B (version 2) sin que nos llegue el evento.
    s.server.write(task('B', '2026-03-05', '2026-03-07', { version: 2, text: 'B ajena' }));

    const result = s.engine.dispatch({ type: 'move-task', id: 'A', days: 1 });
    expect(s.store.task('A').start).toBe('2026-03-03');
    const outcome = await result.committed;

    expect(outcome).toMatchObject({ status: 'rejected', error: { code: 'version-conflict' } });
    // A volvió a lo que había; B quedó como en el servidor.
    expect(s.store.task('A')).toMatchObject({ start: '2026-03-02', version: 1 });
    expect(s.store.task('B')).toMatchObject({ text: 'B ajena', version: 2 });
    expect(s.transport.fetches).toEqual([{ entity: 'task', ids: ['A', 'B'] }]);
    expect(s.store.changes.slice(-2).map((c) => c.origin)).toEqual(['rollback', 'reload']);
    expect(s.notes.items).toEqual([{ kind: 'warning', text: MESSAGES.conflict }]);
    expect(s.store.history).toEqual([]);
  });

  it.each([
    ['forbidden', MESSAGES.forbidden],
    ['validation', MESSAGES.validation],
    ['network', MESSAGES.network],
    ['unknown', MESSAGES.unknown],
  ] as const)('%s: deshace lo optimista sin recargar y avisa', async (code, text) => {
    const s = await started();
    s.transport.failNext = { code, message: 'x' };
    const result = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Cambio' } });
    expect(s.store.task('C').text).toBe('Cambio');
    expect(await result.committed).toMatchObject({ status: 'rejected', error: { code } });
    expect(s.store.task('C')).toMatchObject({ text: 'C', version: 1 });
    expect(s.transport.fetches).toEqual([]);
    expect(s.notes.items).toEqual([{ kind: 'error', text }]);
  });

  it('una creación rechazada desaparece del estado', async () => {
    const s = await started();
    s.transport.failNext = { code: 'forbidden', message: 'x' };
    const result = s.engine.dispatch({ type: 'create-task', task: { project: PROJECT, text: 'N', start: '2026-03-12' } });
    if (!result.ok) throw new Error('esperaba ok');
    const id = result.updated.tasks[0]?.id ?? '';
    expect(s.store.state.tasks.has(id)).toBe(true);
    await result.committed;
    expect(s.store.state.tasks.has(id)).toBe(false);
  });

  it('si el transport tira, se trata como un rechazo', async () => {
    const s = await started();
    s.transport.commit = () => Promise.reject(new Error('boom'));
    const result = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'x' } });
    expect(await result.committed).toMatchObject({ status: 'rejected', error: { code: 'unknown', message: 'boom' } });
    expect(s.store.task('C').text).toBe('C');
  });

  it('si la recarga después de un conflicto falla, avisa', async () => {
    const s = await started();
    s.server.write(task('C', '2026-03-10', '2026-03-11', { version: 5 }));
    s.transport.fetch = () => Promise.reject(new Error('sin red'));
    const result = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'x' } });
    await result.committed;
    expect(s.notes.items.map((n) => n.text)).toEqual([MESSAGES.reloadFailed, MESSAGES.conflict]);
  });
});

describe('serialización', () => {
  it('dos dispatch seguidos: uno en vuelo a la vez, el segundo calculado sobre el primero', async () => {
    const s = await started();
    s.transport.mode = 'manual';
    const first = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Uno' } });
    const second = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { progress: 50 } });

    // El segundo ve el estado optimista del primero y manda version + 2.
    expect(s.store.task('C')).toMatchObject({ text: 'Uno', progress: 50, version: 3 });
    expect(s.transport.commits).toHaveLength(1);
    expect(s.engine.pending).toBe(2);
    expect(s.store.statuses.at(-1)).toEqual({ pending: 2 });

    s.transport.settle();
    expect((await first.committed).status).toBe('committed');
    await flush();
    expect(s.transport.commits).toHaveLength(2);
    expect(s.transport.commits[1]?.writes).toEqual([
      { entity: 'task', op: 'update', id: 'C', version: 3, fields: { progress: 50 } },
    ]);
    s.transport.settle();
    expect((await second.committed).status).toBe('committed');
    expect(s.server.tasks.get('C')).toMatchObject({ text: 'Uno', progress: 50, version: 3 });
    expect(s.store.history.map((c) => c.id)).toEqual([
      first.ok ? first.changeset.id : '',
      second.ok ? second.changeset.id : '',
    ]);
    await s.engine.whenIdle();
    expect(s.engine.pending).toBe(0);
  });

  it('si el primero falla, el encolado se descarta y se deshacen los dos', async () => {
    const s = await started();
    s.transport.mode = 'manual';
    const first = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Uno' } });
    const second = s.engine.dispatch({ type: 'update-task', id: 'A', fields: { text: 'Otra' } });
    const third = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { progress: 10 } });

    s.transport.settle({ code: 'network', message: 'offline' });
    expect(await first.committed).toMatchObject({ status: 'rejected' });
    expect(await second.committed).toEqual({ status: 'discarded' });
    expect(await third.committed).toEqual({ status: 'discarded' });

    expect(s.store.task('C')).toMatchObject({ text: 'C', progress: 0, version: 1 });
    expect(s.store.task('A')).toMatchObject({ text: 'A', version: 1 });
    expect(s.transport.commits).toHaveLength(1);
    expect(s.notes.items).toEqual([
      { kind: 'error', text: `${MESSAGES.network} También se descartaron 2 cambios que hiciste mientras se guardaba.` },
    ]);
    expect(s.engine.pending).toBe(0);

    // Después de la falla, la cola sigue funcionando.
    s.transport.mode = 'auto';
    const again = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Uno' } });
    expect(s.transport.commits.at(-1)?.writes[0]).toMatchObject({ version: 2 });
    expect((await again.committed).status).toBe('committed');
  });

  it('una acción hecha mientras se recarga después de un conflicto se manda después', async () => {
    const s = await started();
    s.server.write(task('C', '2026-03-10', '2026-03-11', { version: 4, text: 'C ajena' }));
    let releaseFetch: () => void = () => undefined;
    const originalFetch = s.transport.fetch.bind(s.transport);
    s.transport.fetch = (entity, ids) =>
      new Promise((resolve) => {
        releaseFetch = () => resolve(originalFetch(entity, ids));
      });

    const first = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'mía' } });
    await flush();
    // La recarga está en vuelo: una acción nueva queda en cola, detrás.
    const second = s.engine.dispatch({ type: 'update-task', id: 'A', fields: { text: 'A mía' } });
    expect(s.transport.commits).toHaveLength(1);
    releaseFetch();
    expect((await first.committed).status).toBe('rejected');
    expect((await second.committed).status).toBe('committed');
    expect(s.store.task('C')).toMatchObject({ text: 'C ajena', version: 4 });
    expect(s.store.task('A')).toMatchObject({ text: 'A mía', version: 2 });
  });
});

describe('realtime', () => {
  it('aplica un evento remoto más nuevo', async () => {
    const s = await started();
    s.transport.emitTask('update', task('C', '2026-03-12', '2026-03-13', { version: 2 }));
    expect(s.store.task('C')).toMatchObject({ start: '2026-03-12', version: 2 });
    expect(s.store.changes.at(-1)).toEqual({ origin: 'remote', tasks: ['C'], links: [] });

    s.transport.emitTask('create', task('D', '2026-03-12', '2026-03-13', { version: 0 }));
    s.transport.emitLink('create', link('C', 'D', { version: 0 }));
    expect(s.store.task('D').version).toBe(0);
    expect(s.store.link('C>D').version).toBe(0);
  });

  it('ignora un evento viejo o de otro proyecto', async () => {
    const s = await started();
    const changes = s.store.changes.length;
    s.transport.emitTask('update', task('C', '2026-03-12', '2026-03-13', { version: 1 }));
    s.transport.emitTask('update', task('C', '2026-03-12', '2026-03-13', { version: 0 }));
    s.transport.emitTask('create', task('X', '2026-03-12', '2026-03-13', { project: 'otro' }));
    s.transport.emitLink('update', link('A', 'B', { version: 1, deleted: true }));
    expect(s.store.changes).toHaveLength(changes);
  });

  it('ignora el eco propio aunque llegue antes que la respuesta del batch', async () => {
    const s = await started();
    s.transport.mode = 'manual';
    const result = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Mía' } });
    if (!result.ok) throw new Error('esperaba ok');
    const before = s.store.changes.length;

    // PocketBase confirma, emite los eventos y recién después llega la respuesta HTTP.
    const commit = s.transport.manual[0];
    if (!commit) throw new Error('falta el commit');
    const applied = s.server.apply(commit.batch);
    if (!applied.ok) throw new Error('esperaba ok');
    s.transport.emitEcho(commit.batch, applied.changeset);
    expect(s.store.changes).toHaveLength(before);
    expect(s.store.history).toEqual([]);

    commit.resolve(applied);
    await result.committed;
    expect(s.store.changes).toHaveLength(before);
    expect(s.store.history.map((c) => c.id)).toEqual([result.changeset.id]);
  });

  it('suma al historial los changesets ajenos, una sola vez', async () => {
    const s = await started();
    const ajeno = s.server.entry({ id: 'cs-ajeno', project: PROJECT, user: 'u2', summary: 'Otro', changes: [], reverts: null });
    s.transport.emitChangeset(ajeno);
    s.transport.emitChangeset(ajeno);
    s.transport.emitChangeset({ ...ajeno, id: 'cs-otro', project: 'otro' });
    expect(s.store.history).toEqual([ajeno]);
  });

  it('un evento ajeno más nuevo durante un commit propio en vuelo se respeta', async () => {
    const s = await started();
    s.transport.mode = 'manual';
    const result = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Mía' } });
    expect(s.store.task('C').version).toBe(2);

    // Otro cliente ganó la carrera con version 2 y después escribió la 3: llega la 3.
    const remote = task('C', '2026-03-10', '2026-03-11', { version: 3, text: 'Ajena' });
    s.server.write(remote);
    s.transport.emitTask('update', remote);
    expect(s.store.task('C')).toMatchObject({ text: 'Ajena', version: 3 });

    // Nuestro batch falla por versión: el rollback no pisa lo ajeno y la recarga no cambia nada.
    s.transport.settle();
    expect(await result.committed).toMatchObject({ status: 'rejected', error: { code: 'version-conflict' } });
    expect(s.store.task('C')).toMatchObject({ text: 'Ajena', version: 3 });
    expect(s.notes.items).toEqual([{ kind: 'warning', text: MESSAGES.conflict }]);
  });

  it('un evento ajeno más nuevo que llega después de un commit propio confirmado se aplica', async () => {
    const s = await started();
    s.transport.mode = 'manual';
    const result = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Mía' } });
    const commit = s.transport.manual[0];
    if (!commit) throw new Error('falta el commit');
    const applied = s.server.apply(commit.batch);
    // Antes de la respuesta, otro cliente escribe encima (version 3) y llega su evento.
    s.transport.emitTask('update', task('C', '2026-03-10', '2026-03-11', { version: 3, text: 'Encima' }));
    commit.resolve(applied);
    expect((await result.committed).status).toBe('committed');
    expect(s.store.task('C')).toMatchObject({ text: 'Encima', version: 3 });
  });

  it('un borrado físico (solo superuser) quita la entidad', async () => {
    const s = await started();
    s.transport.emitLink('delete', link('A', 'B'));
    expect(s.store.state.links.has('A>B')).toBe(false);
    s.transport.emitTask('delete', task('C', '2026-03-10', '2026-03-11'));
    expect(s.store.state.tasks.has('C')).toBe(false);
    const changes = s.store.changes.length;
    s.transport.emitTask('delete', task('C', '2026-03-10', '2026-03-11'));
    expect(s.store.changes).toHaveLength(changes);
  });

  it('al reconectar recarga e integra lo que se perdió', async () => {
    const s = await started();
    s.server.write(task('C', '2026-03-20', '2026-03-21', { version: 7 }));
    const missed = s.server.entry({ id: 'cs-perdido', project: PROJECT, user: 'u2', summary: 'X', changes: [], reverts: null });
    s.server.changesets.unshift(missed);
    s.transport.handlers?.reconnect?.();
    await flush();
    expect(s.transport.loads).toBe(2);
    expect(s.store.task('C')).toMatchObject({ start: '2026-03-20', version: 7 });
    expect(s.store.changes.at(-1)?.origin).toBe('load');
    expect(s.store.history).toEqual([missed]);

    // Si la recarga falla no pasa nada (se reintenta en la próxima reconexión).
    s.transport.loadProject = () => Promise.reject(new Error('caído'));
    s.transport.handlers?.reconnect?.();
    await flush();
    expect(s.notes.items).toEqual([]);
  });
});

describe('revert', () => {
  it('sin conflictos: previewRevert vacío y revert commitea un changeset que revierte', async () => {
    const s = await started();
    const moved = s.engine.dispatch({ type: 'move-task', id: 'A', days: 2 });
    if (!moved.ok) throw new Error('esperaba ok');
    await moved.committed;

    const preview = await s.engine.previewRevert(moved.changeset.id);
    expect(preview).toMatchObject({ ok: true, conflicts: [] });

    const reverted = await s.engine.revert(moved.changeset.id);
    expect(reverted.ok).toBe(true);
    if (!reverted.ok) return;
    expect(reverted.changeset.reverts).toBe(moved.changeset.id);
    expect(s.store.task('A')).toMatchObject({ start: '2026-03-02', version: 3 });
    expect(s.store.task('B')).toMatchObject({ start: '2026-03-04', version: 3 });
    expect((await reverted.committed).status).toBe('committed');
    expect(s.server.tasks.get('A')).toMatchObject({ start: '2026-03-02', version: 3 });
  });

  it('con conflictos: los informa y revertir igual es posible', async () => {
    const s = await started();
    const edited = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Uno' } });
    if (!edited.ok) throw new Error('esperaba ok');
    await edited.committed;
    // Otro usuario cambió C después.
    s.transport.emitTask('update', { ...s.store.task('C'), text: 'Dos', version: 3 });

    const preview = await s.engine.previewRevert(edited.changeset.id);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.conflicts).toEqual([
      expect.objectContaining({ entity: 'task', id: 'C', fields: ['text'] }),
    ]);

    s.server.write({ ...s.store.task('C') });
    const reverted = await s.engine.revert(edited.changeset.id);
    expect(reverted.ok).toBe(true);
    expect(s.store.task('C').text).toBe('C');
    expect((await reverted.committed).status).toBe('committed');
  });

  it('previewRevert trae el dry-run de revert con el calendario del contexto, sin aplicar ni consumir ids', async () => {
    const s = setup();
    const spy = countingCalendar();
    s.ctx.calendar = spy.calendar;
    await s.engine.start();
    const moved = s.engine.dispatch({ type: 'move-task', id: 'A', days: 2 });
    if (!moved.ok) throw new Error('esperaba ok');
    await moved.committed;
    const before = s.store.state;
    const calls = spy.calls.length;

    const preview = await s.engine.previewRevert(moved.changeset.id);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.result.ok).toBe(true);
    if (!preview.result.ok) return;
    expect(preview.result.changeset.reverts).toBe(moved.changeset.id);
    expect(preview.result.updated.tasks.find((t) => t.id === 'A')).toMatchObject({ start: '2026-03-02', end: '2026-03-04' });
    expect(spy.calls.length).toBeGreaterThan(calls); // la cascada del dry-run usó el calendario inyectado
    expect(s.store.state).toBe(before); // no aplicó nada
    expect(s.ctx.newId()).toBe('n2'); // el dry-run no consumió ids del contexto (n1 fue el changeset del move)
  });

  it('previewRevert de algo que no se puede revertir: result trae el error de /core', async () => {
    const s = await started();
    const edited = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Uno' } });
    if (!edited.ok) throw new Error('esperaba ok');
    await edited.committed;
    s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'C' } });

    const preview = await s.engine.previewRevert(edited.changeset.id);
    expect(preview).toMatchObject({ ok: true, result: { ok: false, error: { code: 'no-changes' } } });
  });

  it('busca en el transport un changeset que no conoce', async () => {
    const s = setup();
    const old = s.server.entry({
      id: 'cs-viejo',
      project: PROJECT,
      user: USER,
      summary: 'Renombró «C» a «Vieja»',
      changes: [
        {
          entity: 'task',
          id: 'C',
          op: 'update',
          before: { ...dataOf(task('C', '2026-03-10', '2026-03-11')), text: 'Original' },
          after: dataOf(task('C', '2026-03-10', '2026-03-11')),
        },
      ],
      reverts: null,
    });
    s.server.changesets.push(old);
    s.server.changesets.push({ ...old, id: 'cs-ajeno', project: 'otro' });
    s.transport.loadProject = () => Promise.resolve({ ...s.server.snapshot(), history: [] });
    await s.engine.start();

    expect(await s.engine.previewRevert('cs-viejo')).toMatchObject({ ok: true, conflicts: [] });
    const reverted = await s.engine.revert('cs-viejo');
    expect(reverted.ok && reverted.changeset.summary).toBe('Revirtió: Renombró «C» a «Vieja»');
    expect(s.store.task('C').text).toBe('Original');

    expect(await s.engine.previewRevert('no-existe')).toMatchObject({ ok: false, error: { code: 'not-found' } });
    expect(await s.engine.previewRevert('cs-ajeno')).toMatchObject({ ok: false });
    expect((await s.engine.revert('no-existe')).ok).toBe(false);
  });

  it('rememberChangesets evita pedirlos de nuevo', async () => {
    const s = await started();
    const entry = s.server.entry({ id: 'cs-x', project: PROJECT, user: USER, summary: 'X', changes: [], reverts: null });
    s.engine.rememberChangesets([entry, { ...entry, id: 'cs-y', project: 'otro' }]);
    s.transport.getChangeset = () => Promise.reject(new Error('no debería pedirlo'));
    expect(await s.engine.previewRevert('cs-x')).toMatchObject({ ok: true });
  });
});

describe('dispose', () => {
  it('cierra las suscripciones y deja de tocar el store', async () => {
    const s = await started();
    await s.engine.dispose();
    expect(s.transport.unsubscribed).toBe(true);
    expect(s.engine.status).toBe('disposed');

    const changes = s.store.changes.length;
    s.transport.emitTask('update', task('C', '2026-03-12', '2026-03-13', { version: 9 }));
    expect(s.store.changes).toHaveLength(changes);
    expect(s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'x' } }).ok).toBe(false);
    expect((await s.engine.revert('cs')).ok).toBe(false);
    await s.engine.dispose(); // idempotente
  });

  it('los commits en vuelo se terminan de mandar; si fallan, avisa sin tocar el store', async () => {
    const s = await started();
    s.transport.mode = 'manual';
    const ok = s.engine.dispatch({ type: 'update-task', id: 'C', fields: { text: 'Uno' } });
    const ko = s.engine.dispatch({ type: 'update-task', id: 'A', fields: { text: 'Dos' } });
    await s.engine.dispose();
    const changes = s.store.changes.length;

    s.transport.settle();
    expect((await ok.committed).status).toBe('committed');
    await flush();
    s.transport.settle({ code: 'forbidden', message: 'x' });
    expect((await ko.committed).status).toBe('rejected');
    expect(s.server.tasks.get('C')?.text).toBe('Uno');
    expect(s.store.changes).toHaveLength(changes);
    expect(s.store.history).toEqual([]);
    expect(s.notes.items).toEqual([{ kind: 'error', text: MESSAGES.forbidden }]);
    await s.engine.whenIdle();
  });

  it('dispose durante la carga corta el arranque y se desuscribe', async () => {
    const s = setup();
    let release: () => void = () => undefined;
    s.transport.subscribe = (_projectId, handlers) =>
      new Promise((resolve) => {
        release = () => {
          s.transport.handlers = handlers;
          resolve(() => {
            s.transport.unsubscribed = true;
            return Promise.resolve();
          });
        };
      });
    const starting = s.engine.start();
    // Un evento durante el arranque, después de cerrar, se descarta.
    const disposing = s.engine.dispose();
    release();
    await disposing;
    await expect(starting).rejects.toThrow(/se cerró/);
    expect(s.transport.unsubscribed).toBe(true);
    expect(s.store.changes).toEqual([]);
  });

  it('dispose mientras se carga el snapshot no toca el store', async () => {
    const s = setup();
    s.transport.onLoad = () => void s.engine.dispose();
    await expect(s.engine.start()).rejects.toThrow(/se cerró/);
    expect(s.store.changes).toEqual([]);
  });
});

describe('fases (summaries)', () => {
  it('una acción sobre una hija manda también la fase recalculada, en el orden del changeset', async () => {
    const s = await started({
      tasks: [
        summary('F', '2026-03-02', '2026-03-04'),
        task('H', '2026-03-02', '2026-03-04', { parent: 'F' }),
      ],
      links: [],
    });
    const result = s.engine.dispatch({ type: 'move-task', id: 'H', days: 3 });
    expect(s.transport.commits[0]?.writes.map((w) => (w.op === 'create' ? w.record.id : w.id))).toEqual(['F', 'H']);
    expect((await result.committed).status).toBe('committed');
    expect(s.server.tasks.get('F')).toMatchObject({ start: '2026-03-05', end: '2026-03-07', version: 2 });
  });
});

function dataOf(t: Task): TaskData {
  return toTaskData(t);
}
