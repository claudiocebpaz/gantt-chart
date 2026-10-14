// Fixtures compartidos por los tests de dominio.
import { expect } from 'vitest';
import {
  type ActionResult,
  applyUpdated,
  calendarDays,
  type Calendar,
  type ChangesetDraft,
  createState,
  type DomainContext,
  type DomainErrorCode,
  type Link,
  type ProjectState,
  type Task,
  type TaskData,
  type Updated,
} from '@core/domain';

export const PROJECT = 'p1';
export const USER = 'u1';

/** Tarea común. `version: 1` por defecto para verificar que el dominio no la toca. */
export function task(id: string, start: string, end: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    project: PROJECT,
    text: id,
    start,
    end,
    progress: 0,
    type: 'task',
    parent: null,
    assignee: null,
    sort: 0,
    version: 1,
    deleted: false,
    ...extra,
  };
}

export function summary(id: string, start: string, end: string, extra: Partial<Task> = {}): Task {
  return task(id, start, end, { type: 'summary', ...extra });
}

export function milestone(id: string, date: string, extra: Partial<Task> = {}): Task {
  return task(id, date, date, { type: 'milestone', ...extra });
}

export function link(source: string, target: string, extra: Partial<Link> = {}): Link {
  return {
    id: `${source}>${target}`,
    project: PROJECT,
    source,
    target,
    type: 'e2s',
    version: 1,
    deleted: false,
    ...extra,
  };
}

export function state(tasks: Task[], links: Link[] = []): ProjectState {
  return createState(tasks, links);
}

/** Contexto determinista: ids `n1`, `n2`, … */
export function makeCtx(calendar: Calendar = calendarDays): DomainContext {
  let next = 0;
  return {
    calendar,
    newId: () => `n${++next}`,
    userId: USER,
  };
}

type Ok = Extract<ActionResult, { ok: true }>;

export function expectOk(result: ActionResult): Ok {
  if (!result.ok) {
    throw new Error(`Se esperaba ok, vino ${result.error.code}: ${result.error.message}`);
  }
  return result;
}

export function expectError(result: ActionResult, code: DomainErrorCode): void {
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe(code);
    expect(result.error.message).toMatch(/\S/);
  }
}

/** Ids de las tareas y links tocados, en el orden del resultado. */
export function updatedIds(updated: Updated): { tasks: string[]; links: string[] } {
  return { tasks: updated.tasks.map((t) => t.id), links: updated.links.map((l) => l.id) };
}

/** Fechas `[start, end]` de una tarea en un estado. */
export function datesOf(s: ProjectState, id: string): [string, string] {
  const t = s.tasks.get(id);
  if (!t) throw new Error(`No existe la tarea ${id}`);
  return [t.start, t.end];
}

/** Estado resultante de aplicar un resultado ok. */
export function next(s: ProjectState, result: ActionResult): ProjectState {
  return applyUpdated(s, expectOk(result).updated);
}

/** Snapshot sin `version`, armado a mano (independiente de `toTaskData`). */
export function data(t: Task): TaskData {
  return {
    id: t.id,
    project: t.project,
    text: t.text,
    start: t.start,
    end: t.end,
    progress: t.progress,
    type: t.type,
    parent: t.parent,
    assignee: t.assignee,
    sort: t.sort,
    deleted: t.deleted,
  };
}

/** Copia profunda congelada para verificar que nada muta los argumentos. */
export function snapshot(cs: ChangesetDraft): string {
  return JSON.stringify(cs);
}

/** Envuelve un calendario contando las llamadas a `endFor` por duración. */
export function spyCalendar(base: Calendar = calendarDays): { calendar: Calendar; endForCalls: number[] } {
  const endForCalls: number[] = [];
  const calendar: Calendar = {
    addDays: (d, n) => base.addDays(d, n),
    diffDays: (e, s) => base.diffDays(e, s),
    snapStart: (d) => base.snapStart(d),
    nextStart: (d) => base.nextStart(d),
    endFor: (s, duration) => {
      endForCalls.push(duration);
      return base.endFor(s, duration);
    },
  };
  return { calendar, endForCalls };
}
