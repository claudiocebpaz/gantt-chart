// Lo que comparten los handlers: acceso al dominio, el puente a SVAR y el patrón de AGENTS §8.3
// (interceptar → /core decide → re-emitir con `__fromCore`).
import type { Action, ActionResult, ProjectState } from '@core/domain';
import type { DispatchResult, Notification } from '@core/sync';
import type { GanttBridge } from '../bridge';
import { FROM_CORE } from '../mapping';

/** Callbacks hacia la pantalla (se leen en el momento: pueden cambiar entre renders). */
export interface GanttCallbacks {
  onSelectTask?: (id: string) => void;
  onOpenTask?: (id: string) => void;
  /** Si está, los pedidos de borrar una tarea que vienen de SVAR (Backspace, Ctrl+D) se delegan acá. */
  onDeleteTask?: (id: string) => void;
}

export interface HandlerDeps {
  bridge: GanttBridge;
  /** Estado actual del dominio (incluye borrados). */
  state(): ProjectState;
  /** Proyecto abierto (o `null`). */
  projectId(): string | null;
  /** `dispatch` del store del proyecto. */
  dispatch(action: Action): DispatchResult;
  notify(notification: Notification): void;
  /** Solo lectura (proyecto archivado): ningún handler modifica nada. */
  readonly(): boolean;
  callbacks(): GanttCallbacks;
}

/** ¿Lo re-emitió el adapter? Pasa directo, sin persistir. */
export function isFromCore(ev: unknown): boolean {
  return typeof ev === 'object' && ev !== null && (ev as Record<string, unknown>)[FROM_CORE] === true;
}

/**
 * El patrón obligatorio: /core decide (vía el store, que además persiste), y si acepta se re-emite a SVAR lo que
 * cambió (`result.updated`) con `__fromCore`. Si rechaza, aviso (salvo `no-changes`, que no es un error).
 * Devuelve el resultado del dominio; quien llama devuelve `false` al intercept (la acción original la reemplazamos).
 */
export function commit(deps: HandlerDeps, action: Action): ActionResult {
  const result = deps.bridge.dispatch(() => deps.dispatch(action));
  if (!result.ok) {
    if (result.error.code !== 'no-changes') deps.notify({ kind: 'error', text: result.error.message });
    return result;
  }
  deps.bridge.reconcile({
    tasks: result.updated.tasks.map((t) => t.id),
    links: result.updated.links.map((l) => l.id),
  });
  return result;
}

/** Id de la tarea que creó una acción (el que generó el dominio). */
export function createdTaskId(result: ActionResult): string | null {
  if (!result.ok) return null;
  return result.changeset.changes.find((c) => c.entity === 'task' && c.op === 'create')?.id ?? null;
}
