// SyncEngine: orquesta el dominio, el store y el transport. No decide nada de negocio: las
// cascadas, los ciclos y los conflictos los calcula /core/domain; acá solo se aplica en forma
// optimista, se manda el batch, se deshace si falla y se integran los cambios de otros.
//
// Reglas (detalladas en core/sync/README.md):
// - Un commit en vuelo a la vez. Cada acción se calcula en el momento sobre el estado más reciente
//   (con lo optimista de las anteriores) y su batch espera su turno.
// - Las versiones se incrementan en el store al aplicar lo optimista: así una acción encolada que
//   toca la misma entidad manda `version + 2`, y el eco propio llega con una versión ya conocida.
// - Un evento (realtime, recarga o resincronización) se aplica solo si su `version` es mayor que la
//   local. Si es igual o menor es el eco propio o algo viejo, y se ignora.
// - Si un commit falla se descartan también las acciones encoladas detrás (se calcularon sobre él),
//   se deshace lo optimista de todas (de la más nueva a la más vieja, sin pisar lo que haya llegado
//   después por realtime) y se avisa una vez. Si fue un conflicto de versión, además se recarga lo
//   afectado.
import {
  type Action,
  type ActionResult,
  applyAction,
  applyUpdated,
  type ChangesetDraft,
  createState,
  detectConflicts,
  type DomainContext,
  type DomainError,
  type Link,
  type ProjectState,
  revert as revertChangeset,
  type Task,
  type Updated,
} from '../domain';
import { commitErrorNotification, MESSAGES } from './messages';
import type {
  ChangesetEntry,
  CommitError,
  CommitOutcome,
  CommitResult,
  DispatchResult,
  Notifier,
  ProjectSnapshot,
  RealtimeEvent,
  RealtimeHandlers,
  RevertPreview,
  StateChange,
  StateChangeOrigin,
  StoreAdapter,
  Transport,
  Unsubscribe,
  Write,
} from './types';
import { prepareCommit, writtenIds } from './writes';

export interface SyncEngineDeps {
  projectId: string;
  transport: Transport;
  store: StoreAdapter;
  /** Contexto del dominio: calendario, generador de ids (15 caracteres `[a-z0-9]`) y usuario actual. */
  ctx: DomainContext;
  notify: Notifier;
}

/** Ciclo de vida: `idle` → `starting` → `ready` → `disposed`. */
export type SyncEnginePhase = 'idle' | 'starting' | 'ready' | 'disposed';

interface Pending {
  changeset: ChangesetDraft;
  writes: Write[];
  /** Los objetos que se pusieron en el store (el rollback los reconoce por identidad). */
  applied: Updated;
  /** Lo que había antes de aplicar (`undefined` si la entidad no existía). */
  previous: { tasks: Map<string, Task | undefined>; links: Map<string, Link | undefined> };
  resolve: (outcome: CommitOutcome) => void;
  promise: Promise<CommitOutcome>;
}

const SKIPPED: Promise<CommitOutcome> = Promise.resolve({ status: 'skipped' });

function failed(error: DomainError): DispatchResult {
  return { ok: false, error, committed: SKIPPED };
}

const NOT_READY: DomainError = { code: 'not-found', message: 'El proyecto no está abierto.' };
const CHANGESET_NOT_FOUND: DomainError = { code: 'not-found', message: 'No encontramos ese cambio en el historial.' };

