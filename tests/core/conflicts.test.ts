import { describe, expect, it } from 'vitest';
import { applyAction, type ChangesetDraft, detectConflicts, toLinkData } from '@core/domain';
import { data, expectOk, link, makeCtx, next, state, task } from './helpers';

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
