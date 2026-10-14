// Casos de test obligatorios (prompt, sección 5.3). Cada `describe` lleva el número del caso.
import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  applyAction,
  detectConflicts,
  diffCalendarDays,
  fromDisplayEnd,
  propagate,
  revert,
  toDisplayEnd,
  topologicalOrder,
  wouldCreateCycle,
} from '@core/domain';
import {
  data,
  datesOf,
  expectError,
  expectOk,
  link,
  makeCtx,
  milestone,
  next,
  snapshot,
  spyCalendar,
  state,
  summary,
  task,
  updatedIds,
} from './helpers';

/** A→B→C encadenadas sin holgura. */
function chain() {
  return state(
    [
      task('A', '2026-03-02', '2026-03-05'),
      task('B', '2026-03-05', '2026-03-07'),
      task('C', '2026-03-07', '2026-03-10'),
    ],
    [link('A', 'B'), link('B', 'C')],
  );
}

describe('5.3 · 1. Cadena A→B→C', () => {
  it('mover A +3 empuja B y C +3', () => {
    const s = chain();
    const r = expectOk(propagate(s, { id: 'A', fields: { start: '2026-03-05', end: '2026-03-08' } }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'A')).toEqual(['2026-03-05', '2026-03-08']);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-08', '2026-03-10']);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-10', '2026-03-13']);
    expect(updatedIds(r.updated)).toEqual({ tasks: ['A', 'B', 'C'], links: [] });
  });

  it('la acción move-task da el mismo resultado', () => {
    const s = chain();
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'A', days: 3 }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-08', '2026-03-10']);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-10', '2026-03-13']);
  });
});

describe('5.3 · 2. Mover hacia atrás', () => {
  it('mover A hacia atrás no mueve a nadie', () => {
    const s = chain();
    const r = expectOk(propagate(s, { id: 'A', fields: { start: '2026-02-27', end: '2026-03-02' } }, makeCtx()));
    expect(updatedIds(r.updated)).toEqual({ tasks: ['A'], links: [] });
    expect(r.changeset.changes).toHaveLength(1);
    expect(r.changeset.summary).toBe('Movió «A» -3 días');
    const s2 = next(s, r);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-05', '2026-03-07']);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-07', '2026-03-10']);
  });
});

describe('5.3 · 3. Alargar A', () => {
  it('sin holgura, empuja a B (y a C)', () => {
    const s = chain();
    const r = expectOk(propagate(s, { id: 'A', fields: { end: '2026-03-07' } }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'A')).toEqual(['2026-03-02', '2026-03-07']);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-07', '2026-03-09']);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-09', '2026-03-12']);
    expect(r.changeset.summary).toBe('Cambió la duración de «A» a 5 días (afectó 2 tareas)');
  });

  it('con holgura suficiente, B no se mueve', () => {
    const s = state(
      [
        task('A', '2026-03-02', '2026-03-05'),
        task('B', '2026-03-09', '2026-03-11'),
        task('C', '2026-03-11', '2026-03-14'),
      ],
      [link('A', 'B'), link('B', 'C')],
    );
    const r = expectOk(propagate(s, { id: 'A', fields: { end: '2026-03-07' } }, makeCtx()));
    expect(updatedIds(r.updated).tasks).toEqual(['A']);
  });

  it('con holgura parcial, B se mueve solo lo que falta', () => {
    const s = state(
      [
        task('A', '2026-03-02', '2026-03-05'),
        task('B', '2026-03-06', '2026-03-08'),
        task('C', '2026-03-08', '2026-03-11'),
      ],
      [link('A', 'B'), link('B', 'C')],
    );
    const r = expectOk(propagate(s, { id: 'A', fields: { end: '2026-03-08' } }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-08', '2026-03-10']);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-10', '2026-03-13']);
  });
});

