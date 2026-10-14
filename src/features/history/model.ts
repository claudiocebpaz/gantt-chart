// Presentación del historial: textos y datos derivados para la pantalla. No decide nada de negocio: qué se
// revierte y qué entra en conflicto lo calcula /core (`revert`, `detectConflicts`); acá solo se arma lo que se ve.
import {
  type Change,
  type Conflict,
  type DomainError,
  type LinkData,
  type TaskData,
  type TaskField,
  type TaskType,
  toDisplayEnd,
} from '@core/domain';
import type { ChangesetEntry } from '@core/sync';
import { formatDateRange, formatShortDate, todayIso } from '@/ui';

/** Prefijo que pone /core en el resumen de una reversión (`"Revirtió: <resumen original>"`). */
const REVERT_PREFIX = 'Revirtió: ';
/** Prefijo de los errores de `revert` de /core (`"No se puede revertir: …"`). */
const CANNOT_REVERT_PREFIX = 'No se puede revertir: ';

/** `created` de PocketBase (`"YYYY-MM-DD HH:MM:SS.sssZ"`) → ISO que entiende cualquier navegador. */
export function toIsoTimestamp(created: string): string {
  return created.includes('T') ? created : created.replace(' ', 'T');
}

/** "Movió «X» +3 días" → "movió «X» +3 días" (va después del nombre del autor). */
export function lowerFirst(text: string): string {
  return text ? text.charAt(0).toLocaleLowerCase('es') + text.slice(1) : text;
}

function upperFirst(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase('es') + text.slice(1) : text;
}

/** Nombre de una tarea entre comillas latinas (docs/ui-ux.md §9.1). */
export function quoted(name: string): string {
  return `«${name}»`;
}

/** Resumen de una reversión sin el prefijo de /core: "Revirtió: Movió «X»" → "movió «X»". `null` si no lo tiene. */
export function revertedSummary(summary: string): string | null {
  return summary.startsWith(REVERT_PREFIX) ? lowerFirst(summary.slice(REVERT_PREFIX.length)) : null;
}

export function authorName(entry: Pick<ChangesetEntry, 'author'>): string {
  return entry.author?.name ?? 'Alguien';
}

/**
 * Qué entradas quedaron revertidas: id del changeset → la reversión vigente que lo deshizo.
 *
 * Una reversión está vigente si nadie la revirtió a su vez (revertir una reversión vuelve a aplicar el cambio
 * original). Solo se ve lo cargado: si la reversión está en otra página o fuera del filtro, la entrada no aparece
 * como revertida, y revertirla igual lo resuelve /core (no hay cambios para aplicar).
 */
export function revertedBy(items: readonly ChangesetEntry[]): Map<string, ChangesetEntry> {
  const reversions = new Map<string, ChangesetEntry[]>();
  for (const item of items) {
    if (item.reverts) reversions.set(item.reverts, [...(reversions.get(item.reverts) ?? []), item]);
  }
  const memo = new Map<string, ChangesetEntry | null>();
  const activeReverter = (id: string): ChangesetEntry | null => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    memo.set(id, null); // corta ciclos (no debería haberlos: una reversión siempre es posterior)
    // `items` viene del más nuevo al más viejo: gana la reversión vigente más reciente.
    const found = (reversions.get(id) ?? []).find((r) => activeReverter(r.id) === null) ?? null;
    memo.set(id, found);
    return found;
  };
  const result = new Map<string, ChangesetEntry>();
  for (const item of items) {
    const by = activeReverter(item.id);
    if (by) result.set(item.id, by);
  }
  return result;
}

/** Texto para un revert que /core no permite (o que no cambiaría nada). */
export function cannotRevertMessage(error: DomainError): string {
  if (error.code === 'no-changes') {
    return 'Las tareas ya están como antes de este cambio, así que no hay nada para revertir.';
  }
  const text = error.message.startsWith(CANNOT_REVERT_PREFIX)
    ? upperFirst(error.message.slice(CANNOT_REVERT_PREFIX.length))
    : error.message;
  if (error.code === 'invalid-parent') return `${text} Revertí primero el cambio que la eliminó.`;
  return text;
}

// ---------------------------------------------------------------------------
// Detalle de un changeset
// ---------------------------------------------------------------------------

/** Cómo resolver nombres que el changeset no trae (fases, predecesoras, responsables). */
export interface NameResolver {
  task: (id: string) => string | null;
  user: (id: string) => string | null;
  /** Hoy (`"YYYY-MM-DD"`), para mostrar el año solo cuando no es el actual. */
  today: string;
}

export interface FieldChange {
  label: string;
  /** `null` si no había valor antes (una creación). */
  before: string | null;
  after: string | null;
}

export type ChangeStatus = 'created' | 'deleted' | 'restored' | 'updated';

export interface ChangeRow {
  key: string;
  entity: 'task' | 'link';
  /** "«Diseño»" o "«Desarrollo» depende de «Diseño»". */
  title: string;
  status: ChangeStatus;
  fields: FieldChange[];
}

