// Borrador del TaskDrawer (docs/ui-ux.md §6.6.1): qué campos tocó el usuario y cómo se combinan con la tarea viva del
// store. No decide nada del negocio: arma el `update-task` y /core lo valida y lo aplica (cascada incluida).
//
// Regla de realtime: cada campo que se ve es el que tipeó el usuario si lo tocó, o el valor vivo del store si no. Así un
// cambio de otra persona se refleja al instante en lo que no se está editando y nunca pisa lo que se está tipeando.
// Si otra persona cambió un campo que el usuario también tocó, es un conflicto: se avisa y el usuario elige.
import {
  type Calendar,
  compareDates,
  type DateOnly,
  fromDisplayEnd,
  type Task,
  type TaskPatch,
  type TaskType,
  toDisplayEnd,
} from '@core/domain';

/** Lo que muestra el drawer. Las fechas son las que ve el usuario: fin **inclusivo**. */
export interface DraftValues {
  text: string;
  type: TaskType;
  start: DateOnly;
  endIncl: DateOnly;
  assignee: string | null;
  progress: number;
  parent: string | null;
}

export type DraftField = keyof DraftValues;

export interface Draft {
  /** Campos que el usuario cambió (distintos del valor vivo al cambiarlos). */
  edits: Partial<DraftValues>;
  /** Valor vivo de cada campo editado en el momento en que el usuario lo tocó por primera vez. */
  bases: Partial<DraftValues>;
}

export const EMPTY_DRAFT: Draft = { edits: {}, bases: {} };

export function valuesOf(task: Task): DraftValues {
  return {
    text: task.text,
    type: task.type,
    start: task.start,
    endIncl: toDisplayEnd(task),
    assignee: task.assignee,
    progress: task.progress,
    parent: task.parent,
  };
}

/** Lo que se ve: lo editado encima de lo vivo. */
export function shownValues(live: DraftValues, draft: Draft): DraftValues {
  return { ...live, ...draft.edits };
}

export function isDirty(draft: Draft): boolean {
  return Object.keys(draft.edits).length > 0;
}

/**
 * Aplica cambios del usuario. Un campo que vuelve a su valor vivo deja de estar editado (y deja de contar para
 * "¿Descartar los cambios?").
 */
export function editDraft(draft: Draft, live: DraftValues, patch: Partial<DraftValues>): Draft {
  const edits: Partial<DraftValues> = { ...draft.edits };
  const bases: Partial<DraftValues> = { ...draft.bases };
  for (const key of Object.keys(patch) as DraftField[]) {
    const value = patch[key];
    if (value === live[key]) {
      delete edits[key];
      delete bases[key];
    } else {
      (edits as Record<DraftField, unknown>)[key] = value;
      if (!(key in bases)) (bases as Record<DraftField, unknown>)[key] = live[key];
    }
  }
  return { edits, bases };
}

/** Quita estos campos del borrador (vuelven a mostrar el valor vivo). */
export function dropFields(draft: Draft, fields: readonly DraftField[]): Draft {
  const edits = { ...draft.edits };
  const bases = { ...draft.bases };
  for (const key of fields) {
    delete edits[key];
    delete bases[key];
  }
  return { edits, bases };
}

/**
 * Campos que el usuario editó y que otra persona cambió después (el valor vivo ya no es el que había cuando los tocó).
 * Las fechas cuentan como un solo campo para el aviso.
 */
export function conflictingFields(draft: Draft, live: DraftValues): DraftField[] {
  return (Object.keys(draft.edits) as DraftField[]).filter((key) => key in draft.bases && draft.bases[key] !== live[key]);
}

/**
 * Cambiar el inicio mueve la tarea: conserva la duración (como /core y el Gantt), medida con el calendario del
 * contexto (`useProject.getState().calendar`), así un calendario de días hábiles (v2) no cambia esta pantalla.
 */
export function moveStart(shown: DraftValues, start: DateOnly, calendar: Calendar): Partial<DraftValues> {
  if (shown.type === 'milestone') return { start, endIncl: start };
  const duration = calendar.diffDays(fromDisplayEnd(shown.start, shown.endIncl, shown.type), shown.start);
  return { start, endIncl: toDisplayEnd({ start, end: calendar.endFor(start, duration), type: shown.type }) };
}

/** Cambiar el tipo: un hito tiene una sola fecha; un hito que pasa a tarea o fase dura 1 día (§6.6.1, /core). */
export function changeType(shown: DraftValues, type: TaskType): Partial<DraftValues> {
  if (type === shown.type) return { type };
  if (type === 'milestone' || shown.type === 'milestone') return { type, endIncl: shown.start };
  return { type };
}

/** Días que dura en el calendario del contexto (desde el fin inclusivo que se ve), o `null` para un hito. */
export function durationDays(values: Pick<DraftValues, 'type' | 'start' | 'endIncl'>, calendar: Calendar): number | null {
  if (values.type === 'milestone') return null;
  return calendar.diffDays(fromDisplayEnd(values.start, values.endIncl, values.type), values.start);
}

/**
 * Validación de forma del formulario (no de negocio): el fin inclusivo no puede quedar antes del inicio. Es la
 * versión "inclusiva" de la regla de /core, que habla del fin exclusivo y confundiría a quien ve el mismo día en los
 * dos campos.
 */
export function datesError(values: DraftValues): string | null {
  if (values.type === 'milestone') return null;
  return compareDates(values.endIncl, values.start) < 0 ? 'El fin no puede ser anterior al inicio.' : null;
}

/**
 * El `update-task` del borrador: solo los campos cuyo valor final difiere de la tarea viva. `null` si no cambia nada.
 * Las fechas viajan juntas (inicio y fin exclusivo) cuando el usuario tocó alguna.
 */
export function buildPatch(draft: Draft, task: Task, options: { datesLocked: boolean }): TaskPatch | null {
  const live = valuesOf(task);
  const shown = shownValues(live, draft);
  const patch: TaskPatch = {};
  const text = shown.text.trim();
  if (text !== task.text) patch.text = text;
  if (shown.type !== task.type) patch.type = shown.type;
  if (shown.assignee !== task.assignee) patch.assignee = shown.assignee;
  if (shown.progress !== task.progress) patch.progress = shown.progress;
  if (shown.parent !== task.parent) patch.parent = shown.parent;
  const datesTouched = 'start' in draft.edits || 'endIncl' in draft.edits;
  if (datesTouched && !options.datesLocked) {
    const end = fromDisplayEnd(shown.start, shown.endIncl, shown.type);
    if (shown.start !== task.start) patch.start = shown.start;
    if (end !== task.end || shown.type !== task.type) patch.end = end;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}
