// Contrato de src/gantt/mapping.ts: las conversiones SVAR ↔ dominio, en Chromium con TZ America/Santiago (el
// 2026-09-06 no tiene 00:00: el reloj pasa de 23:59 a 01:00), fin de mes, fin de año y 29 de febrero.
import type { ITask } from '@svar-ui/react-gantt';
import { describe, expect, it } from 'vitest';
import { addCalendarDays, calendarDays, createState, propagate } from '@core/domain';
import {
  dragModeOf,
  dragPatch,
  fromSvarDate,
  fromSvarParent,
  fromSvarTask,
  toSvarDate,
  toSvarLink,
  toSvarParent,
  toSvarTask,
  toSvarUpdate,
  todayDateOnly,
  toTaskView,
} from '@/gantt/mapping';
import { link, milestone, summary, task } from './harness';

const ctx = { calendar: calendarDays, newId: () => 'n1', userId: 'u1' };

describe('fechas', () => {
  it('los tests corren en America/Santiago', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Santiago');
  });

  it('ida y vuelta de cada día de 2024 a 2028 (incluye los cambios de horario y los 29 de febrero)', () => {
    let day = '2024-01-01';
    let count = 0;
    while (day <= '2028-12-31') {
      const date = toSvarDate(day);
      expect(date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()).toBe(Number(day.replaceAll('-', '')));
      expect(fromSvarDate(date)).toBe(day);
      day = addCalendarDays(day, 1);
      count += 1;
    }
    expect(count).toBe(366 + 365 + 365 + 365 + 366);
  });

  it('un día sin medianoche (inicio del horario de verano) queda en ese día, a la 01:00', () => {
    const date = toSvarDate('2026-09-06');
    expect(date.getDate()).toBe(6);
    expect(date.getHours()).toBe(1);
    expect(fromSvarDate(date)).toBe('2026-09-06');
    // El día anterior y el siguiente sí tienen medianoche.
    expect(toSvarDate('2026-09-05').getHours()).toBe(0);
    expect(toSvarDate('2026-09-07').getHours()).toBe(0);
  });

  it('el fin del horario de verano (2026-04-05) también es un día entero', () => {
    expect(fromSvarDate(toSvarDate('2026-04-04'))).toBe('2026-04-04');
    expect(fromSvarDate(toSvarDate('2026-04-05'))).toBe('2026-04-05');
    expect(fromSvarDate(toSvarDate('2026-04-06'))).toBe('2026-04-06');
  });

  it('la aritmética de días de SVAR (setDate, como date-fns addDays) cruza el cambio de horario sin perder días', () => {
    const date = toSvarDate('2026-09-05');
    date.setDate(date.getDate() + 1);
    expect(fromSvarDate(date)).toBe('2026-09-06');
    date.setDate(date.getDate() + 1);
    expect(fromSvarDate(date)).toBe('2026-09-07');
  });

  it('redondea al día más cercano: una hora corrida no cambia el día', () => {
    expect(fromSvarDate(new Date(2026, 8, 5, 23, 0))).toBe('2026-09-06');
    expect(fromSvarDate(new Date(2026, 8, 6, 1, 0))).toBe('2026-09-06');
    expect(fromSvarDate(new Date(2026, 8, 6, 11, 59))).toBe('2026-09-06');
    expect(fromSvarDate(new Date(2026, 11, 31, 23, 0))).toBe('2027-01-01');
  });

  it('fin de mes, fin de año y 29 de febrero', () => {
    expect(fromSvarDate(toSvarDate('2026-01-31'))).toBe('2026-01-31');
    expect(fromSvarDate(toSvarDate('2026-12-31'))).toBe('2026-12-31');
    expect(fromSvarDate(toSvarDate('2028-02-29'))).toBe('2028-02-29');
    expect(fromSvarDate(toSvarDate('2024-02-29'))).toBe('2024-02-29');
  });

  it('una fecha que no existe es un error de programación', () => {
    expect(() => toSvarDate('2026-02-29')).toThrow(RangeError);
    expect(() => toSvarDate('2100-02-29')).toThrow(RangeError);
    expect(() => toSvarDate('2026-13-01')).toThrow(RangeError);
    expect(() => fromSvarDate(new Date(Number.NaN))).toThrow(RangeError);
  });

  it('hoy es el día local, aunque sea de tarde', () => {
    expect(todayDateOnly(new Date(2026, 8, 6, 15, 30))).toBe('2026-09-06');
    expect(todayDateOnly(new Date(2026, 8, 6, 0, 30))).toBe('2026-09-06');
  });
});