function isNewer(incoming: { version: number }, local: { version: number } | undefined): boolean {
  return local === undefined || incoming.version > local.version;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class SyncEngine {
  private readonly deps: SyncEngineDeps;
  private phase: SyncEnginePhase = 'idle';
  private readonly queue: Pending[] = [];
  private inFlight: Pending | null = null;
  private unsubscribe: Unsubscribe | null = null;
  /** Eventos realtime que llegaron antes de terminar la carga inicial. */
  private buffered: (() => void)[] = [];
  /** Changesets conocidos (cargados, propios en vuelo o confirmados, recibidos por realtime). */
  private readonly changesets = new Map<string, ChangesetEntry>();
  private idleWaiters: (() => void)[] = [];

  private readonly handlers: RealtimeHandlers = {
    task: (event) => this.onTask(event),
    link: (event) => this.onLink(event),
    changeset: (event) => this.onChangeset(event),
    reconnect: () => void this.resync(),
  };

  constructor(deps: SyncEngineDeps) {
    this.deps = deps;
  }

  get status(): SyncEnginePhase {
    return this.phase;
  }

  /** Commits en vuelo o en cola. */
  get pending(): number {
    return this.queue.length + (this.inFlight ? 1 : 0);
  }

  /**
   * Se suscribe al realtime del proyecto y después carga el snapshot (en ese orden, para no perder
   * eventos en el medio: los que llegan antes de la carga se aplican al terminar, con la regla de
   * versiones). Si el realtime no conecta, avisa y sigue sin él. Si la carga falla, tira.
   */
  async start(): Promise<ProjectSnapshot> {
    if (this.phase !== 'idle') throw new Error('SyncEngine.start() se puede llamar una sola vez.');
    this.phase = 'starting';
    try {
      this.unsubscribe = await this.deps.transport.subscribe(this.deps.projectId, this.handlers);
    } catch {
      if (this.isActive()) this.deps.notify({ kind: 'warning', text: MESSAGES.realtimeUnavailable });
    }
    if (!this.isActive()) {
      await this.closeSubscription();
      throw new Error('El SyncEngine se cerró durante la carga.');
    }

    let snapshot: ProjectSnapshot;
    try {
      snapshot = await this.deps.transport.loadProject(this.deps.projectId);
    } catch (error) {
      await this.closeSubscription();
      throw error;
    }
    if (!this.isActive()) throw new Error('El SyncEngine se cerró durante la carga.');

    this.rememberChangesets(snapshot.history);
    this.setState(createState(snapshot.tasks, snapshot.links), {
      origin: 'load',
      tasks: snapshot.tasks.map((t) => t.id),
      links: snapshot.links.map((l) => l.id),
    });
    this.phase = 'ready';
    const buffered = this.buffered;
    this.buffered = [];
    for (const apply of buffered) apply();
    return snapshot;
  }

  /**
   * Calcula la acción con el dominio sobre el estado actual, la aplica en forma optimista y encola
   * su commit. El resultado del dominio vuelve **sincrónico**; el commit sigue en segundo plano
   * (`committed`). Los errores del dominio no se notifican: los maneja quien llama.
   */
  dispatch(action: Action): DispatchResult {
    if (this.phase !== 'ready') return failed(NOT_READY);
    return this.submit(applyAction(this.deps.store.getState(), action, this.deps.ctx));
  }

  /**
   * Vista previa de revertir un changeset con el estado actual: los conflictos (la UI pide confirmación si hay) y
   * el dry-run de `revert` con el calendario del contexto (no aplica nada ni consume ids de `ctx.newId`).
   */
  async previewRevert(changesetId: string): Promise<RevertPreview> {
    const changeset = await this.findChangeset(changesetId);
    if (!changeset) return { ok: false, error: CHANGESET_NOT_FOUND };
    const state = this.deps.store.getState();
    const { calendar, userId } = this.deps.ctx;
    return {
      ok: true,
      changeset,
      conflicts: detectConflicts(changeset, state, this.deps.ctx),
      result: revertChangeset(changeset, state, { calendar, userId, newId: () => 'vista-previa' }),
    };
  }

  /** Revierte un changeset: un changeset nuevo, calculado por el dominio y commiteado como una acción. */
  async revert(changesetId: string): Promise<DispatchResult> {
    const changeset = await this.findChangeset(changesetId);
    if (!changeset) return failed(CHANGESET_NOT_FOUND);
    if (this.phase !== 'ready') return failed(NOT_READY);
    return this.submit(revertChangeset(changeset, this.deps.store.getState(), this.deps.ctx));
  }

  /** Suma changesets conocidos (por ejemplo, páginas del historial) para que revertir no los vuelva a pedir. */
  rememberChangesets(entries: readonly ChangesetEntry[]): void {
    for (const entry of entries) {
      if (entry.project === this.deps.projectId && !this.changesets.has(entry.id)) this.changesets.set(entry.id, entry);
    }
  }

  /** Resuelve cuando no queda ningún commit en vuelo ni en cola. */
  whenIdle(): Promise<void> {
    if (this.pending === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /**
   * Cierra las suscripciones y deja de tocar el store. Los commits ya encolados se siguen mandando
   * (cerrar el proyecto justo después de editar no pierde el cambio); si alguno falla, se avisa.
   */
  async dispose(): Promise<void> {
    if (this.phase === 'disposed') return;
    this.phase = 'disposed';
    this.buffered = [];
    await this.closeSubscription();
  }

  // -------------------------------------------------------------------------
  // Commits
  // -------------------------------------------------------------------------

  private submit(result: ActionResult): DispatchResult {
    if (!result.ok) return failed(result.error);
    const state = this.deps.store.getState();
    const { writes, optimistic } = prepareCommit(result.changeset, result.updated);
    const previous = {
      tasks: new Map(optimistic.tasks.map((t) => [t.id, state.tasks.get(t.id)] as const)),
      links: new Map(optimistic.links.map((l) => [l.id, state.links.get(l.id)] as const)),
    };
    this.setState(applyUpdated(state, optimistic), {
      origin: 'local',
      tasks: optimistic.tasks.map((t) => t.id),
      links: optimistic.links.map((l) => l.id),
    });
    // Conocido desde ya: así su eco por realtime se ignora aunque llegue antes que la respuesta.
    this.changesets.set(result.changeset.id, { ...result.changeset, created: '', author: null });

    let resolve: (outcome: CommitOutcome) => void = () => undefined;
    const promise = new Promise<CommitOutcome>((r) => {
      resolve = r;
    });
    this.queue.push({ changeset: result.changeset, writes, applied: optimistic, previous, resolve, promise });
    this.emitStatus();
    this.pump();
    return { ok: true, changeset: result.changeset, updated: optimistic, committed: promise };
  }

  private pump(): void {
    if (this.inFlight) return;
    const next = this.queue.shift();
    if (!next) {
      const waiters = this.idleWaiters;
      this.idleWaiters = [];
      for (const wake of waiters) wake();
      return;
    }
    this.inFlight = next;
    void this.run(next);
  }

  private async run(pending: Pending): Promise<void> {
    let result: CommitResult;
    try {
      result = await this.deps.transport.commit({ writes: pending.writes, changeset: pending.changeset });
    } catch (error) {
      // El transport no debería tirar; si lo hace, se trata como un rechazo.
      result = { ok: false, error: { code: 'unknown', message: errorMessage(error) } };
    }
    if (result.ok) this.confirm(pending, result.changeset);
    else await this.reject(pending, result.error);
    this.inFlight = null;
    this.emitStatus();
    this.pump();
  }

  private confirm(pending: Pending, entry: ChangesetEntry): void {
    // Las versiones ya se incrementaron al aplicar lo optimista: queda confirmar el changeset.
    this.changesets.set(entry.id, entry);
    if (this.isActive()) this.deps.store.addChangesets([entry]);
    pending.resolve({ status: 'committed', changeset: entry });
  }

  private async reject(pending: Pending, error: CommitError): Promise<void> {
    // Todo lo encolado se calculó sobre el estado optimista de esta acción: se descarta.
    const discarded = this.queue.splice(0);
    const all = [pending, ...discarded];
    for (const p of all) this.changesets.delete(p.changeset.id);
    if (this.isActive()) {
      this.rollback([...all].reverse());
      if (error.code === 'version-conflict') await this.reload(all.flatMap((p) => p.writes));
    }
    this.deps.notify(commitErrorNotification(error, discarded.length));
    pending.resolve({ status: 'rejected', error });
    for (const p of discarded) p.resolve({ status: 'discarded' });
  }

  /** Deshace lo optimista de `newestFirst`, salvo en las entidades que alguien pisó después. */
  private rollback(newestFirst: readonly Pending[]): void {
    const state = this.deps.store.getState();
    const tasks = new Map(state.tasks);
    const links = new Map(state.links);
    const changed = { tasks: new Set<string>(), links: new Set<string>() };
    for (const pending of newestFirst) {
      for (const t of pending.applied.tasks) {
        if (tasks.get(t.id) !== t) continue; // llegó algo más nuevo por realtime: se respeta
        const previous = pending.previous.tasks.get(t.id);
        if (previous) tasks.set(t.id, previous);
        else tasks.delete(t.id);
        changed.tasks.add(t.id);
      }
      for (const l of pending.applied.links) {
        if (links.get(l.id) !== l) continue;
        const previous = pending.previous.links.get(l.id);
        if (previous) links.set(l.id, previous);
        else links.delete(l.id);
        changed.links.add(l.id);
      }
    }
    if (changed.tasks.size === 0 && changed.links.size === 0) return;
    this.setState({ tasks, links }, { origin: 'rollback', tasks: [...changed.tasks], links: [...changed.links] });
  }

  /** Recarga del servidor lo que tocaban las escrituras y aplica lo que sea más nuevo. */
  private async reload(writes: readonly Write[]): Promise<void> {
    const ids = writtenIds(writes);
    try {
      const [tasks, links] = await Promise.all([
        ids.tasks.length > 0 ? this.deps.transport.fetch('task', ids.tasks) : Promise.resolve([]),
        ids.links.length > 0 ? this.deps.transport.fetch('link', ids.links) : Promise.resolve([]),
      ]);
      if (this.isActive()) this.merge({ tasks, links }, 'reload');
    } catch {
      this.deps.notify({ kind: 'error', text: MESSAGES.reloadFailed });
    }
  }

  // -------------------------------------------------------------------------
  // Realtime
  // -------------------------------------------------------------------------

  private onTask(event: RealtimeEvent<Task>): void {
    if (!this.acceptEvent(() => this.onTask(event))) return;
    if (event.record.project !== this.deps.projectId) return;
    if (event.action === 'delete') this.remove('task', event.record.id);
    else this.merge({ tasks: [event.record], links: [] }, 'remote');
  }

  private onLink(event: RealtimeEvent<Link>): void {
    if (!this.acceptEvent(() => this.onLink(event))) return;
    if (event.record.project !== this.deps.projectId) return;
    if (event.action === 'delete') this.remove('link', event.record.id);
    else this.merge({ tasks: [], links: [event.record] }, 'remote');
  }

  private onChangeset(event: RealtimeEvent<ChangesetEntry>): void {
    if (!this.acceptEvent(() => this.onChangeset(event))) return;
    const entry = event.record;
    // El log es append-only: solo interesan las altas. Un id conocido es el eco propio.
    if (event.action !== 'create' || entry.project !== this.deps.projectId || this.changesets.has(entry.id)) return;
    this.changesets.set(entry.id, entry);
    this.deps.store.addChangesets([entry]);
  }

  /** `true` si el evento se procesa ahora; si la carga no terminó, lo guarda para después. */
  private acceptEvent(retry: () => void): boolean {
    if (this.phase === 'ready') return true;
    if (this.phase === 'starting') this.buffered.push(retry);
    return false;
  }

  /** Después de una reconexión: recarga el proyecto e integra lo que sea más nuevo. */
  private async resync(): Promise<void> {
    if (this.phase !== 'ready') return;
    let snapshot: ProjectSnapshot;
    try {
      snapshot = await this.deps.transport.loadProject(this.deps.projectId);
    } catch {
      return; // se reintenta en la próxima reconexión
    }
    if (this.phase !== 'ready') return;
    this.merge({ tasks: snapshot.tasks, links: snapshot.links }, 'load');
    const fresh = snapshot.history.filter((c) => !this.changesets.has(c.id));
    this.rememberChangesets(fresh);
    if (fresh.length > 0) this.deps.store.addChangesets(fresh);
  }

  // -------------------------------------------------------------------------
  // Estado
  // -------------------------------------------------------------------------

  /** Aplica las entidades cuya `version` es mayor que la local (o que no existen localmente). */
  private merge(incoming: Updated, origin: StateChangeOrigin): void {
    const state = this.deps.store.getState();
    const tasks = incoming.tasks.filter((t) => t.project === this.deps.projectId && isNewer(t, state.tasks.get(t.id)));
    const links = incoming.links.filter((l) => l.project === this.deps.projectId && isNewer(l, state.links.get(l.id)));
    if (tasks.length === 0 && links.length === 0) return;
    this.setState(applyUpdated(state, { tasks, links }), {
      origin,
      tasks: tasks.map((t) => t.id),
      links: links.map((l) => l.id),
    });
  }

  /** Borrado físico (solo lo puede hacer un superuser): se quita del estado. */
  private remove(entity: 'task' | 'link', id: string): void {
    const state = this.deps.store.getState();
    if (entity === 'task' ? !state.tasks.has(id) : !state.links.has(id)) return;
    const tasks = new Map(state.tasks);
    const links = new Map(state.links);
    if (entity === 'task') tasks.delete(id);
    else links.delete(id);
    this.setState(
      { tasks, links },
      { origin: 'remote', tasks: entity === 'task' ? [id] : [], links: entity === 'link' ? [id] : [] },
    );
  }

  private async findChangeset(id: string): Promise<ChangesetEntry | null> {
    const known = this.changesets.get(id);
    if (known) return known;
    const fetched = await this.deps.transport.getChangeset(id);
    if (!fetched || fetched.project !== this.deps.projectId) return null;
    this.changesets.set(fetched.id, fetched);
    return fetched;
  }

  private setState(state: ProjectState, change: StateChange): void {
    if (this.isActive()) this.deps.store.setState(state, change);
  }

  private emitStatus(): void {
    if (this.isActive()) this.deps.store.setSyncStatus?.({ pending: this.pending });
  }

  private isActive(): boolean {
    return this.phase === 'starting' || this.phase === 'ready';
  }

  private async closeSubscription(): Promise<void> {
    const unsubscribe = this.unsubscribe;
    this.unsubscribe = null;
    if (!unsubscribe) return;
    try {
      await unsubscribe();
    } catch {
      // La conexión ya estaba cerrada: no hay nada que limpiar.
    }
  }
}
