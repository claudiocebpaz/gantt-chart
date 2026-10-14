// Reglas de cascada y decisiones de diseño de la Fase 1 (ver core/README.md).
import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  applyAction,
  type Calendar,
  dayOfWeek,
  propagate,
  type DateOnly,
} from '@core/domain';
import { datesOf, expectError, expectOk, link, makeCtx, next, state, summary, task, updatedIds } from './helpers';

describe('una sucesora movida antes del fin de su predecesora', () => {
  it('vuelve a la fecha mínima permitida', () => {
    const s = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-07', '2026-03-09')], [link('A', 'B')]);
    const r = expectOk(propagate(s, { id: 'B', fields: { start: '2026-03-03', end: '2026-03-05' } }, makeCtx()));
    expect(datesOf(next(s, r), 'B')).toEqual(['2026-03-05', '2026-03-07']);
    expect(r.changeset.summary).toBe('Movió «B» -2 días');
  });

  it('si ya estaba en la fecha mínima, no hay cambios', () => {
    const s = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-05', '2026-03-07')], [link('A', 'B')]);
    expectError(propagate(s, { id: 'B', fields: { start: '2026-03-03', end: '2026-03-05' } }, makeCtx()), 'no-changes');
  });
});

describe('links hacia y desde fases', () => {
  it('una fase sucesora empujada empuja a las hijas que arrancarían antes', () => {
    const s = state(
      [
        task('P', '2026-03-01', '2026-03-03'),
        summary('S', '2026-03-03', '2026-03-12'),
        task('C1', '2026-03-03', '2026-03-05', { parent: 'S', sort: 1 }),
        task('C2', '2026-03-10', '2026-03-12', { parent: 'S', sort: 2 }),
      ],
      [link('P', 'S')],
    );
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'P', days: 4 }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'C1')).toEqual(['2026-03-07', '2026-03-09']);
    expect(datesOf(s2, 'C2')).toEqual(['2026-03-10', '2026-03-12']);
    expect(datesOf(s2, 'S')).toEqual(['2026-03-07', '2026-03-12']);
    expect(updatedIds(r.updated).tasks).toEqual(['C1', 'P', 'S']);
  });

  it('la restricción se hereda en fases anidadas', () => {
    const s = state(
      [
        task('P', '2026-03-01', '2026-03-03'),
        summary('R', '2026-03-03', '2026-03-05'),
        summary('S', '2026-03-03', '2026-03-05', { parent: 'R' }),
        task('C', '2026-03-03', '2026-03-05', { parent: 'S' }),
      ],
      [link('P', 'R')],
    );
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'P', days: 2 }, makeCtx()));
    expect(datesOf(s2, 'C')).toEqual(['2026-03-05', '2026-03-07']);
    expect(datesOf(s2, 'S')).toEqual(['2026-03-05', '2026-03-07']);
    expect(datesOf(s2, 'R')).toEqual(['2026-03-05', '2026-03-07']);
  });

  it('una fase predecesora empuja a su sucesora cuando se extiende', () => {
    const s = state(
      [
        summary('S', '2026-03-02', '2026-03-09'),
        task('C1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
        task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
        task('T', '2026-03-09', '2026-03-10'),
      ],
      [link('S', 'T')],
    );
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'C2', days: 2 }, makeCtx()));
    expect(datesOf(s2, 'T')).toEqual(['2026-03-11', '2026-03-12']);
  });

  it('crear un link hacia una fase empuja a sus hijas', () => {
    const s = state([
      task('P', '2026-03-02', '2026-03-06'),
      summary('S', '2026-03-03', '2026-03-10'),
      task('C1', '2026-03-03', '2026-03-05', { parent: 'S', sort: 1 }),
      task('C2', '2026-03-08', '2026-03-10', { parent: 'S', sort: 2 }),
    ]);
    const r = expectOk(applyAction(s, { type: 'create-link', source: 'P', target: 'S' }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'C1')).toEqual(['2026-03-06', '2026-03-08']);
    expect(datesOf(s2, 'C2')).toEqual(['2026-03-08', '2026-03-10']);
    expect(datesOf(s2, 'S')).toEqual(['2026-03-06', '2026-03-10']);
    expect(r.changeset.summary).toBe('Vinculó «P» → «S» (afectó 2 tareas)');
  });

  it('una hija movida antes de la predecesora de su fase vuelve a la fecha mínima, sin tocar a sus hermanas', () => {
    const s = state(
      [
        task('P', '2026-03-02', '2026-03-05'),
        summary('S', '2026-03-05', '2026-03-10'),
        task('C1', '2026-03-05', '2026-03-07', { parent: 'S', sort: 1 }),
        task('C2', '2026-03-08', '2026-03-10', { parent: 'S', sort: 2 }),
      ],
      [link('P', 'S')],
    );
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'C2', days: -6 }, makeCtx()));
    // C1 no se toca; la fase se achica porque C2 ahora termina antes.
    expect(updatedIds(r.updated).tasks).toEqual(['C2', 'S']);
    expect(datesOf(next(s, r), 'C2')).toEqual(['2026-03-05', '2026-03-07']);
    expect(datesOf(next(s, r), 'S')).toEqual(['2026-03-05', '2026-03-07']);
    expect(r.changeset.summary).toBe('Movió «C2» -3 días (afectó 1 tarea)');
  });
});

