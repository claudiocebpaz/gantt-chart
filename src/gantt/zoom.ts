// Niveles de zoom del timeline (docs/ui-ux.md §7.1 y §7.3), fondo de los días (fines de semana y hoy) y "Hoy".
//
// - Día: arriba mes y año ("octubre 2026"), abajo el día ("lu 12"; hoy dice "Hoy"). 40 px por día.
// - Semana: arriba la semana ("12–18 oct"), abajo la inicial del día ("L"). 18 px por día (126 por semana). La unidad
//   mínima es el día para poder sombrear fines de semana y marcar hoy con `highlightDay`, que SVAR aplica solo a
//   escalas por día (ver docs/decisiones.md, Fase 5b).
// - Mes: arriba el año, abajo el mes ("oct"; el actual, resaltado). 120 px por mes. Sin línea de hoy en el cuerpo:
//   `highlightDay` no aplica a meses.
//
// Todos los formatos son funciones propias en español sobre "YYYY-MM-DD" (no dependen del locale de SVAR).
import { addCalendarDays, type DateOnly, dayOfWeek } from '@core/domain';
import { todayDateOnly } from './mapping';
import type { GanttScaleUnit, GanttZoom, GanttZoomLevel } from './types';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** Domingo primero (como `dayOfWeek`). */
const DAYS_2 = ['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá'];
const DAYS_1 = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

const year = (d: DateOnly) => Number(d.slice(0, 4));
const month = (d: DateOnly) => Number(d.slice(5, 7));
const day = (d: DateOnly) => Number(d.slice(8, 10));

/** Clase de las celdas de hoy (escala y fondo del timeline). */
export const TODAY_CLASS = 'gantt-today';
/** Clase de SVAR (documentada) para el fondo de fines de semana. */
export const WEEKEND_CLASS = 'wx-weekend';
/** Clase de la celda de escala del período actual (semana o mes que contiene hoy). */
export const CURRENT_PERIOD_CLASS = 'gantt-scale-current';

/** "2026-10-01" → "octubre 2026". */
export function formatMonthYear(date: DateOnly): string {
  return `${MONTHS[month(date) - 1]} ${year(date)}`;
}

/** "2026-10-12" → "lu 12" (o "Hoy" si es hoy). */
export function formatDayLabel(date: DateOnly, today: DateOnly = todayDateOnly()): string {
  if (date === today) return 'Hoy';
  return `${DAYS_2[dayOfWeek(date)]} ${day(date)}`;
}

/** Inicial del día: "L", "M"… */
export function formatDayInitial(date: DateOnly): string {
  return DAYS_1[dayOfWeek(date)]!;
}

/**
 * Semana de `start` a `next` (exclusivo): "12–18 oct", "28 sep – 4 oct". Si no es del año de hoy, con el año:
 * "5–11 ene 2027" (una semana que cruza el año va sin año: la siguiente lo muestra).
 */
export function formatWeekRange(start: DateOnly, next: DateOnly, today: DateOnly = todayDateOnly()): string {
  const end = addCalendarDays(next, -1);
  const suffix = year(start) === year(end) && year(start) !== year(today) ? ` ${year(start)}` : '';
  if (month(start) === month(end)) return `${day(start)}–${day(end)} ${MONTHS_SHORT[month(end) - 1]}${suffix}`;
  return `${day(start)} ${MONTHS_SHORT[month(start) - 1]} – ${day(end)} ${MONTHS_SHORT[month(end) - 1]}${suffix}`;
}

/** "2026-10-01" → "oct". */
export function formatMonthShort(date: DateOnly): string {
  return MONTHS_SHORT[month(date) - 1]!;
}

/** ¿Hoy cae en el período [start, next)? */
function containsToday(start: DateOnly, next: DateOnly, today: DateOnly = todayDateOnly()): boolean {
  return start <= today && today < next;
}

/**
 * Fondo de cada día del timeline y de su celda en la escala (`highlightDay`): fines de semana con la clase
 * documentada de SVAR y hoy con una propia (línea vertical y etiqueta). Estable: constante de módulo.
 */
export function highlightDay(date: DateOnly): string {
  const dow = dayOfWeek(date);
  const weekend = dow === 0 || dow === 6 ? WEEKEND_CLASS : '';
  const today = date === todayDateOnly() ? TODAY_CLASS : '';
  return weekend && today ? `${weekend} ${today}` : weekend || today;
}

/** Días aproximados por unidad (para saber cuántos días entran en el ancho visible). */
const UNIT_DAYS: Record<GanttScaleUnit, number> = { day: 1, week: 7, month: 30.44, quarter: 91.31, year: 365.25 };

/** Píxeles por día de un nivel (según su unidad más chica). */
export function pixelsPerDay(level: GanttZoomLevel): number {
  const units = level.scales.map((s) => UNIT_DAYS[s.unit] * s.step);
  return level.cellWidth / Math.min(...units);
}

const nextMonth = (d: DateOnly) => {
  const m = month(d);
  const y = year(d);
  return `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`;
};

/** Niveles de zoom de la app (docs/ui-ux.md §7.3). Estables: constante de módulo. */
export const ZOOM_LEVELS: Readonly<Record<GanttZoom, GanttZoomLevel>> = {
  day: {
    cellWidth: 40,
    scales: [
      { unit: 'month', step: 1, format: (start) => formatMonthYear(start) },
      { unit: 'day', step: 1, format: (start) => formatDayLabel(start) },
    ],
  },
  week: {
    cellWidth: 18,
    scales: [
      {
        unit: 'week',
        step: 1,
        format: (start, next) => formatWeekRange(start, next),
        css: (start) => (containsToday(start, addCalendarDays(start, 7)) ? CURRENT_PERIOD_CLASS : ''),
      },
      { unit: 'day', step: 1, format: (start) => formatDayInitial(start) },
    ],
  },
  month: {
    cellWidth: 120,
    scales: [
      { unit: 'year', step: 1, format: (start) => String(year(start)) },
      {
        unit: 'month',
        step: 1,
        format: (start) => formatMonthShort(start),
        css: (start) => (containsToday(start, nextMonth(start)) ? CURRENT_PERIOD_CLASS : ''),
      },
    ],
  },
};