describe('5.3 · 4. Diamante A→C, B→C', () => {
  const diamond = () =>
    state(
      [
        task('A', '2026-03-02', '2026-03-05'),
        task('B', '2026-03-02', '2026-03-08'),
        task('C', '2026-03-08', '2026-03-10'),
      ],
      [link('A', 'C'), link('B', 'C')],
    );

  it('si A sigue terminando antes que B, C no se mueve', () => {
    const r = expectOk(applyAction(diamond(), { type: 'move-task', id: 'A', days: 2 }, makeCtx()));
    expect(updatedIds(r.updated).tasks).toEqual(['A']);
  });

  it('C arranca después de la última predecesora (A pasa a ser la última)', () => {
    const s = diamond();
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'A', days: 5 }, makeCtx()));
    expect(datesOf(s2, 'C')).toEqual(['2026-03-10', '2026-03-12']);
  });

  it('C arranca después de la última predecesora (B)', () => {
    const s = diamond();
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'B', days: 1 }, makeCtx()));
    expect(datesOf(s2, 'C')).toEqual(['2026-03-09', '2026-03-11']);
  });
});

describe('5.3 · 5. Diamante doble', () => {
  // A→B, A→C, B→D, C→D, D→E. D dura 7 días (duración única para contarla en el calendario espía).
  const doubleDiamond = () =>
    state(
      [
        task('A', '2026-03-02', '2026-03-03'),
        task('B', '2026-03-03', '2026-03-05'),
        task('C', '2026-03-03', '2026-03-07'),
        task('D', '2026-03-07', '2026-03-14'),
        task('E', '2026-03-14', '2026-03-17'),
      ],
      [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D'), link('D', 'E')],
    );

  it('D se procesa una sola vez y arranca después de la última predecesora', () => {
    const s = doubleDiamond();
    const spy = spyCalendar();
    const ctx = { ...makeCtx(), calendar: spy.calendar };
    const r = expectOk(propagate(s, { id: 'A', fields: { start: '2026-03-05', end: '2026-03-06' } }, ctx));
    // D (7 días) se reprograma exactamente una vez.
    expect(spy.endForCalls.filter((d) => d === 7)).toHaveLength(1);
    const s2 = next(s, r);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-06', '2026-03-08']);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-06', '2026-03-10']);
    expect(datesOf(s2, 'D')).toEqual(['2026-03-10', '2026-03-17']);
    expect(datesOf(s2, 'E')).toEqual(['2026-03-17', '2026-03-20']);
    expect(updatedIds(r.updated).tasks).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('el orden topológico tiene a D una vez, después de B y C y antes de E', () => {
    const order = topologicalOrder(doubleDiamond());
    expect(order).not.toBeNull();
    const o = order ?? [];
    expect(o.filter((id) => id === 'D')).toHaveLength(1);
    expect(o.indexOf('D')).toBeGreaterThan(o.indexOf('B'));
    expect(o.indexOf('D')).toBeGreaterThan(o.indexOf('C'));
    expect(o.indexOf('E')).toBeGreaterThan(o.indexOf('D'));
    expect(o.indexOf('A')).toBe(0);
  });
});

describe('5.3 · 6. Ciclos', () => {
  it('A→B→C→A se rechaza', () => {
    const s = chain();
    expect(wouldCreateCycle(s, 'C', 'A')).toMatchObject({ code: 'cycle' });
    expectError(applyAction(s, { type: 'create-link', source: 'C', target: 'A' }, makeCtx()), 'cycle');
  });

  it('un link redundante sin ciclo se permite', () => {
    expect(wouldCreateCycle(chain(), 'A', 'C')).toBeNull();
  });

  it('un link a sí misma se rechaza', () => {
    expect(wouldCreateCycle(chain(), 'A', 'A')).toMatchObject({ code: 'self-link' });
  });
});

describe('5.3 · 7. Link entre una tarea y su summary', () => {
  const nested = () =>
    state([
      summary('R', '2026-03-02', '2026-03-05'),
      summary('S', '2026-03-02', '2026-03-05', { parent: 'R' }),
      task('T', '2026-03-02', '2026-03-05', { parent: 'S' }),
    ]);

  it('tarea → su summary se rechaza', () => {
    expect(wouldCreateCycle(nested(), 'T', 'S')).toMatchObject({ code: 'link-to-ancestor' });
    expectError(applyAction(nested(), { type: 'create-link', source: 'T', target: 'S' }, makeCtx()), 'link-to-ancestor');
  });

  it('summary → su tarea se rechaza', () => {
    expect(wouldCreateCycle(nested(), 'S', 'T')).toMatchObject({ code: 'link-to-ancestor' });
  });

  it('también con ancestros más lejanos', () => {
    expect(wouldCreateCycle(nested(), 'T', 'R')).toMatchObject({ code: 'link-to-ancestor' });
    expect(wouldCreateCycle(nested(), 'R', 'T')).toMatchObject({ code: 'link-to-ancestor' });
  });
});

/** S (fase) con C1 y C2 adentro. */
function phase() {
  return state([
    summary('S', '2026-03-02', '2026-03-09'),
    task('C1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
    task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
  ]);
}

describe('5.3 · 8. Mover una hija recalcula la summary', () => {
  it('hacia adelante extiende el fin de la fase', () => {
    const s = phase();
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'C2', days: 3 }, makeCtx()));
    expect(updatedIds(r.updated).tasks).toEqual(['C2', 'S']);
    expect(datesOf(next(s, r), 'S')).toEqual(['2026-03-02', '2026-03-12']);
  });

  it('hacia atrás adelanta el inicio de la fase', () => {
    const s = phase();
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'C1', days: -2 }, makeCtx()));
    expect(datesOf(next(s, r), 'S')).toEqual(['2026-02-28', '2026-03-09']);
  });
});

