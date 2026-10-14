// Dobles de test del sync engine: un servidor en memoria con las reglas de versión de PocketBase,
// un Transport sobre él (con commits automáticos o controlados a mano) y un store en memoria.
import {
  type ChangesetDraft,
  createState,
  type Link,
  type ProjectState,
  type Task,
} from '@core/domain';
import type {
  ChangesetEntry,
  CommitBatch,
  CommitError,
  CommitResult,
  EntityKind,
  EntityOf,
  Notification,
  Page,
  ProjectSnapshot,
  RealtimeHandlers,
  StateChange,
  StoreAdapter,
  SyncStatus,
  Transport,
  Unsubscribe,
} from '@core/sync';
import { PROJECT, USER } from '../helpers';

export const AUTHOR = { id: USER, name: 'Usuaria', avatarUrl: null, avatarLargeUrl: null };

/**
 * Servidor en memoria. Un batch es atómico: si un update no cumple `version > guardada`, falla
 * entero con `version-conflict` (como el 404 de PocketBase) y no aplica nada.
 */
export class FakeServer {
  tasks = new Map<string, Task>();
  links = new Map<string, Link>();
  changesets: ChangesetEntry[] = [];
  private clock = 0;

  constructor(tasks: Task[] = [], links: Link[] = []) {
    for (const t of tasks) this.tasks.set(t.id, t);
    for (const l of links) this.links.set(l.id, l);
  }

  /** Lo que haría otro cliente: escribe directo una versión nueva. */
  write(entity: Task | Link): void {
    if ('source' in entity) this.links.set(entity.id, entity);
    else this.tasks.set(entity.id, entity);
  }

  apply(batch: CommitBatch): CommitResult {
    for (const [index, w] of batch.writes.entries()) {
      if (w.op === 'create') continue;
      const current = w.entity === 'task' ? this.tasks.get(w.id) : this.links.get(w.id);
      if (!current || w.version <= current.version) {
        return { ok: false, error: { code: 'version-conflict', message: 'not found', status: 404, index } };
      }
    }
    for (const w of batch.writes) {
      if (w.entity === 'task') {
        if (w.op === 'create') this.tasks.set(w.record.id, w.record);
        else this.tasks.set(w.id, { ...(this.tasks.get(w.id) as Task), ...w.fields, version: w.version });
      } else if (w.op === 'create') {
        this.links.set(w.record.id, w.record);
      } else {
        this.links.set(w.id, { ...(this.links.get(w.id) as Link), ...w.fields, version: w.version });
      }
    }
    const entry = this.entry(batch.changeset);
    this.changesets.unshift(entry);
    return { ok: true, changeset: entry };
  }

  entry(changeset: ChangesetDraft): ChangesetEntry {
    this.clock += 1;
    return { ...changeset, created: `2026-10-14 12:00:${String(this.clock).padStart(2, '0')}.000Z`, author: AUTHOR };
  }

  snapshot(): ProjectSnapshot {
    return {
      project: { id: PROJECT, name: 'Proyecto', description: '', owner: null, archived: false },
      members: [AUTHOR],
      tasks: [...this.tasks.values()],
      links: [...this.links.values()],
      history: [...this.changesets],
    };
  }
}

interface ManualCommit {
  batch: CommitBatch;
  resolve: (result: CommitResult) => void;
}

/** Transport sobre un FakeServer. En modo `manual` cada commit espera a que el test lo resuelva. */
export class FakeTransport implements Transport {
  readonly server: FakeServer;
  mode: 'auto' | 'manual' = 'auto';
  /** Si está, el próximo commit (en modo auto) devuelve este error sin tocar el servidor. */
  failNext: CommitError | null = null;
  /** Emitir los eventos realtime propios después de un commit OK (en modo auto). */
  echo = true;
  subscribeError: Error | null = null;

  readonly commits: CommitBatch[] = [];
  readonly manual: ManualCommit[] = [];
  readonly fetches: { entity: EntityKind; ids: string[] }[] = [];
  loads = 0;
  handlers: RealtimeHandlers | null = null;
  unsubscribed = false;
  /** Se ejecuta durante `loadProject`, antes de responder (para simular eventos en el medio). */
  onLoad: (() => void) | null = null;

  constructor(server: FakeServer) {
    this.server = server;
  }