const TYPE_LABEL: Record<TaskType, string> = { task: 'Tarea', summary: 'Fase', milestone: 'Hito' };

/** Campos con artículo, para los conflictos ("cambió las fechas y el avance"). */
const FIELD_NOUN: Partial<Record<TaskField, string>> = {
  text: 'el nombre',
  start: 'las fechas',
  end: 'las fechas',
  progress: 'el avance',
  type: 'el tipo',
  parent: 'la fase',
  assignee: 'el responsable',
  sort: 'el orden',
};

function changedTaskFields(before: TaskData, after: TaskData): TaskField[] {
  return (Object.keys(after) as TaskField[]).filter((f) => before[f] !== after[f]);
}

function dates(task: TaskData, today: string): string {
  return formatDateRange(task.start, toDisplayEnd(task), today);
}

function namesOf(changes: readonly Change[], names: NameResolver): (id: string) => string {
  const local = new Map<string, string>();
  for (const c of changes) {
    if (c.entity !== 'task') continue;
    const text = c.after?.text ?? c.before?.text;
    if (text !== undefined) local.set(c.id, text);
  }
  return (id) => local.get(id) ?? names.task(id) ?? 'una tarea';
}

function linkTitle(link: LinkData, taskName: (id: string) => string): string {
  return `${quoted(taskName(link.target))} depende de ${quoted(taskName(link.source))}`;
}

function taskFields(before: TaskData | null, after: TaskData, names: NameResolver, taskName: (id: string) => string): FieldChange[] {
  const phase = (id: string | null) => (id === null ? 'Sin fase' : quoted(taskName(id)));
  const person = (id: string | null) => (id === null ? 'Sin asignar' : (names.user(id) ?? 'Otra persona'));
  const dateLabel = after.type === 'milestone' && (before === null || before.type === 'milestone') ? 'Fecha' : 'Fechas';

  if (before === null) {
    // Creación: los datos principales con los que nació.
    const fields: FieldChange[] = [
      { label: 'Tipo', before: null, after: TYPE_LABEL[after.type] },
      { label: dateLabel, before: null, after: dates(after, names.today) },
    ];
    if (after.parent !== null) fields.push({ label: 'Fase', before: null, after: phase(after.parent) });
    if (after.assignee !== null) fields.push({ label: 'Responsable', before: null, after: person(after.assignee) });
    return fields;
  }

  const changed = new Set(changedTaskFields(before, after));
  const fields: FieldChange[] = [];
  if (changed.has('text')) fields.push({ label: 'Nombre', before: before.text, after: after.text });
  if (changed.has('type')) fields.push({ label: 'Tipo', before: TYPE_LABEL[before.type], after: TYPE_LABEL[after.type] });
  if (changed.has('start') || changed.has('end')) {
    fields.push({ label: dateLabel, before: dates(before, names.today), after: dates(after, names.today) });
  }
  if (changed.has('progress')) fields.push({ label: 'Avance', before: `${before.progress}%`, after: `${after.progress}%` });
  if (changed.has('assignee')) fields.push({ label: 'Responsable', before: person(before.assignee), after: person(after.assignee) });
  if (changed.has('parent')) fields.push({ label: 'Fase', before: phase(before.parent), after: phase(after.parent) });
  // El orden solo se muestra si es lo único que cambió (al pasar de fase siempre cambia y no aporta).
  if (changed.has('sort') && fields.length === 0) fields.push({ label: 'Orden', before: null, after: 'Cambió de lugar en la lista' });
  return fields;
}

/** Tareas por fecha de inicio (se lee como el plan), después las dependencias, en el orden del changeset. */
function readingOrder(changes: readonly Change[]): Change[] {
  const start = (c: Change) => (c.entity === 'task' ? (c.after ?? c.before)?.start ?? '' : '');
  const text = (c: Change) => (c.entity === 'task' ? (c.after ?? c.before)?.text ?? '' : '');
  return changes
    .map((change, index) => ({ change, index }))
    .sort((a, b) => {
      if (a.change.entity !== b.change.entity) return a.change.entity === 'task' ? -1 : 1;
      if (a.change.entity === 'link') return a.index - b.index;
      return start(a.change).localeCompare(start(b.change)) || text(a.change).localeCompare(text(b.change), 'es') || a.index - b.index;
    })
    .map(({ change }) => change);
}