describe('5.3 · 9. Mover una summary', () => {
  const withSuccessors = () =>
    state(
      [
        summary('S', '2026-03-02', '2026-03-09'),
        task('C1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
        task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
        task('X', '2026-03-09', '2026-03-11'),
        task('Y', '2026-03-11', '2026-03-12'),
        task('Z', '2026-03-02', '2026-03-03'),
      ],
      [link('C2', 'X'), link('X', 'Y')],
    );

  it('mueve las hijas con el mismo delta y propaga a las sucesoras de las hijas', () => {
    const s = withSuccessors();
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'S', days: 2 }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'S')).toEqual(['2026-03-04', '2026-03-11']);
    expect(datesOf(s2, 'C1')).toEqual(['2026-03-04', '2026-03-07']);
    expect(datesOf(s2, 'C2')).toEqual(['2026-03-07', '2026-03-11']);
    expect(datesOf(s2, 'X')).toEqual(['2026-03-11', '2026-03-13']);
    expect(datesOf(s2, 'Y')).toEqual(['2026-03-13', '2026-03-14']);
    expect(updatedIds(r.updated).tasks).toEqual(['C1', 'C2', 'S', 'X', 'Y']);
    expect(r.changeset.summary).toBe('Movió «S» +2 días (afectó 4 tareas)');
  });

  it('propagate sobre la summary (arrastre de la barra) hace lo mismo', () => {
    const s = withSuccessors();
    const r = expectOk(propagate(s, { id: 'S', fields: { start: '2026-03-04', end: '2026-03-11' } }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'C1')).toEqual(['2026-03-04', '2026-03-07']);
    expect(datesOf(s2, 'Y')).toEqual(['2026-03-13', '2026-03-14']);
  });
});

describe('5.3 · 10. Summaries anidadas', () => {
  it('recalculan hasta la raíz', () => {
    const s = state([
      summary('R', '2026-03-02', '2026-03-09'),
      summary('S', '2026-03-02', '2026-03-05', { parent: 'R', sort: 1 }),
      task('C', '2026-03-02', '2026-03-05', { parent: 'S' }),
      task('D', '2026-03-05', '2026-03-09', { parent: 'R', sort: 2 }),
    ]);
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'C', days: 6 }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'C')).toEqual(['2026-03-08', '2026-03-11']);
    expect(datesOf(s2, 'S')).toEqual(['2026-03-08', '2026-03-11']);
    expect(datesOf(s2, 'R')).toEqual(['2026-03-05', '2026-03-11']);
    expect(updatedIds(r.updated).tasks).toEqual(['C', 'R', 'S']);
  });
});