  loadProject(projectId: string): Promise<ProjectSnapshot> {
    expectProject(projectId);
    this.loads += 1;
    const snapshot = this.server.snapshot();
    this.onLoad?.();
    return Promise.resolve(snapshot);
  }

  commit(batch: CommitBatch): Promise<CommitResult> {
    this.commits.push(batch);
    if (this.mode === 'manual') {
      return new Promise((resolve) => this.manual.push({ batch, resolve }));
    }
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = null;
      return Promise.resolve({ ok: false, error });
    }
    const result = this.server.apply(batch);
    if (result.ok && this.echo) this.emitEcho(batch, result.changeset);
    return Promise.resolve(result);
  }

  /** Resuelve el commit manual más viejo aplicándolo en el servidor (o con el error dado). */
  settle(error?: CommitError): CommitResult {
    const next = this.manual.shift();
    if (!next) throw new Error('No hay commits manuales pendientes');
    const result: CommitResult = error ? { ok: false, error } : this.server.apply(next.batch);
    next.resolve(result);
    return result;
  }

  fetch<E extends EntityKind>(entity: E, ids: readonly string[]): Promise<EntityOf[E][]> {
    this.fetches.push({ entity, ids: [...ids] });
    const source: ReadonlyMap<string, Task | Link> = entity === 'task' ? this.server.tasks : this.server.links;
    const found = ids.map((id) => source.get(id)).filter((x) => x !== undefined);
    return Promise.resolve(found as EntityOf[E][]);
  }

  getChangeset(id: string): Promise<ChangesetEntry | null> {
    return Promise.resolve(this.server.changesets.find((c) => c.id === id) ?? null);
  }

  loadChangesets(projectId: string): Promise<Page<ChangesetEntry>> {
    expectProject(projectId);
    const items = [...this.server.changesets];
    return Promise.resolve({ items, page: 1, perPage: 30, totalItems: items.length, hasMore: false });
  }

  subscribe(projectId: string, handlers: RealtimeHandlers): Promise<Unsubscribe> {
    expectProject(projectId);
    if (this.subscribeError) return Promise.reject(this.subscribeError);
    this.handlers = handlers;
    return Promise.resolve(() => {
      this.unsubscribed = true;
      return Promise.resolve();
    });
  }

  /** Los eventos que PocketBase manda después de un batch: una por escritura y el changeset. */
  emitEcho(batch: CommitBatch, changeset: ChangesetEntry): void {
    for (const w of batch.writes) {
      const id = w.op === 'create' ? w.record.id : w.id;
      if (w.entity === 'task') this.emitTask(w.op, this.server.tasks.get(id) as Task);
      else this.emitLink(w.op, this.server.links.get(id) as Link);
    }
    this.emitChangeset(changeset);
  }

  emitTask(action: 'create' | 'update' | 'delete', record: Task): void {
    this.handlers?.task({ action, record });
  }

  emitLink(action: 'create' | 'update' | 'delete', record: Link): void {
    this.handlers?.link({ action, record });
  }

  emitChangeset(record: ChangesetEntry): void {
    this.handlers?.changeset({ action: 'create', record });
  }
}

function expectProject(projectId: string): void {
  if (projectId !== PROJECT) throw new Error(`Proyecto inesperado: ${projectId}`);
}

/** Store en memoria que registra cada cambio. */
export class MemoryStore implements StoreAdapter {
  state: ProjectState = createState();
  readonly changes: StateChange[] = [];
  readonly history: ChangesetEntry[] = [];
  readonly statuses: SyncStatus[] = [];

  getState(): ProjectState {
    return this.state;
  }

  setState(state: ProjectState, change: StateChange): void {
    this.state = state;
    this.changes.push(change);
  }

  addChangesets(entries: ChangesetEntry[]): void {
    this.history.push(...entries);
  }

  setSyncStatus(status: SyncStatus): void {
    this.statuses.push(status);
  }

  task(id: string): Task {
    const t = this.state.tasks.get(id);
    if (!t) throw new Error(`No existe la tarea ${id}`);
    return t;
  }

  link(id: string): Link {
    const l = this.state.links.get(id);
    if (!l) throw new Error(`No existe el link ${id}`);
    return l;
  }
}

export class Notifications {
  readonly items: Notification[] = [];
  readonly notify = (n: Notification): void => {
    this.items.push(n);
  };
}

/** Espera a que se vacíe la cola de microtareas (promesas ya resueltas). */
export async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}
