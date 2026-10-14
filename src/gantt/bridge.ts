// Puente entre el store del proyecto y SVAR: lleva a SVAR lo que el dominio decidió.
//
// - **Espejo.** Por id, el objeto `Task`/`Link` del dominio que SVAR muestra (el último que se le aplicó). Un cambio
//   del store se compara por identidad: si el objeto del store es el mismo que el del espejo, SVAR ya lo tiene.
// - **Reconciliar** = llevar a SVAR un conjunto de ids: alta (`add-task`/`add-link`), baja (`delete-task`/
//   `delete-link`), lugar en el árbol (`move-task`) y campos (`update-task`). Todo con la marca `__fromCore`, que los
//   intercepts dejan pasar sin persistir. Lo usan los handlers para re-emitir `result.updated` (AGENTS §8.3) y la
//   suscripción al store para los cambios que no vienen del adapter (toolbar, TaskDrawer, otros usuarios, rollback,
//   recarga).
// - **Snapshot.** Una carga (`load`) no se reconcilia: SVAR se re-inicializa con tareas y links nuevos (props
//   `tasks`/`links`), y el espejo pasa a ser ese snapshot.
// - **Fases.** A una fase con hijas no se le mandan fechas (ni al cargar ni al reconciliar): SVAR las deriva de las
//   hijas que muestra (min/max, la misma regla que /core; lo verifica un test de contrato). Así en pantalla una fase
//   nunca contradice a sus tareas, y SVAR nunca mueve hijas por su cuenta (`moveSummaryKids`), ni siquiera si el
//   evento realtime de la fase llega antes que los de sus hijas.
import type { IApi, ILink, ITask, TID } from '@svar-ui/react-gantt';
import type { Link, ProjectState, Task } from '@core/domain';
import type { DispatchResult, StateChange } from '@core/sync';
import { selectVisibleTasks } from '@/store/project';
import { FROM_CORE, fromSvarId, fromSvarParent, toSvarDate, toSvarLink, toSvarTask, toSvarUpdate } from './mapping';

// ---------------------------------------------------------------------------
// Vista del dominio: lo que SVAR tiene que mostrar
// ---------------------------------------------------------------------------

/** Las tareas visibles (no borradas) en el orden del árbol, con su padre visible y sus hermanas. */
export interface ProjectView {
  /** Recorrido en profundidad: cada fase antes que sus hijas, hermanas por `sort` (y por id). */
  order: readonly Task[];
  /** Padre visible (`null` en la raíz; una tarea cuyo padre está borrado va a la raíz). */
  parentOf: ReadonlyMap<string, string | null>;
  /** Hijas visibles por padre visible (`null` = raíz), en orden. */
  children: ReadonlyMap<string | null, readonly Task[]>;
  /** Fases con al menos una hija visible: sus fechas las deriva SVAR. */
  containers: ReadonlySet<string>;
}

const viewCache = new WeakMap<ProjectState['tasks'], ProjectView>();
const NO_MEMBERS: never[] = [];

export function projectView(state: ProjectState): ProjectView {
  const cached = viewCache.get(state.tasks);
  if (cached) return cached;
  const order = selectVisibleTasks({ state, members: NO_MEMBERS });
  const visible = new Set(order.map((t) => t.id));
  const parentOf = new Map<string, string | null>();
  const children = new Map<string | null, Task[]>();
  const containers = new Set<string>();
  for (const t of order) {
    const parent = t.parent !== null && visible.has(t.parent) ? t.parent : null;
    parentOf.set(t.id, parent);
    const siblings = children.get(parent);
    if (siblings) siblings.push(t);
    else children.set(parent, [t]);
    if (parent !== null) containers.add(parent);
  }
  const view: ProjectView = { order, parentOf, children, containers };
  viewCache.set(state.tasks, view);
  return view;
}

/** Hermanas visibles de una tarea (sin ella) y su vecina anterior y siguiente en el dominio. */
export function domainNeighbours(view: ProjectView, id: string): { prev: Task | null; next: Task | null } {
  const parent = view.parentOf.get(id) ?? null;
  const siblings = view.children.get(parent) ?? [];
  const index = siblings.findIndex((t) => t.id === id);
  if (index < 0) return { prev: null, next: null };
  return { prev: siblings[index - 1] ?? null, next: siblings[index + 1] ?? null };
}

const linksByTaskCache = new WeakMap<ProjectState['links'], ReadonlyMap<string, readonly string[]>>();

