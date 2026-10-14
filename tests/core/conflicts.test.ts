import { describe, expect, it } from 'vitest';
import { applyAction, type ChangesetDraft, detectConflicts, revert, toLinkData, toTaskData } from '@core/domain';
import { data, expectOk, link, makeCtx, next, state, summary, task } from './helpers';

describe('detectConflicts', () => {
  it('una entidad que ya no está en el estado', () => {
    const cs: ChangesetDraft = {
      id: 'cs',
      project: 'p1',
      user: 'u1',
      summary: 'x',
      reverts: null,
      changes: [
        {
          entity: 'task',
          id: 'X',
          op: 'create',
          before: null,
          after: data(task('X', '2026-03-02', '2026-03-03')),
        },
      ],
    };
    expect(detectConflicts(cs, state([]))).toEqual([
      { entity: 'task', id: 'X', fields: [], expected: data(task('X', '2026-03-02', '2026-03-03')), current: null },
    ]);
  });

  it('un link borrado después', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-03'), task('B', '2026-03-05', '2026-03-06')]);
    const r = expectOk(applyAction(s1, { type: 'create-link', source: 'A', target: 'B' }, makeCtx()));
    const s2 = next(s1, r);
    const s3 = next(s2, applyAction(s2, { type: 'delete-link', id: 'n1' }, makeCtx()));
    expect(detectConflicts(r.changeset, s3)).toMatchObject([{ entity: 'link', id: 'n1', fields: ['deleted'] }]);
  });

  it('una tarea creada y renombrada después', () => {
    const s1 = state([]);
    const r = expectOk(applyAction(s1, { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02' } }, makeCtx()));
    const s2 = next(s1, r);
    const s3 = next(s2, applyAction(s2, { type: 'update-task', id: 'n1', fields: { text: 'Y' } }, makeCtx()));
    expect(detectConflicts(r.changeset, s3)).toMatchObject([{ entity: 'task', id: 'n1', fields: ['text'] }]);
  });

  it('un link que ya no está en el estado', () => {
    const cs: ChangesetDraft = {
      id: 'cs',
      project: 'p1',
      user: 'u1',
      summary: 'x',
      reverts: null,
      changes: [{ entity: 'link', id: 'A>B', op: 'create', before: null, after: toLinkData(link('A', 'B')) }],
    };
    expect(detectConflicts(cs, state([]))).toMatchObject([{ entity: 'link', id: 'A>B', fields: [], current: null }]);
  });

  it('ignora cambios sin after y entidades iguales', () => {
    const cs: ChangesetDraft = {
      id: 'cs',
      project: 'p1',
      user: 'u1',
      summary: 'x',
      reverts: null,
      changes: [
        { entity: 'task', id: 'A', op: 'update', before: null, after: null },
        { entity: 'link', id: 'A>B', op: 'update', before: null, after: null },
        { entity: 'link', id: 'A>B', op: 'update', before: null, after: toLinkData(link('A', 'B')) },
      ],
    };
    expect(detectConflicts(cs, state([], [link('A', 'B')]))).toEqual([]);
  });
});

describe('detectConflicts: lo que revertir borraría por arrastre', () => {
  /**
   * 1. U1 crea la fase X; 2. U2 crea una hija dentro de X (mismas fechas: X no cambia);
   * 3. U2 crea la tarea Y y el link X→Y. Revertir el paso 1 borra X, su hija y el link.
   */
  function scenario() {
    const ctx = makeCtx();
    const s0 = state([]);
    const createX = expectOk(
      applyAction(
        s0,
        { type: 'create-task', task: { project: 'p1', text: 'X', type: 'summary', start: '2026-03-02', end: '2026-03-05' } },
        ctx,
      ),
    );
    const s1 = next(s0, createX);
    const x = createX.changeset.changes[0]!.id;
    const child = expectOk(
      applyAction(
        s1,
        { type: 'create-task', task: { project: 'p1', text: 'Hija', start: '2026-03-02', end: '2026-03-05', parent: x } },
        ctx,
      ),
    );
    const s2 = next(s1, child);
    // X no cambia al sumar la hija (mismas fechas): el changeset solo trae la creación.
    expect(child.changeset.changes).toHaveLength(1);
    const childId = child.changeset.changes[0]!.id;
    const y = expectOk(applyAction(s2, { type: 'create-task', task: { project: 'p1', text: 'Y', start: '2026-03-05' } }, ctx));
    const s3 = next(s2, y);
    const yId = y.changeset.changes[0]!.id;
    const l = expectOk(applyAction(s3, { type: 'create-link', source: x, target: yId }, ctx));
    const s4 = next(s3, l);
    const linkId = l.changeset.changes.find((c) => c.entity === 'link')!.id;
    return { createX, x, childId, linkId, state: s4 };
  }

  it('reporta la hija y el link creados después como borrados colaterales', () => {
    const { createX, childId, linkId, state: s } = scenario();
    const child = toTaskData(s.tasks.get(childId)!);
    const lnk = toLinkData(s.links.get(linkId)!);
    expect(detectConflicts(createX.changeset, s)).toEqual([
      { entity: 'task', id: childId, fields: ['deleted'], expected: { ...child, deleted: true }, current: child, collateral: true },
      { entity: 'link', id: linkId, fields: ['deleted'], expected: { ...lnk, deleted: true }, current: lnk, collateral: true },
    ]);
  });

  it('coincide con lo que revert desactiva fuera del changeset original', () => {
    const { createX, x, childId, linkId, state: s } = scenario();
    const r = expectOk(revert(createX.changeset, s, makeCtx()));
    const deactivated = [...r.updated.tasks, ...r.updated.links].filter((e) => e.deleted).map((e) => e.id);
    expect(deactivated.sort()).toEqual([x, childId, linkId].sort());
    const collateral = detectConflicts(createX.changeset, s, makeCtx())
      .filter((c) => c.collateral)
      .map((c) => c.id);
    expect(collateral.sort()).toEqual([childId, linkId].sort());
  });

  it('lo que venía en el mismo changeset o ya estaba borrado no es colateral', () => {
    // Borrar F arrastra a H en el mismo changeset: revertir ese borrado restaura, no borra nada.
    const s0 = state([summary('F', '2026-03-02', '2026-03-05'), task('H', '2026-03-02', '2026-03-05', { parent: 'F' })]);
    const del = expectOk(applyAction(s0, { type: 'delete-task', id: 'F' }, makeCtx()));
    expect(detectConflicts(del.changeset, next(s0, del))).toEqual([]);

    // Una hija que otro ya borró no se reporta (revertir no la toca).
    const { createX, childId, linkId, state: s } = scenario();
    const s2 = next(s, applyAction(s, { type: 'delete-task', id: childId }, makeCtx()));
    expect(detectConflicts(createX.changeset, s2).map((c) => c.id)).toEqual([linkId]);
  });

  it('si revertir no cambiaría nada, solo quedan los conflictos directos', () => {
    const { createX, x, state: s } = scenario();
    // La fase X ya no existe en el estado: revert no tiene nada que deshacer y no borra nada por arrastre.
    const tasks = new Map(s.tasks);
    tasks.delete(x);
    const conflicts = detectConflicts(createX.changeset, { ...s, tasks });
    expect(conflicts).toMatchObject([{ entity: 'task', id: x, fields: [], current: null }]);
    expect(conflicts.some((c) => c.collateral)).toBe(false);
  });
});
