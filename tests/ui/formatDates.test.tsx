import { describe, expect, it } from 'vitest';
import { formatDateRange, formatShortDate, todayIso } from '@/ui';

const TODAY = '2026-10-14';

describe('formatShortDate', () => {
  it('"12 oct", con el año solo si no es el actual', () => {
    expect(formatShortDate('2026-10-12', TODAY)).toBe('12 oct');
    expect(formatShortDate('2026-01-03', TODAY)).toBe('3 ene');
    expect(formatShortDate('2027-09-30', TODAY)).toBe('30 sep 2027');
  });

  it('un valor que no es fecha se devuelve tal cual', () => {
    expect(formatShortDate('mañana', TODAY)).toBe('mañana');
    expect(formatShortDate('2026-13-01', TODAY)).toBe('2026-13-01');
  });
});

describe('formatDateRange (fin inclusivo)', () => {
  it('mismo día, mismo mes, distinto mes', () => {
    expect(formatDateRange('2026-10-12', '2026-10-12', TODAY)).toBe('12 oct');
    expect(formatDateRange('2026-10-12', '2026-10-16', TODAY)).toBe('12–16 oct');
    expect(formatDateRange('2026-10-28', '2026-11-03', TODAY)).toBe('28 oct – 3 nov');
  });

  it('con el año cuando no es el actual o el rango lo cruza', () => {
    expect(formatDateRange('2027-10-12', '2027-10-16', TODAY)).toBe('12–16 oct 2027');
    expect(formatDateRange('2027-02-26', '2027-03-02', TODAY)).toBe('26 feb – 2 mar 2027');
    expect(formatDateRange('2026-12-30', '2027-01-02', TODAY)).toBe('30 dic 2026 – 2 ene 2027');
  });
});

describe('todayIso', () => {
  it('es el día calendario local, también cuando la medianoche no existe (DST de Santiago)', () => {
    expect(todayIso(new Date(2026, 8, 6, 0, 30))).toBe('2026-09-06');
    expect(todayIso(new Date(2026, 9, 14, 23, 59))).toBe('2026-10-14');
  });
});