describe('jerarquía', () => {
  it('parent null ↔ 0', () => {
    expect(toSvarParent(null)).toBe(0);
    expect(toSvarParent('F')).toBe('F');
    expect(fromSvarParent(0)).toBeNull();
    expect(fromSvarParent(undefined)).toBeNull();
    expect(fromSvarParent('F')).toBe('F');
  });
});

describe('tareas', () => {
  it('toSvarTask: end exclusivo como Date local, parent visible, sin duration', () => {
    const svar = toSvarTask(task('A', '2026-09-05', '2026-09-08', { text: 'Diseño', progress: 40, assignee: 'u2' }), {
      parent: 'F',
    });
    expect(svar).toMatchObject({ id: 'A', text: 'Diseño', type: 'task', progress: 40, parent: 'F', assignee: 'u2' });
    expect(fromSvarDate(svar.start as Date)).toBe('2026-09-05');
    expect(fromSvarDate(svar.end as Date)).toBe('2026-09-08');
    expect('duration' in svar).toBe(false);
    expect('open' in svar).toBe(false);
  });

  it('toSvarTask: un hito va sin end (SVAR lo normaliza a duración 0) y una fase con open', () => {
    const m = toSvarTask(milestone('M', '2026-09-06'), { parent: null });
    expect(m.parent).toBe(0);
    expect(m.end).toBeUndefined();
    expect(fromSvarDate(m.start as Date)).toBe('2026-09-06');
    const f = toSvarTask(summary('F', '2026-09-01', '2026-09-08'), { parent: null, open: true });
    expect(f.open).toBe(true);
  });

  it('toSvarUpdate: solo lo que cambió; inicio y fin juntos; nunca parent ni open', () => {
    const before = task('A', '2026-09-01', '2026-09-04');
    expect(toSvarUpdate(before, before, { container: false })).toBeNull();
    expect(toSvarUpdate(before, { ...before, text: 'Nuevo' }, { container: false })).toEqual({ text: 'Nuevo' });
    expect(toSvarUpdate(before, { ...before, sort: 3, version: 9, parent: 'F' }, { container: false })).toBeNull();
    const moved = toSvarUpdate(before, { ...before, start: '2026-09-02' }, { container: false });
    expect(Object.keys(moved ?? {}).sort()).toEqual(['end', 'start']);
    expect(fromSvarDate(moved?.end as Date)).toBe('2026-09-04');
  });

  it('toSvarUpdate: en una fase con hijas no manda fechas (SVAR las deriva)', () => {
    const f = summary('F', '2026-09-01', '2026-09-08');
    expect(toSvarUpdate(f, { ...f, start: '2026-09-02', end: '2026-09-09' }, { container: true })).toBeNull();
    expect(toSvarUpdate(f, { ...f, start: '2026-09-02', text: 'Fase' }, { container: true })).toEqual({ text: 'Fase' });
    expect(Object.keys(toSvarUpdate(undefined, f, { container: true }) ?? {}).sort()).toEqual([
      'assignee',
      'progress',
      'text',
      'type',
    ]);
  });

  it('toSvarUpdate: pasar a hito manda el tipo y el inicio, sin fin', () => {
    const before = task('A', '2026-09-01', '2026-09-04');
    const payload = toSvarUpdate(before, { ...before, type: 'milestone', end: '2026-09-01' }, { container: false });
    expect(payload?.type).toBe('milestone');
    expect(payload?.start).toBeInstanceOf(Date);
    expect('end' in (payload ?? {})).toBe(false);
  });

  it('fromSvarTask: devuelve solo los campos que cambiaron', () => {
    const domain = task('A', '2026-09-01', '2026-09-04', { text: 'Diseño' });
    const svar = toSvarTask(domain, { parent: null });
    expect(fromSvarTask(svar, domain)).toEqual({});
    expect(fromSvarTask({ ...svar, text: 'Diseño UI' }, domain)).toEqual({ text: 'Diseño UI' });
    expect(fromSvarTask({ ...svar, end: toSvarDate('2026-09-06') }, domain)).toEqual({ end: '2026-09-06' });
    expect(fromSvarTask({ ...svar, start: toSvarDate('2026-09-02'), end: toSvarDate('2026-09-05') }, domain)).toEqual({
      start: '2026-09-02',
      end: '2026-09-05',
    });
    expect(fromSvarTask({ ...svar, progress: 35 }, domain)).toEqual({ progress: 35 });
    expect(fromSvarTask({ ...svar, assignee: 'u2' }, domain)).toEqual({ assignee: 'u2' });
    expect(fromSvarTask({ ...svar, assignee: '' }, { ...domain, assignee: 'u2' })).toEqual({ assignee: null });
  });

  it('fromSvarTask: un hito ignora el fin', () => {
    const m = milestone('M', '2026-09-06');
    expect(fromSvarTask({ ...toSvarTask(m, { parent: null }), end: toSvarDate('2026-09-09') }, m)).toEqual({});
  });

  it('fromSvarTask: un fin distinto con el mismo inicio en una fase con hijas → /core responde invalid-dates', () => {
    const f = summary('F', '2026-09-01', '2026-09-08');
    const a = task('A', '2026-09-01', '2026-09-08', { parent: 'F' });
    const patch = fromSvarTask({ ...toSvarTask(f, { parent: null }), end: toSvarDate('2026-09-10') }, f);
    expect(patch).toEqual({ end: '2026-09-10' });
    const result = propagate(createState([f, a]), { id: 'F', fields: patch }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid-dates');
  });

  it('toTaskView: la tarea de SVAR en términos del dominio', () => {
    const view = toTaskView(toSvarTask(task('A', '2026-09-05', '2026-09-08', { assignee: 'u2' }), { parent: 'F' }));
    expect(view).toEqual({
      id: 'A',
      text: 'A',
      type: 'task',
      start: '2026-09-05',
      end: '2026-09-08',
      progress: 0,
      assignee: 'u2',
      parent: 'F',
    });
    const m = toTaskView({ ...toSvarTask(milestone('M', '2026-09-06'), { parent: null }) } as ITask);
    expect(m.end).toBe('2026-09-06');
    expect(m.parent).toBeNull();
  });
});

describe('arrastres', () => {
  it('dragModeOf: mover trae inicio y fin; redimensionar, uno solo', () => {
    const start = toSvarDate('2026-09-01');
    const end = toSvarDate('2026-09-04');
    expect(dragModeOf({ start, end })).toBe('move');
    expect(dragModeOf({ start })).toBe('start');
    expect(dragModeOf({ end })).toBe('end');
    expect(dragModeOf({ start, end: undefined })).toBe('start');
    expect(dragModeOf({})).toBeNull();
  });

  it('dragPatch: mover conserva la duración, también cruzando el cambio de horario', () => {
    const a = task('A', '2026-09-04', '2026-09-07');
    expect(dragPatch('move', 2, a)).toEqual({ start: '2026-09-06', end: '2026-09-09' });
    expect(dragPatch('move', -5, a)).toEqual({ start: '2026-08-30', end: '2026-09-02' });
  });

  it('dragPatch: al redimensionar el inicio se manda también el fin (si no, /core movería la tarea)', () => {
    const a = task('A', '2026-09-04', '2026-09-07');
    expect(dragPatch('start', -1, a)).toEqual({ start: '2026-09-03', end: '2026-09-07' });
    expect(dragPatch('end', 2, a)).toEqual({ end: '2026-09-09' });
  });

  it('dragPatch: fin de mes, fin de año y 29 de febrero', () => {
    expect(dragPatch('move', 2, task('X', '2028-02-27', '2028-03-01'))).toEqual({ start: '2028-02-29', end: '2028-03-03' });
    expect(dragPatch('end', 1, task('X', '2026-12-30', '2026-12-31'))).toEqual({ end: '2027-01-01' });
    expect(dragPatch('move', 1, task('X', '2026-01-31', '2026-02-01'))).toEqual({ start: '2026-02-01', end: '2026-02-02' });
  });

  it('dragPatch: un hito siempre se mueve', () => {
    expect(dragPatch('start', 3, milestone('M', '2026-09-04'))).toEqual({ start: '2026-09-07' });
    expect(dragPatch('move', 3, milestone('M', '2026-09-04'))).toEqual({ start: '2026-09-07' });
  });
});

describe('links', () => {
  it('finish-to-start es e2s en los dos lados', () => {
    expect(toSvarLink(link('A', 'B'))).toEqual({ id: 'A>B', source: 'A', target: 'B', type: 'e2s' });
  });
});
