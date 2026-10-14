import { describe, expect, it } from 'vitest';
import { applyAction, sortBetween } from '@core/domain';
import {
  data,
  datesOf,
  expectError,
  expectOk,
  link,
  makeCtx,
  milestone,
  next,
  state,
  summary,
  task,
  updatedIds,
} from './helpers';

function base() {
  return state(
    [
      task('A', '2026-03-02', '2026-03-05', { sort: 0 }),
      task('B', '2026-03-05', '2026-03-07', { sort: 1 }),
      summary('S', '2026-03-02', '2026-03-09', { sort: 2 }),
      task('C1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
      task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
      summary('E', '2026-03-02', '2026-03-03', { sort: 3 }),
      milestone('M', '2026-03-09', { sort: 4 }),
      task('Gone', '2026-03-02', '2026-03-03', { deleted: true }),
    ],
    [link('A', 'B')],
  );
}

describe('create-task', () => {
  it('con valores por defecto: tarea de 1 día al final de la raíz, version 0', () => {
    const s = base();
    const r = expectOk(
      applyAction(s, { type: 'create-task', task: { project: 'p1', text: '  Nueva  ', start: '2026-03-10' } }, makeCtx()),
    );
    const created = r.updated.tasks[0];
    expect(created).toEqual({
      id: 'n1',
      project: 'p1',
      text: 'Nueva',
      start: '2026-03-10',
      end: '2026-03-11',
      progress: 0,
      type: 'task',
      parent: null,
      assignee: null,
      sort: 5,
      version: 0,
      deleted: false,
    });
    expect(r.changeset).toMatchObject({ id: 'n2', summary: 'Creó la tarea «Nueva»', reverts: null });
    expect(r.changeset.changes).toEqual([
      { entity: 'task', id: 'n1', op: 'create', before: null, after: data(created ?? task('x', '', '')) },
    ]);
  });

  it('hito y fase, con sus textos', () => {
    const s = base();
    const m = expectOk(
      applyAction(
        s,
        { type: 'create-task', task: { project: 'p1', text: 'Entrega', start: '2026-03-10', end: '2026-03-12', type: 'milestone' } },
        makeCtx(),
      ),
    );
    expect(m.updated.tasks[0]).toMatchObject({ start: '2026-03-10', end: '2026-03-10', type: 'milestone' });
    expect(m.changeset.summary).toBe('Creó el hito «Entrega»');

    const f = expectOk(
      applyAction(s, { type: 'create-task', task: { project: 'p1', text: 'Fase 2', start: '2026-03-10', type: 'summary' } }, makeCtx()),
    );
    expect(f.updated.tasks[0]).toMatchObject({ start: '2026-03-10', end: '2026-03-11', type: 'summary' });
    expect(f.changeset.summary).toBe('Creó la fase «Fase 2»');
  });

  it('dentro de una fase: extiende la fase y queda al final de sus hermanas', () => {
    const s = base();
    const r = expectOk(
      applyAction(
        s,
        {
          type: 'create-task',
          task: { project: 'p1', text: 'QA', start: '2026-03-09', end: '2026-03-12', parent: 'S', assignee: 'u2', progress: 10 },
        },
        makeCtx(),
      ),
    );
    expect(updatedIds(r.updated).tasks).toEqual(['n1', 'S']);
    expect(r.updated.tasks[0]).toMatchObject({ parent: 'S', sort: 3, assignee: 'u2', progress: 10 });
    expect(datesOf(next(s, r), 'S')).toEqual(['2026-03-02', '2026-03-12']);
    expect(r.changeset.summary).toBe('Creó la tarea «QA» (afectó 1 tarea)');
  });

  it('dentro de una fase con predecesora: arranca después de la predecesora de la fase', () => {
    const s = state(
      [
        task('P', '2026-03-02', '2026-03-06'),
        summary('S', '2026-03-06', '2026-03-08'),
        task('C', '2026-03-06', '2026-03-08', { parent: 'S' }),
      ],
      [link('P', 'S')],
    );
    const r = expectOk(
      applyAction(s, { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02', end: '2026-03-04', parent: 'S' } }, makeCtx()),
    );
    expect(r.updated.tasks[0]).toMatchObject({ start: '2026-03-06', end: '2026-03-08' });
  });

  it('normaliza parent y assignee vacíos a null y respeta sort explícito', () => {
    const r = expectOk(
      applyAction(
        base(),
        { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02', parent: '', assignee: '', sort: 0.5 } },
        makeCtx(),
      ),
    );
    expect(r.updated.tasks[0]).toMatchObject({ parent: null, assignee: null, sort: 0.5 });
  });

  it('primera tarea de un proyecto vacío: sort 0', () => {
    const r = expectOk(applyAction(state([]), { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02' } }, makeCtx()));
    expect(r.updated.tasks[0]?.sort).toBe(0);
  });

  it.each([
    [{ text: '   ' }, 'invalid-text'],
    [{ start: '2026-02-30' }, 'invalid-dates'],
    [{ end: '2026-03-01' }, 'invalid-dates'],
    [{ end: '2026-03-02' }, 'invalid-dates'],
    [{ end: 'mañana' }, 'invalid-dates'],
    [{ progress: 101 }, 'invalid-progress'],
    [{ progress: -1 }, 'invalid-progress'],
    [{ progress: Number.NaN }, 'invalid-progress'],
    [{ sort: Number.POSITIVE_INFINITY }, 'invalid-sort'],
    [{ parent: 'A' }, 'invalid-parent'],
    [{ parent: 'M' }, 'invalid-parent'],
    [{ parent: 'Gone' }, 'invalid-parent'],
    [{ parent: 'nope' }, 'invalid-parent'],
  ] as const)('rechaza %j con %s', (extra, code) => {
    const r = applyAction(base(), { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02', ...extra } }, makeCtx());
    expectError(r, code);
  });

  it('rechaza un padre de otro proyecto', () => {
    const s = state([summary('S', '2026-03-02', '2026-03-03', { project: 'p2' })]);
    expectError(
      applyAction(s, { type: 'create-task', task: { project: 'p1', text: 'X', start: '2026-03-02', parent: 'S' } }, makeCtx()),
      'invalid-parent',
    );
  });
});

describe('update-task', () => {
  it('tarea inexistente o borrada', () => {
    expectError(applyAction(base(), { type: 'update-task', id: 'nope', fields: { text: 'x' } }, makeCtx()), 'not-found');
    expectError(applyAction(base(), { type: 'update-task', id: 'Gone', fields: { text: 'x' } }, makeCtx()), 'not-found');
  });

  it.each([
    [{ text: 'Diseño' }, 'Renombró «A» a «Diseño»'],
    [{ progress: 50 }, 'Cambió el avance de «A» a 50%'],
    [{ assignee: 'u2' }, 'Cambió el responsable de «A»'],
    [{ sort: 7 }, 'Reordenó «A»'],
    [{ text: 'Otra', progress: 20 }, 'Editó «A»'],
    [{ start: '2026-03-04' }, 'Movió «A» +2 días (afectó 1 tarea)'],
    [{ start: '2026-03-01' }, 'Movió «A» -1 día'],
    [{ end: '2026-03-03' }, 'Cambió la duración de «A» a 1 día'],
    [{ start: '2026-03-01', end: '2026-03-03' }, 'Cambió las fechas de «A»'],
    [{ type: 'milestone' }, 'Convirtió «A» en hito'],
    [{ type: 'summary' }, 'Convirtió «A» en fase'],
    [{ parent: 'S' }, 'Movió «A» a la fase «S»'],
  ] as const)('%j → %s', (fields, text) => {
    const r = expectOk(applyAction(base(), { type: 'update-task', id: 'A', fields }, makeCtx()));
    expect(r.changeset.summary).toBe(text);
  });

  it('quitar el responsable', () => {
    const s = state([task('A', '2026-03-02', '2026-03-03', { assignee: 'u2' })]);
    const r = expectOk(applyAction(s, { type: 'update-task', id: 'A', fields: { assignee: null } }, makeCtx()));
    expect(r.changeset.summary).toBe('Quitó el responsable de «A»');
    expect(r.updated.tasks[0]?.assignee).toBeNull();
  });

  it('cambiar solo el inicio conserva la duración; solo el fin la cambia', () => {
    const s = base();
    expect(datesOf(next(s, applyAction(s, { type: 'update-task', id: 'A', fields: { start: '2026-03-04' } }, makeCtx())), 'A')).toEqual([
      '2026-03-04',
      '2026-03-07',
    ]);
    expect(datesOf(next(s, applyAction(s, { type: 'update-task', id: 'A', fields: { end: '2026-03-10' } }, makeCtx())), 'A')).toEqual([
      '2026-03-02',
      '2026-03-10',
    ]);
  });

  it.each([
    [{ text: '' }, 'invalid-text'],
    [{ progress: 100.5 }, 'invalid-progress'],
    [{ sort: Number.NaN }, 'invalid-sort'],
    [{ end: '2026-03-02' }, 'invalid-dates'],
    [{ start: '2026-03-05', end: '2026-03-04' }, 'invalid-dates'],
    [{ start: '2026-3-5' }, 'invalid-dates'],
    [{ parent: 'A' }, 'hierarchy-cycle'],
    [{ parent: 'B' }, 'invalid-parent'],
  ] as const)('rechaza %j con %s', (fields, code) => {
    expectError(applyAction(base(), { type: 'update-task', id: 'A', fields }, makeCtx()), code);
  });

  it('sin cambios reales: no-changes', () => {
    expectError(applyAction(base(), { type: 'update-task', id: 'A', fields: { text: 'A' } }, makeCtx()), 'no-changes');
    expectError(applyAction(base(), { type: 'update-task', id: 'A', fields: {} }, makeCtx()), 'no-changes');
  });

  describe('tipo', () => {
    it('tarea → hito deja end = start', () => {
      const s = base();
      expect(datesOf(next(s, applyAction(s, { type: 'update-task', id: 'A', fields: { type: 'milestone' } }, makeCtx())), 'A')).toEqual([
        '2026-03-02',
        '2026-03-02',
      ]);
    });

    it('hito → tarea le da 1 día; un fin explícito se respeta', () => {
      const s = base();
      const r = expectOk(applyAction(s, { type: 'update-task', id: 'M', fields: { type: 'task' } }, makeCtx()));
      expect(datesOf(next(s, r), 'M')).toEqual(['2026-03-09', '2026-03-10']);
      expect(r.changeset.summary).toBe('Convirtió «M» en tarea');
      const r2 = expectOk(applyAction(s, { type: 'update-task', id: 'M', fields: { type: 'task', end: '2026-03-12' } }, makeCtx()));
      expect(datesOf(next(s, r2), 'M')).toEqual(['2026-03-09', '2026-03-12']);
    });

    it('un hito ignora el fin que le manden', () => {
      const s = base();
      const r = expectOk(applyAction(s, { type: 'update-task', id: 'M', fields: { start: '2026-03-11', end: '2026-03-15' } }, makeCtx()));
      expect(datesOf(next(s, r), 'M')).toEqual(['2026-03-11', '2026-03-11']);
      expect(r.changeset.summary).toBe('Movió «M» +2 días');
    });

    it('una fase con tareas no puede dejar de ser fase; una vacía sí', () => {
      expectError(applyAction(base(), { type: 'update-task', id: 'S', fields: { type: 'task' } }, makeCtx()), 'invalid-type');
      const r = expectOk(applyAction(base(), { type: 'update-task', id: 'E', fields: { type: 'milestone' } }, makeCtx()));
      expect(r.updated.tasks[0]).toMatchObject({ type: 'milestone', start: '2026-03-02', end: '2026-03-02' });
    });
  });

  describe('fechas de una fase con tareas', () => {
    it('cambiar solo el fin se rechaza: lo calculan sus tareas', () => {
      expectError(applyAction(base(), { type: 'update-task', id: 'S', fields: { end: '2026-03-12' } }, makeCtx()), 'invalid-dates');
    });

    it('cambiar el inicio dejando el fin en su lugar (redimensionar el inicio) también se rechaza', () => {
      const r = applyAction(base(), { type: 'update-task', id: 'S', fields: { start: '2026-03-05', end: '2026-03-09' } }, makeCtx());
      expectError(r, 'invalid-dates');
      if (!r.ok) expect(r.error.message).toBe('Las fechas de «S» se calculan a partir de sus tareas: mové la fase o sus tareas.');
    });

    it('inicio y fin desplazados juntos mueven el bloque', () => {
      const s = base();
      const r = expectOk(applyAction(s, { type: 'update-task', id: 'S', fields: { start: '2026-03-05', end: '2026-03-12' } }, makeCtx()));
      expect(datesOf(next(s, r), 'S')).toEqual(['2026-03-05', '2026-03-12']);
    });

    it('cambiar el inicio mueve todo el bloque', () => {
      const s = base();
      const s2 = next(s, applyAction(s, { type: 'update-task', id: 'S', fields: { start: '2026-03-05' } }, makeCtx()));
      expect(datesOf(s2, 'C1')).toEqual(['2026-03-05', '2026-03-08']);
      expect(datesOf(s2, 'C2')).toEqual(['2026-03-08', '2026-03-12']);
      expect(datesOf(s2, 'S')).toEqual(['2026-03-05', '2026-03-12']);
    });

    it('un inicio mal formado se rechaza', () => {
      expectError(applyAction(base(), { type: 'update-task', id: 'S', fields: { start: '2026-03-32' } }, makeCtx()), 'invalid-dates');
    });

    it('mover una fase con subfases mueve las hojas y recalcula las subfases', () => {
      const s = state([
        summary('R', '2026-03-02', '2026-03-06'),
        summary('S', '2026-03-02', '2026-03-04', { parent: 'R', sort: 1 }),
        task('C', '2026-03-02', '2026-03-04', { parent: 'S' }),
        task('D', '2026-03-04', '2026-03-06', { parent: 'R', sort: 2 }),
      ]);
      const s2 = next(s, applyAction(s, { type: 'move-task', id: 'R', days: 2 }, makeCtx()));
      expect(datesOf(s2, 'C')).toEqual(['2026-03-04', '2026-03-06']);
      expect(datesOf(s2, 'S')).toEqual(['2026-03-04', '2026-03-06']);
      expect(datesOf(s2, 'D')).toEqual(['2026-03-06', '2026-03-08']);
      expect(datesOf(s2, 'R')).toEqual(['2026-03-04', '2026-03-08']);
    });

    it('renombrar una fase no toca sus tareas', () => {
      const r = expectOk(applyAction(base(), { type: 'update-task', id: 'S', fields: { text: 'Diseño', end: '2026-03-09' } }, makeCtx()));
      expect(updatedIds(r.updated).tasks).toEqual(['S']);
    });
  });

  describe('reparent', () => {
    it('recalcula el padre viejo y el nuevo, y queda al final de sus nuevas hermanas', () => {
      const s = state([
        summary('S1', '2026-03-02', '2026-03-09'),
        task('X', '2026-03-02', '2026-03-05', { parent: 'S1', sort: 1 }),
        task('Y', '2026-03-05', '2026-03-09', { parent: 'S1', sort: 2 }),
        summary('S2', '2026-03-10', '2026-03-12'),
        task('Z', '2026-03-10', '2026-03-12', { parent: 'S2', sort: 4 }),
      ]);
      const r = expectOk(applyAction(s, { type: 'update-task', id: 'X', fields: { parent: 'S2' } }, makeCtx()));
      const s2 = next(s, r);
      expect(s2.tasks.get('X')).toMatchObject({ parent: 'S2', sort: 5 });
      expect(datesOf(s2, 'S1')).toEqual(['2026-03-05', '2026-03-09']);
      expect(datesOf(s2, 'S2')).toEqual(['2026-03-02', '2026-03-12']);
      expect(r.changeset.summary).toBe('Movió «X» a la fase «S2» (afectó 2 tareas)');

      const out = expectOk(applyAction(s, { type: 'update-task', id: 'X', fields: { parent: null } }, makeCtx()));
      expect(out.changeset.summary).toBe('Sacó «X» de «S1» (afectó 1 tarea)');
    });

    it('dentro de una subfase', () => {
      const s = state([
        summary('R', '2026-03-02', '2026-03-03'),
        summary('S', '2026-03-02', '2026-03-03', { parent: 'R' }),
        task('C', '2026-03-02', '2026-03-03', { parent: 'S' }),
        task('X', '2026-03-02', '2026-03-03'),
      ]);
      const r = expectOk(applyAction(s, { type: 'update-task', id: 'X', fields: { parent: 'S' } }, makeCtx()));
      expect(r.updated.tasks[0]).toMatchObject({ id: 'X', parent: 'S', sort: 1 });
    });

    it('respeta un sort explícito', () => {
      const r = expectOk(applyAction(base(), { type: 'update-task', id: 'A', fields: { parent: 'S', sort: 1.5 } }, makeCtx()));
      expect(r.updated.tasks.find((t) => t.id === 'A')).toMatchObject({ parent: 'S', sort: 1.5 });
    });

    it('una fase no puede ir dentro de sí misma ni de una descendiente', () => {
      const s = state([
        summary('R', '2026-03-02', '2026-03-03'),
        summary('S', '2026-03-02', '2026-03-03', { parent: 'R' }),
        task('C', '2026-03-02', '2026-03-03', { parent: 'S' }),
      ]);
      expectError(applyAction(s, { type: 'update-task', id: 'R', fields: { parent: 'R' } }, makeCtx()), 'hierarchy-cycle');
      expectError(applyAction(s, { type: 'update-task', id: 'R', fields: { parent: 'S' } }, makeCtx()), 'hierarchy-cycle');
    });

    it('al entrar en una fase con predecesora, arranca después de ella', () => {
      const s = state(
        [
          task('P', '2026-03-02', '2026-03-07'),
          summary('S', '2026-03-07', '2026-03-09'),
          task('C', '2026-03-07', '2026-03-09', { parent: 'S' }),
          task('X', '2026-03-02', '2026-03-04'),
        ],
        [link('P', 'S')],
      );
      const r = expectOk(applyAction(s, { type: 'update-task', id: 'X', fields: { parent: 'S' } }, makeCtx()));
      expect(datesOf(next(s, r), 'X')).toEqual(['2026-03-07', '2026-03-09']);
      expect(r.changeset.summary).toBe('Movió «X» a la fase «S»');
    });

    it('se rechaza si formaría un ciclo de dependencias', () => {
      // S → X y X pasa a estar dentro de S.
      const s = state(
        [summary('S', '2026-03-02', '2026-03-03'), task('C', '2026-03-02', '2026-03-03', { parent: 'S' }), task('X', '2026-03-03', '2026-03-04')],
        [link('S', 'X')],
      );
      expectError(applyAction(s, { type: 'update-task', id: 'X', fields: { parent: 'S' } }, makeCtx()), 'cycle');
    });
  });
});

describe('move-task', () => {
  it('rechaza desplazamientos no enteros y tareas inexistentes', () => {
    expectError(applyAction(base(), { type: 'move-task', id: 'A', days: 1.5 }, makeCtx()), 'invalid-delta');
    expectError(applyAction(base(), { type: 'move-task', id: 'A', days: Number.NaN }, makeCtx()), 'invalid-delta');
    expectError(applyAction(base(), { type: 'move-task', id: 'nope', days: 1 }, makeCtx()), 'not-found');
  });

  it('0 días no cambia nada', () => {
    expectError(applyAction(base(), { type: 'move-task', id: 'A', days: 0 }, makeCtx()), 'no-changes');
  });

  it('una fase vacía se mueve como una tarea', () => {
    const r = expectOk(applyAction(base(), { type: 'move-task', id: 'E', days: 1 }, makeCtx()));
    expect(r.updated.tasks[0]).toMatchObject({ id: 'E', start: '2026-03-03', end: '2026-03-04' });
  });
});

describe('delete-task', () => {
  it('rechaza tareas inexistentes o ya borradas', () => {
    expectError(applyAction(base(), { type: 'delete-task', id: 'nope' }, makeCtx()), 'not-found');
    expectError(applyAction(base(), { type: 'delete-task', id: 'Gone' }, makeCtx()), 'not-found');
  });

  it('borra la tarea y sus links, y recalcula la fase', () => {
    const s = state(
      [
        summary('S', '2026-03-02', '2026-03-09'),
        task('C1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
        task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
      ],
      [link('C1', 'C2')],
    );
    const r = expectOk(applyAction(s, { type: 'delete-task', id: 'C2' }, makeCtx()));
    expect(r.changeset.summary).toBe('Borró «C2»');
    expect(r.changeset.changes.map((c) => [c.id, c.op])).toEqual([
      ['C2', 'delete'],
      ['S', 'update'],
      ['C1>C2', 'delete'],
    ]);
    expect(datesOf(next(s, r), 'S')).toEqual(['2026-03-02', '2026-03-05']);
  });

  it('una fase con una sola hija', () => {
    const s = state([summary('S', '2026-03-02', '2026-03-05'), task('C', '2026-03-02', '2026-03-05', { parent: 'S' })]);
    expect(expectOk(applyAction(s, { type: 'delete-task', id: 'S' }, makeCtx())).changeset.summary).toBe('Borró «S» y 1 tarea más');
  });
});

describe('create-link', () => {
  it('crea el link y empuja a la sucesora', () => {
    const s = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-03', '2026-03-04')]);
    const r = expectOk(applyAction(s, { type: 'create-link', source: 'A', target: 'B' }, makeCtx()));
    expect(r.updated.links).toEqual([
      { id: 'n1', project: 'p1', source: 'A', target: 'B', type: 'e2s', version: 0, deleted: false },
    ]);
    expect(r.updated.tasks).toEqual([{ ...task('B', '2026-03-05', '2026-03-06') }]);
    expect(r.changeset.id).toBe('n2');
    expect(r.changeset.summary).toBe('Vinculó «A» → «B» (afectó 1 tarea)');
    expect(r.changeset.changes.map((c) => [c.entity, c.id, c.op])).toEqual([
      ['task', 'B', 'update'],
      ['link', 'n1', 'create'],
    ]);
  });

  it('sin empuje', () => {
    const r = expectOk(applyAction(base(), { type: 'create-link', source: 'B', target: 'M', linkType: 'e2s' }, makeCtx()));
    expect(r.changeset.summary).toBe('Vinculó «B» → «M»');
    expect(r.updated.tasks).toEqual([]);
  });

  it('restaura un link borrado entre las mismas tareas en vez de crear otro', () => {
    const s = state(
      [task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-05', '2026-03-06')],
      [link('A', 'B', { deleted: true, version: 4 })],
    );
    const r = expectOk(applyAction(s, { type: 'create-link', source: 'A', target: 'B' }, makeCtx()));
    expect(r.updated.links).toEqual([link('A', 'B', { version: 4 })]);
    expect(r.changeset.changes).toEqual([
      {
        entity: 'link',
        id: 'A>B',
        op: 'update',
        before: { id: 'A>B', project: 'p1', source: 'A', target: 'B', type: 'e2s', deleted: true },
        after: { id: 'A>B', project: 'p1', source: 'A', target: 'B', type: 'e2s', deleted: false },
      },
    ]);
    expect(r.changeset.id).toBe('n1');
  });

  it('rechaza duplicados, otros proyectos y tareas inexistentes', () => {
    expectError(applyAction(base(), { type: 'create-link', source: 'A', target: 'B' }, makeCtx()), 'duplicate-link');
    expectError(applyAction(base(), { type: 'create-link', source: 'A', target: 'nope' }, makeCtx()), 'not-found');
    expectError(applyAction(base(), { type: 'create-link', source: 'Gone', target: 'A' }, makeCtx()), 'not-found');
    const s = state([task('A', '2026-03-02', '2026-03-03'), task('X', '2026-03-02', '2026-03-03', { project: 'p2' })]);
    expectError(applyAction(s, { type: 'create-link', source: 'A', target: 'X' }, makeCtx()), 'cross-project');
  });
});

describe('delete-link', () => {
  it('borra lógicamente el link', () => {
    const r = expectOk(applyAction(base(), { type: 'delete-link', id: 'A>B' }, makeCtx()));
    expect(r.changeset.summary).toBe('Desvinculó «A» → «B»');
    expect(r.updated).toEqual({ tasks: [], links: [link('A', 'B', { deleted: true })] });
    expect(r.changeset.changes[0]).toMatchObject({ entity: 'link', op: 'delete', after: { deleted: true } });
  });

  it('si las tareas no están cargadas, el texto usa sus ids', () => {
    const r = expectOk(applyAction(state([], [link('A', 'B')]), { type: 'delete-link', id: 'A>B' }, makeCtx()));
    expect(r.changeset.summary).toBe('Desvinculó «A» → «B»');
  });

  it('rechaza links inexistentes o ya borrados', () => {
    expectError(applyAction(base(), { type: 'delete-link', id: 'nope' }, makeCtx()), 'not-found');
    const s = state([task('A', '2026-03-02', '2026-03-03')], [link('A', 'A', { deleted: true })]);
    expectError(applyAction(s, { type: 'delete-link', id: 'A>A' }, makeCtx()), 'not-found');
  });
});

describe('sortBetween', () => {
  it('calcula un sort entre dos hermanas', () => {
    expect(sortBetween(null, null)).toBe(0);
    expect(sortBetween(3, null)).toBe(4);
    expect(sortBetween(null, 3)).toBe(2);
    expect(sortBetween(1, 2)).toBe(1.5);
  });
});
