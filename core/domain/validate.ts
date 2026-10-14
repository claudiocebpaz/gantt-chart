// Validaciones compartidas por las acciones y el revert (uso interno).
import { type Calendar, compareDates, isDateOnly } from './calendar';
import { domainError, quote } from './errors';
import type { ProjectGraph } from './graph';
import type { DateOnly, DomainError, ProjectState, Task, TaskType } from './types';

/** `''` (lo que manda PocketBase para una relación vacía) y `undefined` pasan a `null`. */
export function normalizeRef(value: string | null | undefined): string | null {
  return value ? value : null;
}

export function checkText(text: string): DomainError | null {
  return text.trim() === '' ? domainError('invalid-text', 'El nombre no puede quedar vacío.') : null;
}

export function checkProgress(progress: number): DomainError | null {
  return Number.isFinite(progress) && progress >= 0 && progress <= 100
    ? null
    : domainError('invalid-progress', 'El avance tiene que estar entre 0 y 100.');
}

export function checkSort(sort: number): DomainError | null {
  return Number.isFinite(sort) ? null : domainError('invalid-sort', 'El orden tiene que ser un número.');
}

const INVALID_DATE = 'Fecha inválida: usá el formato AAAA-MM-DD.';
const END_BEFORE_START = 'La fecha de fin tiene que ser posterior a la de inicio.';

/**
 * Fechas finales de una tarea sin hijas a partir de lo que pidió el usuario:
 * - milestone: `end = start`, se ignora el fin pedido;
 * - con fin explícito: ese fin;
 * - si era milestone y deja de serlo: 1 día;
 * - si solo cambia el inicio: conserva la duración (en unidades del calendario);
 * - si no: el fin que tenía.
 */
export function resolveDates(
  base: Pick<Task, 'start' | 'end' | 'type'> | null,
  type: TaskType,
  startIn: DateOnly | undefined,
  endIn: DateOnly | undefined,
  calendar: Calendar,
): { start: DateOnly; end: DateOnly } | DomainError {
  const start = startIn ?? base?.start;
  if (!isDateOnly(start) || (endIn !== undefined && !isDateOnly(endIn))) return domainError('invalid-dates', INVALID_DATE);
  let end: DateOnly;
  if (type === 'milestone') end = start;
  else if (endIn !== undefined) end = endIn;
  else if (!base || base.type === 'milestone') end = calendar.endFor(start, 1);
  else if (startIn !== undefined) end = calendar.endFor(start, calendar.diffDays(base.end, base.start));
  else end = base.end;
  if (type !== 'milestone' && compareDates(end, start) <= 0) return domainError('invalid-dates', END_BEFORE_START);
  return { start, end };
}

/**
 * ¿`taskId` puede ir dentro de `parentId`? El padre tiene que existir, estar activo, ser del mismo
 * proyecto y ser una fase, y no puede ser la misma tarea ni una descendiente.
 */
export function checkPlacement(
  state: ProjectState,
  taskId: string | null,
  project: string,
  parentId: string | null,
): DomainError | null {
  if (parentId === null) return null;
  if (parentId === taskId) return domainError('hierarchy-cycle', 'Una tarea no puede estar dentro de sí misma.');
  const parent = state.tasks.get(parentId);
  if (!parent || parent.deleted) return domainError('invalid-parent', 'La fase elegida no existe o fue borrada.');
  if (parent.project !== project) return domainError('invalid-parent', 'La fase elegida es de otro proyecto.');
  const seen = new Set<string>([parentId]);
  for (let a = parent.parent; a !== null && !seen.has(a); a = state.tasks.get(a)?.parent ?? null) {
    if (a === taskId) {
      return domainError('hierarchy-cycle', 'Una fase no puede ir dentro de una de sus propias tareas.');
    }
    seen.add(a);
  }
  if (parent.type !== 'summary') {
    return domainError('invalid-parent', `${quote(parent.text)} no es una fase: solo las fases pueden contener tareas.`);
  }
  return null;
}

/** `sort` para quedar al final de las hermanas activas en `parent` (sin contar `exclude`). */
export function nextSort(g: ProjectGraph, parent: string | null, exclude: string | null): number {
  const sorts = g
    .children(parent)
    .filter((t) => t.id !== exclude)
    .map((t) => t.sort);
  return sorts.length > 0 ? Math.max(...sorts) + 1 : 0;
}