/** Las filas del detalle de un changeset: por tarea o dependencia, qué cambió (antes → después). */
export function describeChanges(changes: readonly Change[], names: NameResolver): ChangeRow[] {
  const taskName = namesOf(changes, names);
  const rows: ChangeRow[] = [];
  for (const change of readingOrder(changes)) {
    const data = change.after ?? change.before;
    if (!data) continue;
    const status: ChangeStatus =
      change.op === 'create'
        ? 'created'
        : change.op === 'delete' || change.after?.deleted === true
          ? 'deleted'
          : change.before?.deleted === true
            ? 'restored'
            : 'updated';
    if (change.entity === 'task') {
      const after = change.after ?? change.before!;
      const fields = status === 'deleted' ? [] : taskFields(change.op === 'create' ? null : change.before, after, names, taskName);
      rows.push({ key: `task-${change.id}`, entity: 'task', title: quoted(after.text), status, fields });
    } else {
      rows.push({ key: `link-${change.id}`, entity: 'link', title: linkTitle(change.after ?? change.before!, taskName), status, fields: [] });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Conflictos al revertir
// ---------------------------------------------------------------------------

export interface ConflictRow {
  key: string;
  title: string;
  /** Qué cambió después: "cambió las fechas y el avance", "la eliminaron". */
  what: string;
  /** Quién y cuándo (del historial cargado), si se sabe. */
  by: { name: string; date: string } | null;
}

export interface ConflictSummary {
  /** Cambios posteriores que revertir va a pisar. */
  overwritten: ConflictRow[];
  /** Cambios posteriores que se conservan (revertir solo vuelve atrás los campos que cambió el original). */
  kept: ConflictRow[];
}

function joinWithY(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

type AnyField = TaskField | keyof LinkData;

function describeFields(entity: 'task' | 'link', fields: readonly AnyField[], current: TaskData | LinkData): string {
  if (fields.includes('deleted')) {
    if (entity === 'link') return current.deleted ? 'la quitaron' : 'la restauraron';
    return current.deleted ? 'la eliminaron' : 'la restauraron';
  }
  const nouns = [...new Set(fields.map((f) => FIELD_NOUN[f as TaskField]).filter((n): n is string => n !== undefined))];
  return nouns.length > 0 ? `cambió ${joinWithY(nouns)}` : 'cambió';
}

/**
 * Los conflictos de revertir (`detectConflicts` de /core), listos para mostrar: por entidad, qué cambió después
 * del changeset que se revierte y, si está en el historial cargado, quién lo cambió por última vez y cuándo.
 * Los colaterales (`collateral: true`: lo que revertir borra por arrastre sin estar en el cambio) van entre lo que
 * se pisa, como "se borraría".
 *
 * `result` son las entidades como las deja `revert` de /core para ese changeset. Con eso se separa lo que revertir
 * va a pisar de lo que se conserva, sin repetir acá la regla de /core (revierte solo los campos que cambió el original).
 */
export function describeConflicts(
  conflicts: readonly Conflict[],
  target: ChangesetEntry,
  items: readonly ChangesetEntry[],
  names: NameResolver,
  result: { tasks: readonly TaskData[]; links: readonly LinkData[] },
): ConflictSummary {
  const taskName = namesOf(target.changes, names);
  // Changesets posteriores al que se revierte (los items van del más nuevo al más viejo).
  const index = items.findIndex((i) => i.id === target.id);
  const later = index === -1 ? items.filter((i) => i.created > target.created) : items.slice(0, index);
  const lastTouch = (entity: 'task' | 'link', id: string) =>
    later.find((entry) => entry.changes.some((c) => c.entity === entity && c.id === id)) ?? null;
  const reverted = {
    task: new Map<string, TaskData | LinkData>(result.tasks.map((t) => [t.id, t])),
    link: new Map<string, TaskData | LinkData>(result.links.map((l) => [l.id, l])),
  };

  const summary: ConflictSummary = { overwritten: [], kept: [] };
  for (const conflict of conflicts) {
    const touch = lastTouch(conflict.entity, conflict.id);
    const by = touch?.created
      ? { name: authorName(touch), date: formatShortDate(todayIso(new Date(toIsoTimestamp(touch.created))), names.today) }
      : null;
    const key = `${conflict.entity}-${conflict.id}`;
    const title =
      conflict.entity === 'link'
        ? linkTitle(conflict.current ?? conflict.expected, taskName)
        : quoted(conflict.current?.text ?? conflict.expected.text);
    const current: TaskData | LinkData | null = conflict.current;
    // Colateral: no estaba en el cambio, pero revertir la borra por arrastre (una hija o un vínculo agregados
    // después a una tarea cuya creación se deshace). Se pierde entera.
    if (conflict.collateral) {
      summary.overwritten.push({ key, title, what: 'se borraría', by });
      continue;
    }
    if (current === null) {
      summary.kept.push({ key, title, what: 'ya no existe', by });
      continue;
    }
    // Un campo se pisa si revertir lo deja distinto de como está hoy. Si revertir elimina la tarea (deshace su
    // creación), todo lo que se le cambió después se pierde con ella.
    const after = reverted[conflict.entity].get(conflict.id) as Record<string, unknown> | undefined;
    const now = current as unknown as Record<string, unknown>;
    const fields = conflict.fields as readonly AnyField[];
    const removes = after?.deleted === true && now.deleted === false;
    const overwritten = fields.filter((f) => after !== undefined && (removes || after[f] !== now[f]));
    const kept = fields.filter((f) => !overwritten.includes(f));
    if (overwritten.length > 0) {
      summary.overwritten.push({ key, title, what: describeFields(conflict.entity, overwritten, current), by });
    }
    if (kept.length > 0) summary.kept.push({ key, title, what: describeFields(conflict.entity, kept, current), by });
  }
  return summary;
}
