import { describe, expect, it } from 'vitest';
import {
  type Action,
  type ActionResult,
  applyAction,
  type ChangesetDraft,
  detectConflicts,
  type ProjectState,
  revert,
  toLinkData,
} from '@core/domain';
import { data, datesOf, expectError, expectOk, link, makeCtx, next, state, summary, task } from './helpers';

/** Aplica una secuencia de acciones con un mismo contexto (ids únicos) y guarda los changesets. */
function run(s0: ProjectState, actions: Action[]) {
  const ctx = makeCtx();
  let s = s0;
  const changesets: ChangesetDraft[] = [];
  for (const action of actions) {
    const r = expectOk(applyAction(s, action, ctx));
    changesets.push(r.changeset);
    s = next(s, r);
  }
  const doRevert = (cs: ChangesetDraft | undefined): ActionResult => {
    if (!cs) throw new Error('changeset inexistente');
    return revert(cs, s, ctx);
  };
  return { state: s, changesets, ctx, revert: doRevert };
}

describe('revert', () => {
  it('de una creación borra la entidad, lo que se creó adentro después y sus links', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05')]);
    const h = run(s1, [
      { type: 'create-task', task: { project: 'p1', text: 'F', start: '2026-03-10', type: 'summary' } },
      { type: 'create-task', task: { project: 'p1', text: 'K', start: '2026-03-10', parent: 'n1' } },
      { type: 'create-link', source: 'A', target: 'n3' },
    ]);
    const r = expectOk(h.revert(h.changesets[0]));
    expect(r.changeset.summary).toBe('Revirtió: Creó la fase «F»');
    expect(r.changeset.reverts).toBe('n2');
    expect(r.changeset.changes.map((c) => [c.id, c.op])).toEqual([
      ['n1', 'delete'],
      ['n3', 'delete'],
      ['n5', 'delete'],
    ]);
  });

  it('de un link creado lo borra', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-06', '2026-03-07')]);
    const h = run(s1, [{ type: 'create-link', source: 'A', target: 'B' }]);
    const r = expectOk(h.revert(h.changesets[0]));
    expect(r.updated.links).toMatchObject([{ id: 'n1', deleted: true }]);
    expect(r.changeset.summary).toBe('Revirtió: Vinculó «A» → «B»');
  });

  it('de un link borrado lo restaura y vuelve a empujar si hace falta', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-05', '2026-03-07')], [link('A', 'B')]);
    const h = run(s1, [
      { type: 'delete-link', id: 'A>B' },
      { type: 'move-task', id: 'A', days: 3 },
    ]);
    const r = expectOk(h.revert(h.changesets[0]));
    expect(r.changeset.changes.map((c) => [c.entity, c.id, c.op])).toEqual([
      ['task', 'B', 'update'],
      ['link', 'A>B', 'update'],
    ]);
    expect(datesOf(next(h.state, r), 'B')).toEqual(['2026-03-08', '2026-03-10']);
    expect(r.changeset.summary).toBe('Revirtió: Desvinculó «A» → «B»');
  });

  it('se rechaza si restaurar formaría un ciclo', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-05', '2026-03-07')], [link('A', 'B')]);
    const h = run(s1, [
      { type: 'delete-link', id: 'A>B' },
      { type: 'create-link', source: 'B', target: 'A' },
    ]);
    expectError(h.revert(h.changesets[0]), 'cycle');
  });

  it('se rechaza si la fase de una tarea restaurada sigue borrada', () => {
    const s1 = state([
      summary('S', '2026-03-02', '2026-03-09'),
      task('C1', '2026-03-02', '2026-03-05', { parent: 'S' }),
      task('C2', '2026-03-05', '2026-03-09', { parent: 'S' }),
    ]);
    const h = run(s1, [
      { type: 'delete-task', id: 'C1' },
      { type: 'delete-task', id: 'S' },
    ]);
    expectError(h.revert(h.changesets[0]), 'invalid-parent');
    // Revertir primero el borrado de la fase y después el de la tarea sí funciona.
    const s3 = next(h.state, h.revert(h.changesets[1]));
    const r = expectOk(revert(h.changesets[0] as ChangesetDraft, s3, h.ctx));
    expect(next(s3, r).tasks.get('C1')?.deleted).toBe(false);
  });

  it('no restaura links hacia tareas que siguen borradas', () => {
    const s1 = state([task('X', '2026-03-02', '2026-03-05'), task('Y', '2026-03-05', '2026-03-07')], [link('X', 'Y')]);
    const h = run(s1, [
      { type: 'delete-task', id: 'X' },
      { type: 'delete-task', id: 'Y' },
    ]);
    const r = expectOk(h.revert(h.changesets[0]));
    expect(r.changeset.changes.map((c) => [c.id, c.op])).toEqual([['X', 'update']]);
    expect(next(h.state, r).links.get('X>Y')?.deleted).toBe(true);
  });

  it('revertir dos veces lo mismo: la segunda no tiene cambios', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05')]);
    const h = run(s1, [{ type: 'move-task', id: 'A', days: 3 }]);
    const s2 = next(h.state, h.revert(h.changesets[0]));
    expectError(revert(h.changesets[0] as ChangesetDraft, s2, h.ctx), 'no-changes');
  });

  it('de un reparent vuelve a la fase anterior y recalcula ambas', () => {
    const s1 = state([
      summary('S1', '2026-03-02', '2026-03-09'),
      task('X', '2026-03-02', '2026-03-05', { parent: 'S1', sort: 1 }),
      task('Y', '2026-03-05', '2026-03-09', { parent: 'S1', sort: 2 }),
      summary('S2', '2026-03-10', '2026-03-12'),
      task('Z', '2026-03-10', '2026-03-12', { parent: 'S2' }),
    ]);
    const h = run(s1, [{ type: 'update-task', id: 'X', fields: { parent: 'S2' } }]);
    const s3 = next(h.state, h.revert(h.changesets[0]));
    expect([...s3.tasks.values()]).toEqual([...s1.tasks.values()]);
  });

  it('de un cambio de tipo restaura el tipo y las fechas', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05')]);
    const h = run(s1, [{ type: 'update-task', id: 'A', fields: { type: 'milestone' } }]);
    const s3 = next(h.state, h.revert(h.changesets[0]));
    expect(s3.tasks.get('A')).toEqual(s1.tasks.get('A'));
  });

  it('solo revierte los campos que cambió el changeset original', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05')]);
    const h = run(s1, [
      { type: 'move-task', id: 'A', days: 3 },
      { type: 'update-task', id: 'A', fields: { text: 'Nuevo' } },
    ]);
    const s3 = next(h.state, h.revert(h.changesets[0]));
    expect(s3.tasks.get('A')).toMatchObject({ text: 'Nuevo', start: '2026-03-02', end: '2026-03-05' });
  });

  it('normaliza fechas que quedarían inválidas para el tipo actual', () => {
    // Movida y después convertida en hito: al revertir el movimiento sigue siendo hito.
    const s1 = state([task('A', '2026-03-02', '2026-03-05')]);
    const h = run(s1, [
      { type: 'move-task', id: 'A', days: 3 },
      { type: 'update-task', id: 'A', fields: { type: 'milestone' } },
    ]);
    expect(detectConflicts(h.changesets[0] as ChangesetDraft, h.state)).toMatchObject([{ id: 'A', fields: ['end', 'type'] }]);
    expect(datesOf(next(h.state, h.revert(h.changesets[0])), 'A')).toEqual(['2026-03-02', '2026-03-02']);

    // Convertida en hito y después movida: al revertir vuelve a ser tarea con su duración original.
    const h2 = run(s1, [
      { type: 'update-task', id: 'A', fields: { type: 'milestone' } },
      { type: 'move-task', id: 'A', days: 8 },
    ]);
    const s4 = next(h2.state, h2.revert(h2.changesets[0]));
    expect(s4.tasks.get('A')).toMatchObject({ type: 'task', start: '2026-03-10', end: '2026-03-13' });
  });

  it('un changeset que referencia una tarea que no existe', () => {
    const cs: ChangesetDraft = {
      id: 'cs',
      project: 'p1',
      user: 'u1',
      summary: 'x',
      reverts: null,
      changes: [
        {
          entity: 'task',
          id: 'ghost',
          op: 'update',
          before: { ...task('ghost', '2026-03-02', '2026-03-03'), text: 'a' },
          after: { ...task('ghost', '2026-03-02', '2026-03-03'), text: 'b' },
        },
      ],
    };
    expectError(revert(cs, state([]), makeCtx()), 'not-found');
  });

  it('se rechaza si volver a la fase anterior la metería dentro de sí misma', () => {
    // X sale de S; después S pasa a estar dentro de X. Volver a meter X en S sería circular.
    const s1 = state([
      summary('S', '2026-03-02', '2026-03-03'),
      summary('X', '2026-03-02', '2026-03-03', { parent: 'S' }),
      task('C', '2026-03-02', '2026-03-03', { parent: 'X' }),
    ]);
    const h = run(s1, [
      { type: 'update-task', id: 'X', fields: { parent: null } },
      { type: 'update-task', id: 'S', fields: { parent: 'X' } },
    ]);
    const r = h.revert(h.changesets[0]);
    expectError(r, 'hierarchy-cycle');
    expect(r.ok ? '' : r.error.message).toMatch(/^No se puede revertir: /);
  });

  it('revertir el movimiento de un hito', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05'), task('M', '2026-03-05', '2026-03-05', { type: 'milestone' })]);
    const h = run(s1, [{ type: 'move-task', id: 'M', days: 2 }]);
    expect(datesOf(next(h.state, h.revert(h.changesets[0])), 'M')).toEqual(['2026-03-05', '2026-03-05']);
  });

  it('un cambio sin after restaura todos los campos del before', () => {
    const before = task('A', '2026-03-02', '2026-03-05', { text: 'Viejo' });
    const s = state([task('A', '2026-03-04', '2026-03-09', { text: 'Nuevo', progress: 30 })]);
    const cs: ChangesetDraft = {
      id: 'cs',
      project: 'p1',
      user: 'u1',
      summary: 'x',
      reverts: null,
      changes: [{ entity: 'task', id: 'A', op: 'update', before: data(before), after: null }],
    };
    const s2 = next(s, revert(cs, s, makeCtx()));
    expect(s2.tasks.get('A')).toMatchObject({ text: 'Viejo', start: '2026-03-02', end: '2026-03-05', progress: 0 });
  });

  it('links que ya no están en el estado', () => {
    const active = toLinkData(link('A', 'B'));
    const meta = { id: 'cs', project: 'p1', user: 'u1', summary: 'x', reverts: null };
    const restored: ChangesetDraft = {
      ...meta,
      changes: [{ entity: 'link', id: 'A>B', op: 'update', before: { ...active, deleted: true }, after: active }],
    };
    expectError(revert(restored, state([]), makeCtx()), 'not-found');
    // Una creación que no está: no hay nada que deshacer.
    const created: ChangesetDraft = {
      ...meta,
      changes: [{ entity: 'link', id: 'A>B', op: 'create', before: null, after: active }],
    };
    expectError(revert(created, state([]), makeCtx()), 'no-changes');
  });

  it('revertir un revert rehace el cambio', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-05')]);
    const h = run(s1, [{ type: 'move-task', id: 'A', days: 3 }]);
    const rv = expectOk(h.revert(h.changesets[0]));
    const s2 = next(h.state, rv);
    const redo = expectOk(revert(rv.changeset, s2, h.ctx));
    expect(redo.changeset.summary).toBe('Revirtió: Revirtió: Movió «A» +3 días');
    expect(datesOf(next(s2, redo), 'A')).toEqual(['2026-03-05', '2026-03-08']);
  });

  it('deshacer y rehacer un movimiento con cascada vuelve todo a su lugar y lo repite', () => {
    const s1 = state(
      [task('A', '2026-03-02', '2026-03-04'), task('B', '2026-03-04', '2026-03-06'), task('C', '2026-03-06', '2026-03-08')],
      [link('A', 'B'), link('B', 'C')],
    );
    const h = run(s1, [{ type: 'move-task', id: 'A', days: 5 }]);
    const moved = h.changesets[0]!;
    expect(moved.changes.map((c) => c.id)).toEqual(['A', 'B', 'C']);
    const pushed = ['A', 'B', 'C'].map((id) => datesOf(h.state, id));

    const undone = expectOk(revert(moved, h.state, h.ctx));
    const s2 = next(h.state, undone);
    expect(['A', 'B', 'C'].map((id) => datesOf(s2, id))).toEqual(['A', 'B', 'C'].map((id) => datesOf(s1, id)));

    const redone = expectOk(revert(undone.changeset, s2, h.ctx));
    expect(['A', 'B', 'C'].map((id) => datesOf(next(s2, redone), id))).toEqual(pushed);
  });

  it('una creación que ya fue borrada no genera cambios', () => {
    const s1 = state([]);
    const h = run(s1, [
      { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02' } },
      { type: 'delete-task', id: 'n1' },
    ]);
    expectError(h.revert(h.changesets[0]), 'no-changes');
  });
});