describe('5.3 · 11. Milestone como predecesora y sucesora', () => {
  const withMilestone = () =>
    state(
      [task('A', '2026-03-02', '2026-03-05'), milestone('M', '2026-03-05'), task('B', '2026-03-05', '2026-03-07')],
      [link('A', 'M'), link('M', 'B')],
    );

  it('empujar la milestone conserva duración 0 y empuja a su sucesora', () => {
    const s = withMilestone();
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'A', days: 2 }, makeCtx()));
    expect(datesOf(s2, 'M')).toEqual(['2026-03-07', '2026-03-07']);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-07', '2026-03-09']);
  });

  it('mover la milestone empuja a su sucesora', () => {
    const s = withMilestone();
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'M', days: 1 }, makeCtx()));
    expect(datesOf(s2, 'M')).toEqual(['2026-03-06', '2026-03-06']);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-06', '2026-03-08']);
  });
});

describe('5.3 · 12. Las tareas borradas no participan', () => {
  it('ni como sucesoras, ni por links borrados, ni en el cálculo de la fase', () => {
    const s = state(
      [
        task('A', '2026-03-02', '2026-03-05'),
        task('B', '2026-03-05', '2026-03-07', { deleted: true }),
        task('C', '2026-03-05', '2026-03-08'),
        task('D', '2026-03-07', '2026-03-09'),
        summary('S', '2026-03-02', '2026-03-05'),
        task('K', '2026-03-02', '2026-03-05', { parent: 'S' }),
        task('Kd', '2026-03-01', '2026-03-20', { parent: 'S', deleted: true }),
      ],
      [link('A', 'B'), link('A', 'C', { deleted: true }), link('B', 'D')],
    );
    const r1 = expectOk(applyAction(s, { type: 'move-task', id: 'A', days: 3 }, makeCtx()));
    expect(updatedIds(r1.updated)).toEqual({ tasks: ['A'], links: [] });

    const r2 = expectOk(applyAction(s, { type: 'move-task', id: 'K', days: 1 }, makeCtx()));
    expect(datesOf(next(s, r2), 'S')).toEqual(['2026-03-03', '2026-03-06']);
    expect(updatedIds(r2.updated).tasks).toEqual(['K', 'S']);
  });
});

describe('5.3 · 13. Changeset de una cascada', () => {
  it('tiene before/after correctos, sin version, y no toca la version de las entidades', () => {
    const s = chain();
    const r = expectOk(propagate(s, { id: 'A', fields: { start: '2026-03-05', end: '2026-03-08' } }, makeCtx()));
    const A = s.tasks.get('A');
    const B = s.tasks.get('B');
    const C = s.tasks.get('C');
    if (!A || !B || !C) throw new Error('fixture');
    expect(r.changeset).toEqual({
      id: 'n1',
      project: 'p1',
      user: 'u1',
      summary: 'Movió «A» +3 días (afectó 2 tareas)',
      reverts: null,
      changes: [
        { entity: 'task', id: 'A', op: 'update', before: data(A), after: { ...data(A), start: '2026-03-05', end: '2026-03-08' } },
        { entity: 'task', id: 'B', op: 'update', before: data(B), after: { ...data(B), start: '2026-03-08', end: '2026-03-10' } },
        { entity: 'task', id: 'C', op: 'update', before: data(C), after: { ...data(C), start: '2026-03-10', end: '2026-03-13' } },
      ],
    });
    for (const change of r.changeset.changes) {
      expect(change.before).not.toHaveProperty('version');
      expect(change.after).not.toHaveProperty('version');
    }
    expect(r.updated.tasks.map((t) => t.version)).toEqual([1, 1, 1]);
  });
});

describe('5.3 · 14. Revert de una cascada', () => {
  it('restaura todo en un changeset nuevo sin modificar el original', () => {
    const s1 = chain();
    const r1 = expectOk(propagate(s1, { id: 'A', fields: { start: '2026-03-05', end: '2026-03-08' } }, makeCtx()));
    const s2 = next(s1, r1);
    const original = snapshot(r1.changeset);

    const rv = expectOk(revert(r1.changeset, s2, makeCtx()));
    const s3 = next(s2, rv);
    for (const id of ['A', 'B', 'C']) expect(datesOf(s3, id)).toEqual(datesOf(s1, id));

    expect(rv.changeset.reverts).toBe(r1.changeset.id);
    expect(rv.changeset.summary).toBe('Revirtió: Movió «A» +3 días (afectó 2 tareas)');
    expect(rv.changeset.changes.map((c) => [c.id, c.op])).toEqual([
      ['A', 'update'],
      ['B', 'update'],
      ['C', 'update'],
    ]);
    const changeA = rv.changeset.changes[0];
    expect(changeA?.before).toMatchObject({ start: '2026-03-05', end: '2026-03-08' });
    expect(changeA?.after).toMatchObject({ start: '2026-03-02', end: '2026-03-05' });
    expect(snapshot(r1.changeset)).toBe(original);
  });
});