describe('mover una fase hacia atrás', () => {
  const constrained = (c1Start: DateOnly) =>
    state(
      [
        task('P', '2026-03-02', '2026-03-05'),
        summary('S', c1Start, addCalendarDays(c1Start, 4)),
        task('C1', c1Start, addCalendarDays(c1Start, 2), { parent: 'S', sort: 1 }),
        task('C2', addCalendarDays(c1Start, 2), addCalendarDays(c1Start, 4), { parent: 'S', sort: 2 }),
      ],
      [link('P', 'S')],
    );

  it('se frena como bloque en la fecha mínima, sin comprimir a sus hijas', () => {
    const s = constrained('2026-03-07');
    const r = expectOk(applyAction(s, { type: 'move-task', id: 'S', days: -5 }, makeCtx()));
    const s2 = next(s, r);
    expect(datesOf(s2, 'C1')).toEqual(['2026-03-05', '2026-03-07']);
    expect(datesOf(s2, 'C2')).toEqual(['2026-03-07', '2026-03-09']);
    expect(r.changeset.summary).toBe('Movió «S» -2 días (afectó 2 tareas)');
  });

  it('si ya está en la fecha mínima, no hay cambios', () => {
    expectError(applyAction(constrained('2026-03-05'), { type: 'move-task', id: 'S', days: -5 }, makeCtx()), 'no-changes');
  });
});

describe('pureza', () => {
  it('no modifica el estado recibido', () => {
    const s = state([task('A', '2026-03-02', '2026-03-05'), task('B', '2026-03-05', '2026-03-07')], [link('A', 'B')]);
    const before = JSON.stringify([...s.tasks.values(), ...s.links.values()]);
    expectOk(applyAction(s, { type: 'move-task', id: 'A', days: 3 }, makeCtx()));
    expectOk(applyAction(s, { type: 'delete-task', id: 'A' }, makeCtx()));
    expect(JSON.stringify([...s.tasks.values(), ...s.links.values()])).toBe(before);
  });
});

describe('calendario inyectable', () => {
  // Doble de test: un calendario de lunes a viernes. NO es la implementación de v2 (días hábiles
  // y feriados quedan en el backlog); solo demuestra que `propagate` no cambia al enchufar otro.
  const isWeekend = (d: DateOnly) => dayOfWeek(d) === 0 || dayOfWeek(d) === 6;
  const snap = (d: DateOnly) => {
    let x = d;
    while (isWeekend(x)) x = addCalendarDays(x, 1);
    return x;
  };
  const addWeekdays = (date: DateOnly, days: number) => {
    let x = date;
    const step = days < 0 ? -1 : 1;
    for (let left = Math.abs(days); left > 0; ) {
      x = addCalendarDays(x, step);
      if (!isWeekend(x)) left--;
    }
    return x;
  };
  const weekdays: Calendar = {
    snapStart: snap,
    nextStart: snap,
    addDays: addWeekdays,
    diffDays(end, start) {
      if (end < start) return -weekdays.diffDays(start, end);
      let n = 0;
      for (let x = start; x < end; x = addCalendarDays(x, 1)) if (!isWeekend(x)) n++;
      return n;
    },
    // Fin exclusivo = el día siguiente al último día hábil (así el fin inclusivo es end - 1).
    endFor: (start, duration) => (duration === 0 ? start : addCalendarDays(addWeekdays(start, duration - 1), 1)),
  };

  it('propagate usa el calendario del contexto', () => {
    // A: jueves y viernes (fin exclusivo el sábado). B: lunes y martes.
    const s = state([task('A', '2026-03-05', '2026-03-07'), task('B', '2026-03-09', '2026-03-11')], [link('A', 'B')]);
    const ctx = { ...makeCtx(), calendar: weekdays };
    const s2 = next(s, applyAction(s, { type: 'move-task', id: 'A', days: 1 }, ctx));
    // A pasa a viernes y lunes; B, a martes y miércoles.
    expect(datesOf(s2, 'A')).toEqual(['2026-03-06', '2026-03-10']);
    expect(datesOf(s2, 'B')).toEqual(['2026-03-10', '2026-03-12']);
  });
});
