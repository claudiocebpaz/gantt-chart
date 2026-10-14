/**
 * Utilidades para los tests de integración del sync (Fase 4): contexto del dominio con ids de
 * PocketBase, espera activa de eventos realtime y un transport que registra lo que recibe.
 */
import {
  type Action,
  applyAction,
  applyUpdated,
  calendarDays,
  createState,
  type DomainContext,
  type Link,
  type ProjectState,
  type Task,
} from '@core/domain';
import {
  type ChangesetEntry,
  type CommitBatch,
  prepareCommit,
  type RealtimeEvent,
  type RealtimeHandlers,
  type Unsubscribe,
} from '@core/sync';
import { newId } from '@/pb/ids';
import { PbTransport } from '@/pb/transport';

export function domainCtx(userId: string): DomainContext {
  return { calendar: calendarDays, newId, userId };
}

/** Espera hasta que `condition` dé true (o vence). */
export async function waitFor(condition: () => boolean, timeoutMs = 10_000, what = 'la condición'): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Se venció la espera de ${what} (${timeoutMs} ms)`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/**
 * Calcula una acción con el dominio y arma el batch como lo haría el sync engine. `next` es el
 * estado con lo optimista aplicado (versiones incrementadas).
 */
export function batchFor(state: ProjectState, action: Action, ctx: DomainContext): CommitBatch & { next: ProjectState } {
  const result = applyAction(state, action, ctx);
  if (!result.ok) throw new Error(`La acción falló en el dominio: ${result.error.code} ${result.error.message}`);
  const { writes, optimistic } = prepareCommit(result.changeset, result.updated);
  return { writes, changeset: result.changeset, next: applyUpdated(state, optimistic) };
}

export function stateOf(snapshot: { tasks: Task[]; links: Link[] }): ProjectState {
  return createState(snapshot.tasks, snapshot.links);
}

export interface RecordedEvents {
  tasks: RealtimeEvent<Task>[];
  links: RealtimeEvent<Link>[];
  changesets: RealtimeEvent<ChangesetEntry>[];
  reconnects: number;
}

export function emptyEvents(): RecordedEvents {
  return { tasks: [], links: [], changesets: [], reconnects: 0 };
}

/** PbTransport que además registra los eventos realtime que recibe antes de pasarlos al engine. */
export class RecordingTransport extends PbTransport {
  readonly events: RecordedEvents = emptyEvents();

  override subscribe(projectId: string, handlers: RealtimeHandlers): Promise<Unsubscribe> {
    return super.subscribe(projectId, {
      task: (e) => {
        this.events.tasks.push(e);
        handlers.task(e);
      },
      link: (e) => {
        this.events.links.push(e);
        handlers.link(e);
      },
      changeset: (e) => {
        this.events.changesets.push(e);
        handlers.changeset(e);
      },
      reconnect: () => {
        this.events.reconnects += 1;
        handlers.reconnect?.();
      },
    });
  }
}