describe('5.3 · 15. Revert con conflicto', () => {
  it('detecta las entidades que cambiaron después y revierte igual si se pide', () => {
    const s1 = chain();
    const r1 = expectOk(propagate(s1, { id: 'A', fields: { start: '2026-03-05', end: '2026-03-08' } }, makeCtx()));
    const s2 = next(s1, r1);
    expect(detectConflicts(r1.changeset, s2)).toEqual([]);

    // Otro usuario mueve C después.
    const s3 = next(s2, applyAction(s2, { type: 'move-task', id: 'C', days: 2 }, makeCtx()));
    const conflicts = detectConflicts(r1.changeset, s3);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ entity: 'task', id: 'C', fields: ['start', 'end'] });
    expect(conflicts[0]?.current).toMatchObject({ start: '2026-03-12', end: '2026-03-15' });
    expect(conflicts[0]?.expected).toMatchObject({ start: '2026-03-10', end: '2026-03-13' });

    const s4 = next(s3, revert(r1.changeset, s3, makeCtx()));
    for (const id of ['A', 'B', 'C']) expect(datesOf(s4, id)).toEqual(datesOf(s1, id));
  });
});

describe('5.3 · 16. Revert de un borrado', () => {
  it('restaura la tarea, sus hijas y sus links en un solo changeset', () => {
    const s1 = state(
      [
        summary('S', '2026-03-02', '2026-03-09'),
        task('C1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
        task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
        task('X', '2026-02-25', '2026-03-02'),
        task('Y', '2026-03-09', '2026-03-10'),
        task('Z', '2026-03-09', '2026-03-12'),
      ],
      [link('X', 'C1'), link('C1', 'C2'), link('C2', 'Y'), link('S', 'Z'), link('X', 'Z')],
    );
    const del = expectOk(applyAction(s1, { type: 'delete-task', id: 'S' }, makeCtx()));
    expect(del.changeset.summary).toBe('Borró «S» y 2 tareas más');
    expect(del.changeset.changes.map((c) => [c.entity, c.id, c.op])).toEqual([
      ['task', 'C1', 'delete'],
      ['task', 'C2', 'delete'],
      ['task', 'S', 'delete'],
      ['link', 'C1>C2', 'delete'],
      ['link', 'C2>Y', 'delete'],
      ['link', 'S>Z', 'delete'],
      ['link', 'X>C1', 'delete'],
    ]);
    for (const change of del.changeset.changes) expect(change.after?.deleted).toBe(true);
    const s2 = next(s1, del);

    const rv = expectOk(revert(del.changeset, s2, makeCtx()));
    expect(rv.changeset.summary).toBe('Revirtió: Borró «S» y 2 tareas más');
    expect(rv.changeset.changes.map((c) => [c.id, c.op])).toEqual([
      ['C1', 'update'],
      ['C2', 'update'],
      ['S', 'update'],
      ['C1>C2', 'update'],
      ['C2>Y', 'update'],
      ['S>Z', 'update'],
      ['X>C1', 'update'],
    ]);
    const s3 = next(s2, rv);
    expect([...s3.tasks.values()]).toEqual([...s1.tasks.values()]);
    expect([...s3.links.values()]).toEqual([...s1.links.values()]);
  });
});

describe('5.3 · 17. Bordes de mes, año y horario de verano', () => {
  it('los tests corren en America/Santiago, donde 2026-09-06 no tiene 00:00', () => {
    expect(process.env.TZ).toBe('America/Santiago');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Santiago');
    // Con Date local, la medianoche del 6 de septiembre no existe: es la 01:00.
    expect(new Date(2026, 8, 6).getHours()).toBe(1);
  });

  it.each([
    ['2026-01-31', 1, '2026-02-01'],
    ['2026-02-28', 1, '2026-03-01'],
    ['2024-02-28', 1, '2024-02-29'],
    ['2024-02-29', 1, '2024-03-01'],
    ['2000-02-28', 1, '2000-02-29'],
    ['2100-02-28', 1, '2100-03-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2027-01-01', -1, '2026-12-31'],
    ['2026-09-05', 1, '2026-09-06'],
    ['2026-09-06', 1, '2026-09-07'],
    ['2026-04-04', 1, '2026-04-05'],
    ['2026-04-05', -1, '2026-04-04'],
  ])('addCalendarDays(%s, %i) = %s', (date, days, expected) => {
    expect(addCalendarDays(date, days)).toBe(expected);
  });

  it.each([
    ['2027-01-01', '2026-12-31', 1],
    ['2024-03-01', '2024-02-01', 29],
    ['2026-03-01', '2026-02-01', 28],
    ['2027-01-01', '2026-01-01', 365],
    ['2025-01-01', '2024-01-01', 366],
    ['2026-09-07', '2026-09-05', 2],
    ['2026-04-06', '2026-04-04', 2],
  ])('diffCalendarDays(%s, %s) = %i', (end, start, expected) => {
    expect(diffCalendarDays(end, start)).toBe(expected);
  });

  it('una cascada que cruza el cambio de horario conserva la duración', () => {
    const s = state(
      [task('A', '2026-09-03', '2026-09-06'), task('B', '2026-09-06', '2026-09-08')],
      [link('A', 'B')],
    );
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'A', days: 1 }, makeCtx()));
    expect(datesOf(s2, 'A')).toEqual(['2026-09-04', '2026-09-07']);
    expect(datesOf(s2, 'B')).toEqual(['2026-09-07', '2026-09-09']);

    const s3 = state(
      [task('A', '2026-04-02', '2026-04-05'), task('B', '2026-04-05', '2026-04-06')],
      [link('A', 'B')],
    );
    const s4 = next(s3, applyAction(s3, { type: 'move-task', id: 'A', days: 1 }, makeCtx()));
    expect(datesOf(s4, 'B')).toEqual(['2026-04-06', '2026-04-07']);
  });

  it('una cascada que cruza fin de año y 29 de febrero', () => {
    const s = state(
      [task('A', '2026-12-28', '2026-12-31'), task('B', '2026-12-31', '2027-01-02')],
      [link('A', 'B')],
    );
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'A', days: 3 }, makeCtx()));
    expect(datesOf(s2, 'B')).toEqual(['2027-01-03', '2027-01-05']);

    const leap = state(
      [task('A', '2028-02-26', '2028-02-28'), task('B', '2028-02-28', '2028-03-01')],
      [link('A', 'B')],
    );
    const l2 = next(leap, applyAction(leap, { type: 'move-task', id: 'A', days: 1 }, makeCtx()));
    expect(datesOf(l2, 'B')).toEqual(['2028-02-29', '2028-03-02']);
  });

  it('fin inclusivo para mostrar en los bordes', () => {
    expect(toDisplayEnd(task('x', '2026-03-02', '2026-03-03'))).toBe('2026-03-02');
    expect(toDisplayEnd(task('x', '2026-02-27', '2026-03-01'))).toBe('2026-02-28');
    expect(toDisplayEnd(task('x', '2024-02-27', '2024-03-01'))).toBe('2024-02-29');
    expect(toDisplayEnd(task('x', '2026-12-30', '2027-01-01'))).toBe('2026-12-31');
    expect(toDisplayEnd(task('x', '2026-09-05', '2026-09-07'))).toBe('2026-09-06');
    expect(toDisplayEnd(milestone('m', '2026-09-06'))).toBe('2026-09-06');
    expect(fromDisplayEnd('2026-12-30', '2026-12-31', 'task')).toBe('2027-01-01');
    expect(fromDisplayEnd('2024-02-29', '2024-02-29', 'task')).toBe('2024-03-01');
    expect(fromDisplayEnd('2026-09-06', '2026-09-06', 'summary')).toBe('2026-09-07');
    expect(fromDisplayEnd('2026-09-06', '2026-09-10', 'milestone')).toBe('2026-09-06');
  });
});
