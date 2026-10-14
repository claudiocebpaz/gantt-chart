import { describe, expect, it } from 'vitest';
import { applyUpdated, buildChangeset, createState, toLinkData, toTaskData } from '@core/domain';
import { data, link, makeCtx, state, summary, task } from './helpers';

describe('buildChangeset', () => {
  it('null si no hay diferencias, aunque los objetos sean otros', () => {
    const A = task('A', '2026-03-02', '2026-03-03');
    const s1 = state([A], [link('A', 'A')]);
    const s2 = state([{ ...A }], [link('A', 'A')]);
    expect(buildChangeset(s1, s2, { project: 'p1', summary: 'x' }, makeCtx())).toBeNull();
  });

  it('ignora cambios solo de version', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-03')]);
    const s2 = state([task('A', '2026-03-02', '2026-03-03', { version: 9 })]);
    expect(buildChangeset(s1, s2, { project: 'p1', summary: 'x' }, makeCtx())).toBeNull();
  });

  it('detecta create, update, restore y delete, con orden estable', () => {
    const A = task('A', '2026-03-02', '2026-03-03');
    const B = task('B', '2026-03-02', '2026-03-03', { deleted: true });
    const Z = task('Z', '2026-03-02', '2026-03-03');
    const s1 = state([Z, B, A], [link('A', 'Z')]);
    const zz = summary('zz', '2026-03-02', '2026-03-03', { version: 0 });
    const aa = task('aa', '2026-03-02', '2026-03-03', { parent: 'zz', version: 0 });
    const k = link('A', 'B', { id: 'k', version: 0 });
    const s2 = state(
      [{ ...Z, deleted: true }, { ...B, deleted: false }, { ...A, text: 'A2' }, aa, zz],
      [link('A', 'Z', { deleted: true }), k],
    );
    const built = buildChangeset(s1, s2, { project: 'p1', summary: 'Algo', reverts: 'cs0' }, makeCtx());
    expect(built).not.toBeNull();
    const { changeset, updated } = built ?? { changeset: null, updated: null };
    expect(changeset).toMatchObject({ id: 'n1', project: 'p1', user: 'u1', summary: 'Algo', reverts: 'cs0' });
    expect(changeset?.changes.map((c) => [c.entity, c.id, c.op])).toEqual([
      ['task', 'zz', 'create'],
      ['task', 'aa', 'create'],
      ['task', 'A', 'update'],
      ['task', 'B', 'update'],
      ['task', 'Z', 'delete'],
      ['link', 'A>Z', 'delete'],
      ['link', 'k', 'create'],
    ]);
    expect(changeset?.changes[0]).toEqual({ entity: 'task', id: 'zz', op: 'create', before: null, after: data(zz) });
    expect(changeset?.changes[3]).toMatchObject({ before: { deleted: true }, after: { deleted: false } });
    expect(updated?.tasks.map((t) => t.id)).toEqual(['zz', 'aa', 'A', 'B', 'Z']);
    expect(updated?.links.map((l) => l.id)).toEqual(['A>Z', 'k']);
  });

  it('con una jerarquía circular (datos inválidos) termina y ordena por id', () => {
    const s2 = state([
      summary('Y', '2026-03-02', '2026-03-03', { parent: 'X' }),
      summary('X', '2026-03-02', '2026-03-03', { parent: 'Y' }),
    ]);
    const built = buildChangeset(state([]), s2, { project: 'p1', summary: 'x' }, makeCtx());
    expect(built?.changeset.changes.map((c) => c.id)).toEqual(['X', 'Y']);
  });

  it('una entidad que desaparece del estado no genera cambio', () => {
    const s1 = state([task('A', '2026-03-02', '2026-03-03')]);
    expect(buildChangeset(s1, state([]), { project: 'p1', summary: 'x' }, makeCtx())).toBeNull();
  });

  it('reverts es null por defecto', () => {
    const s1 = state([]);
    const s2 = state([task('A', '2026-03-02', '2026-03-03')]);
    expect(buildChangeset(s1, s2, { project: 'p1', summary: 'x' }, makeCtx())?.changeset.reverts).toBeNull();
  });
});

describe('toTaskData / toLinkData', () => {
  it('quitan version', () => {
    expect(toTaskData(task('A', '2026-03-02', '2026-03-03'))).not.toHaveProperty('version');
    expect(toLinkData(link('A', 'B'))).toEqual({ id: 'A>B', project: 'p1', source: 'A', target: 'B', type: 'e2s', deleted: false });
  });
});

describe('createState / applyUpdated', () => {
  it('arma el estado desde arrays', () => {
    const s = createState([task('A', '2026-03-02', '2026-03-03')], [link('A', 'B')]);
    expect([...s.tasks.keys()]).toEqual(['A']);
    expect([...s.links.keys()]).toEqual(['A>B']);
    expect(createState().tasks.size).toBe(0);
  });

  it('aplica entidades nuevas y cambiadas sin modificar el original', () => {
    const s = createState([task('A', '2026-03-02', '2026-03-03')]);
    const s2 = applyUpdated(s, {
      tasks: [task('A', '2026-03-05', '2026-03-06'), task('B', '2026-03-02', '2026-03-03')],
      links: [link('A', 'B')],
    });
    expect(s.tasks.get('A')?.start).toBe('2026-03-02');
    expect(s.tasks.has('B')).toBe(false);
    expect(s2.tasks.get('A')?.start).toBe('2026-03-05');
    expect([...s2.tasks.keys()]).toEqual(['A', 'B']);
    expect(s2.links.get('A>B')).toBeDefined();
  });
});
