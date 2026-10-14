// Conversiones SVAR ↔ dominio (AGENTS §8.3). Es el ÚNICO lugar del adapter que construye o lee `Date`:
// el dominio trabaja con "YYYY-MM-DD" y SVAR con `Date` locales.
//
// Reglas de fechas (probadas con TZ America/Santiago, donde algunos días no tienen 00:00):
// - "YYYY-MM-DD" → `new Date(y, m - 1, d)`. Si la medianoche no existe, el navegador da la 01:00 del MISMO día.
// - `Date` → "YYYY-MM-DD" con getFullYear/getMonth/getDate (nunca toISOString). Se redondea al día más cercano: un
//   `Date` a las 23:00 se toma como el día siguiente. SVAR trabaja con días enteros (lengthUnit y durationUnit 'day',
//   date-fns addDays/differenceInCalendarDays), así que es solo un resguardo ante un corrimiento de una hora.
// - `end` es exclusivo en los dos lados. Un hito: en el dominio `end === start`; en SVAR `end` no viene (duration 0).
// - `parent`: `null` en el dominio ↔ `0` en SVAR.
import type { ILink, ITask, TID } from '@svar-ui/react-gantt';
import {
  addCalendarDays,
  type DateOnly,
  formatDateOnly,
  fromDisplayEnd,
  type Link,
  parseDateOnly,
  type Task,
  type TaskPatch,
  type TaskType,
} from '@core/domain';
import type { GanttTaskView } from './types';

/** Raíz del árbol de SVAR. En el dominio es `parent: null`. */
export const SVAR_ROOT = 0;

/** Marca de lo que el adapter re-emite a SVAR: los intercepts lo dejan pasar sin persistir. */
export const FROM_CORE = '__fromCore';

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

/** "YYYY-MM-DD" → `Date` local de ese día. Tira `RangeError` si la fecha no existe. */
export function toSvarDate(date: DateOnly): Date {
  const parts = parseDateOnly(date);
  if (!parts) throw new RangeError(`Fecha inválida: ${date}`);
  return new Date(parts.year, parts.month - 1, parts.day);
}

/** `Date` local → "YYYY-MM-DD" del día que ve el usuario (redondeado al día más cercano). */
export function fromSvarDate(date: Date): DateOnly {
  if (Number.isNaN(date.getTime())) throw new RangeError('Fecha inválida');
  const day = date.getHours() >= 12 ? new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) : date;
  return formatDateOnly({ year: day.getFullYear(), month: day.getMonth() + 1, day: day.getDate() });
}