/** Ids de los links (también borrados) que tocan cada tarea, como origen o destino. */
function linksByTask(state: ProjectState): ReadonlyMap<string, readonly string[]> {
  const cached = linksByTaskCache.get(state.links);
  if (cached) return cached;
  const index = new Map<string, string[]>();
  const add = (task: string, link: string) => {
    const list = index.get(task);
    if (list) list.push(link);
    else index.set(task, [link]);
  };
  for (const link of state.links.values()) {
    add(link.source, link.id);
    add(link.target, link.id);
  }
  linksByTaskCache.set(state.links, index);
  return index;
}

/** Links activos cuyas dos tareas están visibles. */
function activeLinks(state: ProjectState, view: ProjectView): Link[] {
  const out: Link[] = [];
  for (const link of state.links.values()) {
    if (!link.deleted && view.parentOf.has(link.source) && view.parentOf.has(link.target)) out.push(link);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Snapshot (carga y re-inicialización)
// ---------------------------------------------------------------------------

export interface GanttSnapshot {
  /** Estado del dominio del que salió. */
  source: ProjectState;
  /** Props `tasks` y `links` de SVAR (objetos nuevos: SVAR los normaliza en el lugar). */
  tasks: ITask[];
  links: ILink[];
  /** Lo que queda en el espejo. */
  mirror: { tasks: readonly Task[]; links: readonly Link[] };
}

/**
 * Snapshot para (re)inicializar SVAR. `isOpen(id)` conserva la apertura de las fases que ya se veían; las demás
 * arrancan abiertas. Una fase con hijas va sin fechas: SVAR las deriva al cargar (la misma regla que /core), así
 * en pantalla una fase nunca contradice a sus tareas.
 */
export function buildSnapshot(state: ProjectState, isOpen: (id: string) => boolean | undefined = () => undefined): GanttSnapshot {
  const view = projectView(state);
  const links = activeLinks(state, view);
  return {
    source: state,
    tasks: view.order.map((t) => {
      const svar = toSvarTask(t, {
        parent: view.parentOf.get(t.id) ?? null,
        open: t.type === 'summary' ? (isOpen(t.id) ?? true) : undefined,
      });
      if (view.containers.has(t.id)) {
        delete svar.start;
        delete svar.end;
      }
      return svar;
    }),
    links: links.map(toSvarLink),
    mirror: { tasks: view.order, links },
  };
}

// ---------------------------------------------------------------------------
// Puente
// ---------------------------------------------------------------------------

export interface ReconcileIds {
  tasks?: Iterable<string>;
  links?: Iterable<string>;
}

type ExecPayload = Record<string, unknown>;

export class GanttBridge {
  private api: IApi | null = null;
  private readonly mirrorTasks = new Map<string, Task>();
  private readonly mirrorLinks = new Map<string, Link>();
  /** > 0 mientras un handler despacha: la notificación `local` de ese dispatch la re-emite el handler. */
  private dispatching = 0;
  /** Se pidió un snapshot nuevo y SVAR todavía no se re-inicializó con él. */
  private waitingSnapshot = false;

  private readonly getState: () => ProjectState;

  constructor(getState: () => ProjectState) {
    this.getState = getState;
  }

  /** La api de SVAR (o `null` si el Gantt no está montado). */
  get svar(): IApi | null {
    return this.api;
  }

  attach(api: IApi): void {
    this.api = api;
  }

  detach(): void {
    this.api = null;
  }

  /** SVAR se (re)inicializó con este snapshot: el espejo pasa a ser lo que tiene. */
  adopt(snapshot: GanttSnapshot): void {
    this.mirrorTasks.clear();
    this.mirrorLinks.clear();
    for (const t of snapshot.mirror.tasks) this.mirrorTasks.set(t.id, t);
    for (const l of snapshot.mirror.links) this.mirrorLinks.set(l.id, l);
    this.waitingSnapshot = false;
  }

  /** Hay un snapshot nuevo en camino: hasta adoptarlo, los cambios se juntan (después, `reconcileAll`). */
  expectSnapshot(): void {
    this.waitingSnapshot = true;
  }

  /** Apertura actual de una fase en SVAR (para conservarla en un snapshot nuevo). */
  isOpen(id: string): boolean | undefined {
    const task = this.svarTask(id);
    return task ? Boolean(task.open) : undefined;
  }

  /** Corre el dispatch de un handler: la notificación `local` sincrónica que produce no se reconcilia acá. */
  dispatch(run: () => DispatchResult): DispatchResult {
    this.dispatching += 1;
    try {
      return run();
    } finally {
      this.dispatching -= 1;
    }
  }

  /** Cambio del store que no es una carga. */
  onStateChange(change: StateChange, state: ProjectState): void {
    if (this.waitingSnapshot || !this.api) return; // se cubre con reconcileAll al adoptar o al montar
    if (this.dispatching > 0 && change.origin === 'local') return; // lo re-emite el handler
    this.reconcile({ tasks: change.tasks, links: change.links }, state);
  }

  /** Reconciliar todo lo que conocen el espejo y el dominio. */
  reconcileAll(state: ProjectState = this.getState()): void {
    if (!this.api || this.waitingSnapshot) return;
    this.reconcile(
      {
        tasks: new Set([...this.mirrorTasks.keys(), ...state.tasks.keys()]),
        links: new Set([...this.mirrorLinks.keys(), ...state.links.keys()]),
      },
      state,
    );
  }

  /** Lleva a SVAR el estado del dominio de esos ids (y lo que dependa de ellos en el árbol). */
  reconcile(ids: ReconcileIds, state: ProjectState = this.getState()): void {
    if (!this.api) return;
    const view = projectView(state);
    const dirty = new Set(ids.tasks ?? []);
    // Si una tarea aparece, desaparece o se mueve, sus hijas (las del dominio y las que tiene SVAR) pueden cambiar
    // de lugar: por ejemplo, una hija que llegó antes que su fase restaurada quedó en la raíz.
    for (const id of [...dirty]) {
      for (const child of view.children.get(id) ?? []) dirty.add(child.id);
      for (const child of this.svarTask(id)?.data ?? []) dirty.add(fromSvarId(child.id ?? ''));
    }

    // 1. Altas, lugar y campos, en el orden del árbol (padres y hermanas anteriores primero).
    for (const task of view.order) if (dirty.has(task.id)) this.applyTask(task, view);
    // 2. Bajas (borrar una fase en SVAR se lleva sus descendientes y sus links).
    for (const id of dirty) {
      if (view.parentOf.has(id)) continue;
      if (this.svarTask(id)) this.exec('delete-task', { id });
      this.mirrorTasks.delete(id);
    }
    // 3. Lo que una baja se llevó sin querer (no debería pasar) vuelve.
    for (const task of view.order) if (dirty.has(task.id) && !this.svarTask(task.id)) this.applyTask(task, view);
    this.pruneMirror();

    // 4. Links, con las dos tareas ya en su lugar. También los que tocan una tarea que cambió: un link cuyo evento
    //    llegó antes que el de su tarea no se pudo dibujar, y se dibuja cuando la tarea aparece.
    const links = new Set(ids.links ?? []);
    const touching = linksByTask(state);
    for (const id of dirty) for (const linkId of touching.get(id) ?? []) links.add(linkId);
    for (const id of links) this.applyLink(id, state, view);
  }

  /** Vuelve a mostrar en SVAR la tarea como está en el dominio (después de un cambio que /core rechazó). */
  restoreTask(id: string, state: ProjectState = this.getState()): void {
    if (!this.api) return;
    const view = projectView(state);
    const task = state.tasks.get(id);
    if (!task || !view.parentOf.has(id) || !this.svarTask(id)) return;
    this.placeTask(id, state);
    const payload = toSvarUpdate(undefined, task, { container: view.containers.has(id) });
    if (payload) this.exec('update-task', { id, task: payload });
    this.mirrorTasks.set(id, task);
  }

  /** Pone la tarea en SVAR en su lugar del árbol del dominio (padre y hermana anterior). */
  placeTask(id: string, state: ProjectState = this.getState()): void {
    const view = projectView(state);
    if (!view.parentOf.has(id)) return;
    this.place(id, view);
  }

  /**
   * Selecciona en SVAR sin avisarle a la pantalla (la selección vino de afuera: la URL). `null` deselecciona.
   * Con una tarea, SVAR la muestra (scroll vertical y horizontal).
   */
  select(id: string | null): void {
    if (!this.api) return;
    const selected = this.api.getState().selected ?? [];
    if (id === null) {
      for (const current of [...selected]) this.exec('select-task', { id: current, toggle: true, show: false });
      return;
    }
    if (selected.length === 1 && fromSvarId(selected[0] as TID) === id) return;
    if (!this.svarTask(id)) return;
    this.exec('select-task', { id, show: 'xy' });
  }

  /** Lleva el timeline a una fecha. */
  scrollToDate(date: string): void {
    this.exec('scroll-chart', { date: toSvarDate(date) });
  }

  /** ¿SVAR muestra esta tarea? */
  hasTask(id: string): boolean {
    return this.svarTask(id) !== undefined;
  }

  // -------------------------------------------------------------------------

  private exec(action: string, payload: ExecPayload): void {
    if (!this.api) return;
    void this.api.exec(action, { ...payload, [FROM_CORE]: true });
  }

  private svarTask(id: string): ITask | undefined {
    if (!this.api) return undefined;
    // `getTask` lee el árbol; para un id que no está devuelve undefined.
    return this.api.getTask(id);
  }

  private svarChildren(parent: string | null): ITask[] {
    if (!this.api) return [];
    const node = this.api.getState().tasks.byId(parent ?? 0) as ITask | undefined;
    return node?.data ?? [];
  }

  /** La hermana anterior en el dominio que ya está en SVAR (o `null` si va primera). */
  private previousPresent(id: string, view: ProjectView): string | null {
    const siblings = view.children.get(view.parentOf.get(id) ?? null) ?? [];
    const index = siblings.findIndex((t) => t.id === id);
    for (let i = index - 1; i >= 0; i--) {
      const candidate = siblings[i];
      if (candidate && this.svarTask(candidate.id)) return candidate.id;
    }
    return null;
  }

  private applyTask(task: Task, view: ProjectView): void {
    const container = view.containers.has(task.id);
    if (!this.svarTask(task.id)) {
      this.add(task, view);
      this.mirrorTasks.set(task.id, task);
      return;
    }
    this.place(task.id, view);
    const prev = this.mirrorTasks.get(task.id);
    if (prev === task) return;
    const payload = toSvarUpdate(prev, task, { container });
    if (payload) this.exec('update-task', { id: task.id, task: payload });
    this.mirrorTasks.set(task.id, task);
  }

  private add(task: Task, view: ProjectView): void {
    const parent = view.parentOf.get(task.id) ?? null;
    const svarTask = toSvarTask(task, { parent, open: task.type === 'summary' ? true : undefined });
    const base = { task: svarTask, select: false };
    const prev = this.previousPresent(task.id, view);
    if (prev !== null) {
      this.exec('add-task', { ...base, target: prev, mode: 'after' });
      return;
    }
    const first = this.svarChildren(parent).find((t) => fromSvarId(t.id ?? '') !== task.id);
    if (first?.id !== undefined) this.exec('add-task', { ...base, target: first.id, mode: 'before' });
    else if (parent !== null && this.svarTask(parent)) this.exec('add-task', { ...base, target: parent, mode: 'child' });
    else this.exec('add-task', { ...base, task: { ...svarTask, parent: 0 } });
  }

  private place(id: string, view: ProjectView): void {
    const node = this.svarTask(id);
    if (!node || !this.api) return;
    const parent = view.parentOf.get(id) ?? null;
    const prev = this.previousPresent(id, view);
    const branch = this.svarChildren(fromSvarParent(node.parent));
    const index = branch.findIndex((t) => fromSvarId(t.id ?? '') === id);
    const currentPrev = index > 0 ? fromSvarId(branch[index - 1]?.id ?? '') : null;
    if (fromSvarParent(node.parent) === parent && currentPrev === prev) return;
    if (prev !== null) {
      this.exec('move-task', { id, target: prev, mode: 'after' });
      return;
    }
    const first = this.svarChildren(parent).find((t) => fromSvarId(t.id ?? '') !== id);
    if (first?.id !== undefined) this.exec('move-task', { id, target: first.id, mode: 'before' });
    else if (parent !== null) this.exec('move-task', { id, target: parent, mode: 'child' });
  }

  private applyLink(id: string, state: ProjectState, view: ProjectView): void {
    if (!this.api) return;
    const svarLinks = this.api.getState().links;
    const link = state.links.get(id);
    const wanted = link && !link.deleted && view.parentOf.has(link.source) && view.parentOf.has(link.target) ? link : null;
    let current = svarLinks.byId(id) as ILink | undefined;
    if (wanted) {
      if (
        current &&
        (fromSvarId(current.source) !== wanted.source || fromSvarId(current.target) !== wanted.target || current.type !== wanted.type)
      ) {
        this.exec('delete-link', { id });
        current = undefined;
      }
      if (!current) this.exec('add-link', { id, link: toSvarLink(wanted) });
      this.mirrorLinks.set(id, wanted);
    } else {
      if (current) this.exec('delete-link', { id });
      this.mirrorLinks.delete(id);
    }
  }

  /** Saca del espejo lo que SVAR ya no tiene (descendientes y links que se llevó un `delete-task`). */
  private pruneMirror(): void {
    if (!this.api) return;
    for (const id of [...this.mirrorTasks.keys()]) if (!this.svarTask(id)) this.mirrorTasks.delete(id);
    const svarLinks = this.api.getState().links;
    for (const id of [...this.mirrorLinks.keys()]) if (!svarLinks.byId(id)) this.mirrorLinks.delete(id);
  }
}
