import { describe, expect, it } from 'vitest';
import { applyAction, type ChangesetDraft } from '@core/domain';
import { commitErrorNotification, MESSAGES, prepareCommit, SyncEngine, writtenIds } from '@core/sync';
import { expectOk, link, makeCtx, PROJECT, state, task } from '../helpers';
import { FakeServer, FakeTransport, MemoryStore, Notifications } from './fakes';

describe('prepareCommit', () => {
  it('create con version 0; update y delete con los campos cambiados y version + 1', () => {
    const s = state([task('A', '2026-03-02', '2026-03-04', { version: 4 }), task('B', '2026-03-04', '2026-03-05')], [
      link('A', 'B', { version: 2 }),
    ]);
    const result = expectOk(applyAction(s, { type: 'delete-task', id: 'A' }, makeCtx()));
    const { writes, optimistic } = prepareCommit(result.changeset, result.updated);
    expect(writes).toEqual([
      { entity: 'task', op: 'update', id: 'A', version: 5, fields: { deleted: true } },
      { entity: 'link', op: 'update', id: 'A>B', version: 3, fields: { deleted: true } },
    ]);
    expect(optimistic.tasks.map((t) => t.version)).toEqual([5]);
    expect(optimistic.links.map((l) => l.version)).toEqual([3]);
    expect(writtenIds(writes)).toEqual({ tasks: ['A'], links: ['A>B'] });

    const created = expectOk(
      applyAction(s, { type: 'create-task', task: { project: PROJECT, text: 'N', start: '2026-03-09' } }, makeCtx()),
    );
    const prepared = prepareCommit(created.changeset, created.updated);
    expect(prepared.writes).toHaveLength(1);
    expect(prepared.writes[0]).toMatchObject({ entity: 'task', op: 'create', record: { id: 'n1', version: 0 } });
  });

  it('un changeset que no coincide con updated es un error de programación', () => {
    const changeset: ChangesetDraft = {
      id: 'c',
      project: PROJECT,
      user: 'u',
      summary: 'x',
      reverts: null,
      changes: [{ entity: 'task', id: 'X', op: 'create', before: null, after: null }],
    };
    expect(() => prepareCommit(changeset, { tasks: [], links: [] })).toThrow(/Invariante/);
    expect(() =>
      prepareCommit({ ...changeset, changes: [{ entity: 'link', id: 'L', op: 'create', before: null, after: null }] }, {
        tasks: [],
        links: [],
      }),
    ).toThrow(/Invariante/);
  });
});

describe('commitErrorNotification', () => {
  it('nombra las acciones descartadas en singular y plural', () => {
    expect(commitErrorNotification({ code: 'version-conflict', message: '' }, 1)).toEqual({
      kind: 'warning',
      text: `${MESSAGES.conflict} También se descartó un cambio que hiciste mientras se guardaba.`,
    });
    expect(commitErrorNotification({ code: 'validation', message: '' }, 0).text).toBe(MESSAGES.validation);
  });
});

describe('rollback de links', () => {
  it('una creación de link rechazada desaparece; un link restaurado vuelve a borrado', async () => {
    const server = new FakeServer(
      [task('A', '2026-03-02', '2026-03-04'), task('B', '2026-03-04', '2026-03-05'), task('C', '2026-03-06', '2026-03-07')],
      [link('A', 'B', { deleted: true })],
    );
    const transport = new FakeTransport(server);
    const store = new MemoryStore();
    const notes = new Notifications();
    const engine = new SyncEngine({ projectId: PROJECT, transport, store, ctx: makeCtx(), notify: notes.notify });
    await engine.start();

    transport.failNext = { code: 'validation', message: 'not unique' };
    const created = engine.dispatch({ type: 'create-link', source: 'B', target: 'C' });
    if (!created.ok) throw new Error('esperaba ok');
    const id = created.updated.links[0]?.id ?? '';
    expect(store.state.links.has(id)).toBe(true);
    await created.committed;
    expect(store.state.links.has(id)).toBe(false);

    transport.failNext = { code: 'forbidden', message: 'x' };
    const restored = engine.dispatch({ type: 'create-link', source: 'A', target: 'B' });
    expect(store.link('A>B')).toMatchObject({ deleted: false, version: 2 });
    await restored.committed;
    expect(store.link('A>B')).toMatchObject({ deleted: true, version: 1 });
  });
});
