// Tipos del dominio. Contrato compartido con el sync engine (Fase 4) y el adapter de SVAR (Fase 5).
// TypeScript puro: sin DOM, sin Node, sin `Date`.

import type { Calendar } from './calendar';

/** Fecha sin hora, `"YYYY-MM-DD"`. Toda la aritmética pasa por `calendar.ts`. */
export type DateOnly = string;

export type TaskType = 'task' | 'summary' | 'milestone';

export interface Task {
  id: string;
  project: string;
  text: string;
  /** Primer día de la tarea. */
  start: DateOnly;
  /** Fin **exclusivo**: el día siguiente al último día. Milestone: `end === start`. */
  end: DateOnly;
  /** 0..100 */
  progress: number;
  type: TaskType;
  /** Fase (tarea `summary`) que la contiene, o `null` si está en la raíz. */
  parent: string | null;
  assignee: string | null;
  /** Orden entre hermanas (ascendente). */
  sort: number;
  /** Concurrencia optimista: la maneja el sync engine. El dominio nunca la modifica. */
  version: number;
  /** Borrado lógico. */
  deleted: boolean;
}

/** Finish-to-start (el valor que usa SVAR). Es un `select` en la base para sumar tipos en v2. */
export type LinkType = 'e2s';

export interface Link {
  id: string;
  project: string;
  /** Predecesora. */
  source: string;
  /** Sucesora. */
  target: string;
  type: LinkType;
  version: number;
  deleted: boolean;
}

export interface ProjectState {
  tasks: ReadonlyMap<string, Task>;
  links: ReadonlyMap<string, Link>;
}

/** Snapshot de una tarea sin `version` (lo que guarda un changeset). */
export type TaskData = Omit<Task, 'version'>;
/** Snapshot de un link sin `version` (lo que guarda un changeset). */
export type LinkData = Omit<Link, 'version'>;

/**
 * - `create`: `before` es `null`.
 * - `update`: cualquier cambio de campos, incluido restaurar un borrado (`deleted` true → false).
 * - `delete`: borrado lógico (`after.deleted === true`).
 */
export type ChangeOp = 'create' | 'update' | 'delete';

export interface TaskChange {
  entity: 'task';
  id: string;
  op: ChangeOp;
  before: TaskData | null;
  after: TaskData | null;
}

export interface LinkChange {
  entity: 'link';
  id: string;
  op: ChangeOp;
  before: LinkData | null;
  after: LinkData | null;
}

/** Un cambio de una entidad dentro de un changeset. Discriminado por `entity`. */
export type Change = TaskChange | LinkChange;

export interface ChangesetDraft {
  id: string;
  project: string;
  user: string;
  /** Texto legible en español, sin el nombre del usuario. */
  summary: string;
  changes: Change[];
  /** Id del changeset que este revierte, o `null`. */
  reverts: string | null;
}

/** Lo mínimo de un changeset que necesitan `revert` y `detectConflicts` (sirve el registro guardado). */
export type ChangesetLike = Pick<ChangesetDraft, 'id' | 'project' | 'summary' | 'changes'>;

export interface DomainContext {
  calendar: Calendar;
  /** Genera ids nuevos (los genera el cliente). */
  newId: () => string;
  userId: string;
}

export type DomainErrorCode =
  /** Agregar el link (o restaurarlo) cerraría un ciclo de dependencias. */
  | 'cycle'
  /** Link de una tarea a sí misma. */
  | 'self-link'
  /** Link entre una tarea y su fase ancestro o una descendiente. */
  | 'link-to-ancestor'
  /** Ya existe un link activo entre esas dos tareas. */
  | 'duplicate-link'
  /** Entidades de proyectos distintos. */
  | 'cross-project'
  /** La entidad no existe o está borrada. */
  | 'not-found'
  /** Fechas mal formadas o fuera de regla (fin <= inicio en una tarea, fechas de una fase con tareas). */
  | 'invalid-dates'
  | 'invalid-text'
  | 'invalid-progress'
  | 'invalid-sort'
  /** Cambio de tipo no permitido (una fase con tareas no puede dejar de ser fase). */
  | 'invalid-type'
  /** El padre no existe, está borrado, es de otro proyecto o no es una fase. */
  | 'invalid-parent'
  /** El padre nuevo es la misma tarea o una descendiente. */
  | 'hierarchy-cycle'
  /** Desplazamiento en días que no es un entero. */
  | 'invalid-delta'
  /** La acción no cambia nada: no hay changeset. */
  | 'no-changes';

export interface DomainError {
  code: DomainErrorCode;
  /** Mensaje en español, listo para mostrar. */
  message: string;
}

/** Entidades nuevas o modificadas por una acción, con la `version` que tenían (0 si son nuevas). */
export interface Updated {
  tasks: Task[];
  links: Link[];
}

export type ActionResult =
  | { ok: true; changeset: ChangesetDraft; updated: Updated }
  | { ok: false; error: DomainError };

/** Campos editables de una tarea. */
export type TaskPatch = Partial<
  Pick<TaskData, 'text' | 'start' | 'end' | 'progress' | 'type' | 'parent' | 'assignee' | 'sort'>
>;

/** Cambio directo del usuario sobre una tarea (lo que recibe `propagate`). */
export interface TaskUpdate {
  id: string;
  fields: TaskPatch;
}

/** Datos para crear una tarea. El id lo genera `ctx.newId()`. */
export interface NewTask {
  project: string;
  text: string;
  start: DateOnly;
  /** Fin exclusivo. Por defecto: 1 día (tarea o fase) o igual a `start` (milestone). */
  end?: DateOnly;
  /** Por defecto `'task'`. */
  type?: TaskType;
  parent?: string | null;
  assignee?: string | null;
  /** Por defecto 0. */
  progress?: number;
  /** Por defecto, al final de sus hermanas. */
  sort?: number;
}

/** Acciones del usuario. Cada una produce exactamente un changeset. */
export type Action =
  | { type: 'create-task'; task: NewTask }
  | { type: 'update-task'; id: string; fields: TaskPatch }
  | { type: 'move-task'; id: string; days: number }
  | { type: 'delete-task'; id: string }
  | { type: 'create-link'; source: string; target: string; linkType?: LinkType }
  | { type: 'delete-link'; id: string };

export type TaskField = keyof TaskData;
export type LinkField = keyof LinkData;

/**
 * Algo que revertir un changeset pisaría.
 *
 * - Directo (sin `collateral`): entidad del changeset cuyo estado actual difiere de su `after`.
 * - Colateral (`collateral: true`): entidad activa que **no** está en el changeset y que revertir borraría por
 *   arrastre (una hija o un link agregados después a una tarea cuya creación se revierte). `fields` es
 *   `['deleted']`, `current` es como está hoy y `expected` es como la dejaría revertir (`deleted: true`).
 */
export type Conflict =
  | {
      entity: 'task';
      id: string;
      /** Campos que difieren. Vacío si la entidad ya no está en el estado. */
      fields: TaskField[];
      expected: TaskData;
      current: TaskData | null;
      collateral?: true;
    }
  | {
      entity: 'link';
      id: string;
      fields: LinkField[];
      expected: LinkData;
      current: LinkData | null;
      collateral?: true;
    };
