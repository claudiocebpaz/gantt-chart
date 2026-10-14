import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  calendarDays,
  compareDates,
  dayOfWeek,
  diffCalendarDays,
  durationOf,
  formatDateOnly,
  fromDisplayEnd,
  isDateOnly,
  maxDate,
  minDate,
  parseDateOnly,
  toDisplayEnd,
} from '@core/domain';
import { milestone, summary, task } from './helpers';

describe('parseDateOnly / isDateOnly / formatDateOnly', () => {
  it('parsea fechas válidas', () => {
    expect(parseDateOnly('2026-03-02')).toEqual({ year: 2026, month: 3, day: 2 });
    expect(parseDateOnly('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseDateOnly('0001-01-01')).toEqual({ year: 1, month: 1, day: 1 });
  });

  it.each([
    '2026-02-29',
    '2100-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-01-00',
    '2026-1-01',
    '26-01-01',
    '2026-01-01T00:00:00Z',
    '2026-01-01 00:00:00.000Z',
    '',
    'hoy',
  ])('rechaza %j', (value) => {
    expect(parseDateOnly(value)).toBeNull();
    expect(isDateOnly(value)).toBe(false);
  });

  it('isDateOnly rechaza lo que no es string', () => {
    expect(isDateOnly(20260302)).toBe(false);
    expect(isDateOnly(null)).toBe(false);
    expect(isDateOnly(undefined)).toBe(false);
    expect(isDateOnly('2026-03-02')).toBe(true);
  });

  it('formatDateOnly rellena con ceros y rechaza fechas inexistentes', () => {
    expect(formatDateOnly({ year: 2026, month: 3, day: 2 })).toBe('2026-03-02');
    expect(formatDateOnly({ year: 33, month: 12, day: 31 })).toBe('0033-12-31');
    expect(() => formatDateOnly({ year: 2026, month: 2, day: 30 })).toThrow(RangeError);
    expect(() => formatDateOnly({ year: 10000, month: 1, day: 1 })).toThrow(RangeError);
    expect(() => formatDateOnly({ year: 2026.5, month: 1, day: 1 })).toThrow(RangeError);
  });
});

describe('aritmética de días civiles', () => {
  it('ida y vuelta día por día durante varios años, sin saltos ni repeticiones', () => {
    let d = '2023-12-25';
    for (let i = 1; i <= 1500; i++) {
      const n = addCalendarDays(d, 1);
      expect(diffCalendarDays(n, d)).toBe(1);
      expect(compareDates(n, d)).toBe(1);
      expect(isDateOnly(n)).toBe(true);
      d = n;
    }
    expect(d).toBe('2028-02-02');
    expect(diffCalendarDays(d, '2023-12-25')).toBe(1500);
    expect(addCalendarDays(d, -1500)).toBe('2023-12-25');
  });

  it('saltos grandes', () => {
    expect(addCalendarDays('2026-03-02', 0)).toBe('2026-03-02');
    expect(addCalendarDays('1970-01-01', 20_000)).toBe('2024-10-04');
    expect(diffCalendarDays('2026-03-02', '1900-03-01')).toBe(46022);
    expect(addCalendarDays('0001-01-01', 365)).toBe('0002-01-01');
  });

  it('rechaza fechas inválidas y desplazamientos no enteros', () => {
    expect(() => addCalendarDays('2026-02-30', 1)).toThrow(RangeError);
    expect(() => addCalendarDays('2026-03-02', 1.5)).toThrow(RangeError);
    expect(() => diffCalendarDays('x', '2026-03-02')).toThrow(RangeError);
    expect(() => addCalendarDays('9999-12-31', 1)).toThrow(RangeError);
  });

  it('compareDates / maxDate / minDate', () => {
    expect(compareDates('2026-03-02', '2026-03-02')).toBe(0);
    expect(compareDates('2026-03-01', '2026-03-02')).toBe(-1);
    expect(compareDates('2027-01-01', '2026-12-31')).toBe(1);
    expect(maxDate('2026-03-01', '2026-03-02')).toBe('2026-03-02');
    expect(maxDate('2026-03-03', '2026-03-02')).toBe('2026-03-03');
    expect(minDate('2026-03-01', '2026-03-02')).toBe('2026-03-01');
    expect(minDate('2026-03-03', '2026-03-02')).toBe('2026-03-02');
  });

  it('dayOfWeek: 0 domingo … 6 sábado', () => {
    expect(dayOfWeek('2026-10-14')).toBe(3);
    expect(dayOfWeek('2026-09-06')).toBe(0);
    expect(dayOfWeek('2026-09-05')).toBe(6);
    expect(dayOfWeek('1970-01-01')).toBe(4);
    expect(dayOfWeek('1969-12-31')).toBe(3);
  });
});

describe('calendarDays (días corridos, v1)', () => {
  it('implementa la interfaz Calendar con días corridos', () => {
    expect(calendarDays.addDays('2026-03-30', 3)).toBe('2026-04-02');
    expect(calendarDays.diffDays('2026-04-02', '2026-03-30')).toBe(3);
    expect(calendarDays.snapStart('2026-09-05')).toBe('2026-09-05');
    expect(calendarDays.nextStart('2026-09-06')).toBe('2026-09-06');
    expect(calendarDays.endFor('2026-09-05', 2)).toBe('2026-09-07');
    expect(calendarDays.endFor('2026-09-05', 0)).toBe('2026-09-05');
  });

  it('durationOf usa el calendario', () => {
    expect(durationOf(task('a', '2026-03-02', '2026-03-03'), calendarDays)).toBe(1);
    expect(durationOf(milestone('m', '2026-03-02'), calendarDays)).toBe(0);
    expect(durationOf(summary('s', '2026-02-27', '2026-03-02'), calendarDays)).toBe(3);
  });
});

describe('fin inclusivo para mostrar', () => {
  it('una tarea de 1 día muestra inicio y fin iguales', () => {
    const t = task('a', '2026-03-02', '2026-03-03');
    expect(toDisplayEnd(t)).toBe('2026-03-02');
    expect(fromDisplayEnd(t.start, '2026-03-02', 'task')).toBe(t.end);
  });

  it('ida y vuelta', () => {
    const t = task('a', '2026-02-20', '2026-03-01');
    expect(fromDisplayEnd(t.start, toDisplayEnd(t), t.type)).toBe(t.end);
  });
});
