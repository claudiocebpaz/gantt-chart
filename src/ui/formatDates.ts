/**
 * Fechas para mostrar en textos y celdas (docs/ui-ux.md §7.5 y §9.1): "12 oct", "12–16 oct", "28 oct – 3 nov".
 *
 * Trabajan con strings date-only `"YYYY-MM-DD"` sin construir `Date` (así el horario de verano no existe). Lo único
 * que usa `Date` es `todayIso`, que toma el día calendario local del usuario.
 */
import { localDateToIso } from './internal/dates';

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;

interface DateParts {
  year: number;
  month: number;
  day: number;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function partsOf(iso: string): DateParts | null {
  const m = ISO.exec(iso);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year: Number(m[1]), month, day: Number(m[3]) };
}

function dayMonth(p: DateParts): string {
  return `${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

/** El día calendario local de hoy (o de `now`), como `"YYYY-MM-DD"`. */
export function todayIso(now: Date = new Date()): string {
  return localDateToIso(now);
}

/**
 * `"2026-10-12"` → `"12 oct"`. Si el año no es el de `today`, lo agrega: `"12 oct 2027"`.
 * Un valor que no es una fecha se devuelve tal cual.
 */
export function formatShortDate(iso: string, today: string = todayIso()): string {
  const p = partsOf(iso);
  if (!p) return iso;
  const current = partsOf(today)?.year;
  return p.year === current ? dayMonth(p) : `${dayMonth(p)} ${p.year}`;
}

/**
 * Rango de fechas **inclusivo** (el fin es el último día, no el fin exclusivo del dominio):
 * - mismo día: `"12 oct"`;
 * - mismo mes: `"12–16 oct"`;
 * - distinto mes: `"28 oct – 3 nov"`;
 * - otro año: `"30 dic 2026 – 2 ene 2027"`, `"12–16 oct 2027"`.
 */
export function formatDateRange(start: string, endInclusive: string, today: string = todayIso()): string {
  const a = partsOf(start);
  const b = partsOf(endInclusive);
  if (!a || !b) return `${start} – ${endInclusive}`;
  if (start === endInclusive) return formatShortDate(start, today);
  const current = partsOf(today)?.year;
  if (a.year !== b.year) return `${dayMonth(a)} ${a.year} – ${dayMonth(b)} ${b.year}`;
  const suffix = a.year === current ? '' : ` ${a.year}`;
  if (a.month === b.month) return `${a.day}–${b.day} ${MONTHS_SHORT[a.month - 1]}${suffix}`;
  return `${dayMonth(a)} – ${dayMonth(b)}${suffix}`;
}