/** Hoy en la zona del navegador, como "YYYY-MM-DD". */
export function todayDateOnly(now: Date = new Date()): DateOnly {
  return fromSvarDate(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
}

// ---------------------------------------------------------------------------
// Ids y jerarquía
// ---------------------------------------------------------------------------

/** Id de SVAR → id del dominio. */
export function fromSvarId(id: TID): string {
  return String(id);
}

/** Padre de SVAR (`0` es la raíz) → padre del dominio. */
export function fromSvarParent(parent: TID | null | undefined): string | null {
  if (parent === undefined || parent === null || parent === SVAR_ROOT || parent === '') return null;
  return String(parent);
}

/** Padre del dominio → padre de SVAR. */
export function toSvarParent(parent: string | null): TID {
  return parent ?? SVAR_ROOT;
}

// ---------------------------------------------------------------------------
// Tareas
// ---------------------------------------------------------------------------

const TASK_TYPES: readonly TaskType[] = ['task', 'summary', 'milestone'];

function isTaskType(value: unknown): value is TaskType {
  return typeof value === 'string' && (TASK_TYPES as readonly string[]).includes(value);
}

/**
 * Tarea del dominio → tarea de SVAR para cargarla o agregarla.
 * - `parent` es el padre **visible** (el que va en el árbol de SVAR), que puede no ser `task.parent`.
 * - No manda `duration`: si viniera, SVAR la usaría para recalcular `end`.
 * - `assignee` viaja como campo propio (SVAR acepta claves extra) para que el template lo tenga.
 */
export function toSvarTask(task: Task, options: { parent: string | null; open?: boolean }): ITask {
  const svar: ITask = {
    id: task.id,
    text: task.text,
    type: task.type,
    start: toSvarDate(task.start),
    progress: task.progress,
    parent: toSvarParent(options.parent),
    assignee: task.assignee,
  };
  if (task.type !== 'milestone') svar.end = toSvarDate(task.end);
  if (options.open !== undefined) svar.open = options.open;
  return svar;
}

/**
 * Lo que hay que mandar en un `update-task` de SVAR para pasar de `prev` a `next` (o todo si no hay `prev`), o
 * `null` si no cambió nada que SVAR muestre.
 * - Nunca manda `id`, `parent` ni `open`: la jerarquía se cambia con `move-task` y la apertura es del usuario.
 * - Si cambia el inicio o el fin, manda los dos (con solo `start`, SVAR conservaría la duración vieja).
 * - En una fase con hijas (`container`) no manda fechas: SVAR las deriva de las hijas (min/max, igual que /core).
 */
export function toSvarUpdate(prev: Task | undefined, next: Task, options: { container: boolean }): Partial<ITask> | null {
  const all = prev === undefined;
  const out: Partial<ITask> = {};
  if (all || prev.text !== next.text) out.text = next.text;
  if (all || prev.progress !== next.progress) out.progress = next.progress;
  if (all || prev.assignee !== next.assignee) out.assignee = next.assignee;
  if (all || prev.type !== next.type) out.type = next.type;
  const datesChanged = all || prev.start !== next.start || prev.end !== next.end || prev.type !== next.type;
  if (datesChanged && !options.container) {
    out.start = toSvarDate(next.start);
    if (next.type !== 'milestone') out.end = toSvarDate(next.end);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Payload de un `update-task` de SVAR (edición en la grilla, editor) → **solo los campos que cambiaron** respecto
 * de la tarea del dominio. Así /core recibe la intención real: un `end` distinto con el mismo `start` en una fase
 * es un cambio de fin (y /core lo rechaza con `invalid-dates`).
 */
export function fromSvarTask(svar: Partial<ITask>, domain: Task): TaskPatch {
  const patch: TaskPatch = {};
  if (typeof svar.text === 'string' && svar.text !== domain.text) patch.text = svar.text;
  if (typeof svar.progress === 'number' && svar.progress !== domain.progress) patch.progress = svar.progress;
  if (isTaskType(svar.type) && svar.type !== domain.type) patch.type = svar.type;
  if (svar.start instanceof Date) {
    const start = fromSvarDate(svar.start);
    if (start !== domain.start) patch.start = start;
  }
  const type = patch.type ?? domain.type;
  if (type !== 'milestone' && svar.end instanceof Date) {
    const end = fromSvarDate(svar.end);
    if (end !== domain.end) patch.end = end;
  }
  if ('assignee' in svar) {
    const assignee = typeof svar.assignee === 'string' && svar.assignee !== '' ? svar.assignee : null;
    if (assignee !== domain.assignee) patch.assignee = assignee;
  }
  return patch;
}

/** Qué arrastró el usuario en una barra: moverla, o el borde de inicio o de fin. */
export type DragMode = 'move' | 'start' | 'end';

/**
 * Modo de un `update-task` con `diff`: al soltar, SVAR manda las fechas **previas** de lo que se arrastró
 * (`start` y `end` al mover; solo una al redimensionar).
 */
export function dragModeOf(svar: Partial<ITask>): DragMode | null {
  const start = svar.start instanceof Date;
  const end = svar.end instanceof Date;
  if (start && end) return 'move';
  if (start) return 'start';
  if (end) return 'end';
  return null;
}

/**
 * Fechas finales de un arrastre: las del dominio desplazadas `diff` días (con `lengthUnit: 'day'`, el `diff` de SVAR
 * es en días). Al redimensionar el inicio se manda también el fin (si no, /core movería la tarea entera; en una fase
 * con hijas, /core lo rechaza igual que redimensionar el fin). Un hito siempre se mueve.
 */
export function dragPatch(mode: DragMode, diff: number, domain: Task): TaskPatch {
  if (domain.type === 'milestone') return { start: addCalendarDays(domain.start, diff) };
  if (mode === 'move') return { start: addCalendarDays(domain.start, diff), end: addCalendarDays(domain.end, diff) };
  if (mode === 'start') return { start: addCalendarDays(domain.start, diff), end: domain.end };
  return { end: addCalendarDays(domain.end, diff) };
}

/** Tarea de SVAR (la que reciben templates y celdas) → vista en términos del dominio. */
export function toTaskView(svar: ITask): GanttTaskView {
  const type: TaskType = isTaskType(svar.type) ? svar.type : 'task';
  const start = svar.start instanceof Date ? fromSvarDate(svar.start) : '';
  const end = type !== 'milestone' && svar.end instanceof Date ? fromSvarDate(svar.end) : start;
  return {
    id: svar.id === undefined ? '' : fromSvarId(svar.id),
    text: typeof svar.text === 'string' ? svar.text : '',
    type,
    start,
    end,
    progress: typeof svar.progress === 'number' ? svar.progress : 0,
    assignee: typeof svar.assignee === 'string' && svar.assignee !== '' ? svar.assignee : null,
    parent: fromSvarParent(svar.parent),
  };
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/** Link del dominio → link de SVAR (finish-to-start es `e2s` en los dos). */
export function toSvarLink(link: Link): ILink {
  return { id: link.id, source: link.source, target: link.target, type: link.type };
}

// ---------------------------------------------------------------------------
// Lista (SVAR Grid)
// ---------------------------------------------------------------------------

/**
 * Valor de una celda editada en la Lista (`update-cell` de SVAR Grid) → campos para `update-task` de /core, o `null`
 * si no cambió nada. Las fechas llegan como `Date`; el fin es el **inclusivo** que ve el usuario y se pasa al
 * exclusivo del dominio (`fromDisplayEnd`). El avance llega como texto del input numérico: lo valida /core.
 */
export function fromListCell(column: string, value: unknown, domain: Task): TaskPatch | null {
  switch (column) {
    case 'text': {
      const text = typeof value === 'string' ? value : '';
      return text.trim() === domain.text ? null : { text };
    }
    case 'start': {
      if (!(value instanceof Date)) return null;
      const start = fromSvarDate(value);
      return start === domain.start ? null : { start };
    }
    case 'end': {
      if (!(value instanceof Date) || domain.type === 'milestone') return null;
      const end = fromDisplayEnd(domain.start, fromSvarDate(value), domain.type);
      return end === domain.end ? null : { end };
    }
    case 'assignee': {
      const assignee = typeof value === 'string' && value !== '' ? value : null;
      return assignee === domain.assignee ? null : { assignee };
    }
    case 'progress': {
      const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
      const progress = text === '' ? Number.NaN : Math.round(Number(text));
      return progress === domain.progress ? null : { progress };
    }
    default:
      return null;
  }
}
