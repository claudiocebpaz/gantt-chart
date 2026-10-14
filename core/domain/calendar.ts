// Fechas date-only (`"YYYY-MM-DD"`). Toda la aritmética de fechas del dominio pasa por acá.
//
// Implementación con aritmética entera de días civiles (days-from-civil / civil-from-days,
// calendario gregoriano proléptico). No usa `Date`: es inmune a la zona horaria y al horario
// de verano (en America/Santiago hay días sin 00:00, y eso acá no existe).

import type { DateOnly, Task, TaskType } from './types';

/**
 * Calendario de trabajo. `propagate` y las acciones lo reciben por contexto, así en v2 se
 * enchufa uno de días hábiles sin tocar la cascada.
 *
 * Las "unidades" son días del calendario: corridos en `calendarDays`, hábiles en uno de v2.
 * Convención que todo calendario debe respetar: `end` es exclusivo y es **el día civil siguiente
 * al último día de trabajo**, así el fin inclusivo para mostrar siempre es `end - 1` día civil.
 */
export interface Calendar {
  /** Desplaza `date` en `days` unidades (negativo hacia atrás). Se usa para mover tareas. */
  addDays(date: DateOnly, days: number): DateOnly;
  /** Unidades de trabajo en `[start, end)`: la duración de una tarea. Negativo si `end < start`. */
  diffDays(end: DateOnly, start: DateOnly): number;
  /** Primera fecha `>= date` en la que una tarea puede arrancar. */
  snapStart(date: DateOnly): DateOnly;
  /** Inicio mínimo de una sucesora finish-to-start cuya predecesora termina (exclusivo) en `predecessorEnd`. */
  nextStart(predecessorEnd: DateOnly): DateOnly;
  /** Fin exclusivo de una tarea que arranca en `start` y dura `duration` unidades (0: milestone, `end === start`). */
  endFor(start: DateOnly, duration: number): DateOnly;
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function validParts({ year, month, day }: DateParts): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 1 &&
    year <= 9999 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

/** Partes de una fecha `"YYYY-MM-DD"` válida, o `null` si el formato o la fecha no son válidos. */
export function parseDateOnly(value: string): DateParts | null {
  const m = DATE_RE.exec(value);
  if (!m) return null;
  const parts = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  return validParts(parts) ? parts : null;
}

export function isDateOnly(value: unknown): value is DateOnly {
  return typeof value === 'string' && parseDateOnly(value) !== null;
}

/** `"YYYY-MM-DD"` a partir de sus partes. Tira `RangeError` si la fecha no existe. */
export function formatDateOnly(parts: DateParts): DateOnly {
  if (!validParts(parts)) {
    throw new RangeError(`Fecha inválida: ${parts.year}-${parts.month}-${parts.day}`);
  }
  const pad = (n: number, width: number) => String(n).padStart(width, '0');
  return `${pad(parts.year, 4)}-${pad(parts.month, 2)}-${pad(parts.day, 2)}`;
}

/** Días desde 1970-01-01 (H. Hinnant, "days_from_civil"). */
function toDayNumber(date: DateOnly): number {
  const parts = parseDateOnly(date);
  if (!parts) throw new RangeError(`Fecha inválida: ${date}`);
  const y = parts.month <= 2 ? parts.year - 1 : parts.year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (parts.month + 9) % 12; // marzo = 0
  const doy = Math.floor((153 * mp + 2) / 5) + parts.day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Inversa de `toDayNumber` (H. Hinnant, "civil_from_days"). */
function fromDayNumber(dayNumber: number): DateOnly {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return formatDateOnly({ year, month, day });
}

/** Compara dos fechas: -1, 0 o 1. */
export function compareDates(a: DateOnly, b: DateOnly): -1 | 0 | 1 {
  // Con el formato fijo YYYY-MM-DD el orden lexicográfico es el cronológico.
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function maxDate(a: DateOnly, b: DateOnly): DateOnly {
  return compareDates(a, b) >= 0 ? a : b;
}

export function minDate(a: DateOnly, b: DateOnly): DateOnly {
  return compareDates(a, b) <= 0 ? a : b;
}

/** Suma días civiles (corridos). `days` tiene que ser entero. */
export function addCalendarDays(date: DateOnly, days: number): DateOnly {
  if (!Number.isInteger(days)) throw new RangeError(`Cantidad de días no entera: ${days}`);
  return fromDayNumber(toDayNumber(date) + days);
}

/** Días civiles de `start` a `end` (`end - start`). */
export function diffCalendarDays(end: DateOnly, start: DateOnly): number {
  return toDayNumber(end) - toDayNumber(start);
}

/** Día de la semana: 0 domingo … 6 sábado. Para calendarios de días hábiles y la UI. */
export function dayOfWeek(date: DateOnly): number {
  // 1970-01-01 fue jueves (4).
  return (((toDayNumber(date) + 4) % 7) + 7) % 7;
}

/** v1: días corridos. Una sucesora arranca el mismo día del fin exclusivo de su predecesora. */
export const calendarDays: Calendar = {
  addDays: addCalendarDays,
  diffDays: diffCalendarDays,
  snapStart: (date) => date,
  nextStart: (predecessorEnd) => predecessorEnd,
  endFor: addCalendarDays,
};

/**
 * Fin **inclusivo** para mostrar en la UI. Una tarea de 1 día el 2 de marzo (`end` 3 de marzo)
 * se muestra "2–2 mar". En un milestone es su fecha.
 */
export function toDisplayEnd(task: Pick<Task, 'start' | 'end' | 'type'>): DateOnly {
  return task.type === 'milestone' ? task.start : addCalendarDays(task.end, -1);
}

/** Inversa de `toDisplayEnd`: el `end` exclusivo a partir del fin que eligió el usuario. */
export function fromDisplayEnd(start: DateOnly, displayEnd: DateOnly, type: TaskType): DateOnly {
  return type === 'milestone' ? start : addCalendarDays(displayEnd, 1);
}

/** Duración en unidades del calendario. */
export function durationOf(task: Pick<Task, 'start' | 'end'>, calendar: Calendar): number {
  return calendar.diffDays(task.end, task.start);
}
