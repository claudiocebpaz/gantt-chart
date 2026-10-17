// Proyecto abierto: info, miembros, tareas y links (el `ProjectState` del dominio) y el SyncEngine
// que los mantiene sincronizados. Es la única puerta para modificar tareas y links: el adapter de
// SVAR (Fase 5) y las pantallas (Fase 6) llaman a `dispatch` / `revert`.
import {
  type Action,
  calendarDays,
  type Calendar,
  createState,
  type Link,
  type ProjectState,
  type Task,
} from '@core/domain';
import {
  canRedo,
  canUndo,
  type ChangesetEntry,
  type DispatchResult,
  dropEntries,
  EMPTY_UNDO,
  peek,
  recordAction,
  settleStep,
  unsettleStep,
  type UndoDirection,
  type UndoEntry,
  type UndoStack,
  type Notifier,
  type ProjectInfo,
  type RevertPreview,
  type StateChange,
  type StoreAdapter,
  SyncEngine,
  type Transport,
  type UserSummary,
} from '@core/sync';
import { create } from 'zustand';
import { pb } from '@/pb/client';
import { errorMessage, type LoadErrorCode, loadErrorCode } from '@/pb/errors';
import { newId } from '@/pb/ids';
import { PbTransport } from '@/pb/transport';
import { useHistory } from './history';
import { pushNotification } from './notifications';
import type { LoadStatus } from './result';

/** Lo que deshacer o rehacer revertiría ahora: la entrada de la pila y la vista previa de revertirla. */
export interface UndoPreview {
  entry: UndoEntry;
  preview: RevertPreview;
}

/** Causa de un error al abrir el proyecto (ver `ProjectStoreState.errorCode`). */
export type ProjectErrorCode = LoadErrorCode;

export interface ProjectStoreState {
  projectId: string | null;
  /** Usuario con el que se abrió (autor de los changesets). */
  userId: string | null;
  status: LoadStatus;
  /** Error de carga en español (`status === 'error'`). */
  error: string | null;
  /**
   * Causa del error de carga (`status === 'error'`), para elegir qué mostrar: `not-found` (no existe, o no sos
   * miembro: PocketBase responde 404 en los dos casos), `forbidden`, `network` (sin conexión) o `unknown`.
   */
  errorCode: ProjectErrorCode | null;
  project: ProjectInfo | null;
  members: UserSummary[];
  /** Estado del dominio: todas las tareas y links, **incluidos los borrados**. Inmutable. */
  state: ProjectState;
  /** Último cambio de `state` y su origen (el adapter de SVAR re-dibuja lo que no sea `local`). */
  lastChange: StateChange | null;
  /** Commits en vuelo o en cola (para un indicador "Guardando…"). */
  pending: number;
  /**
   * Calendario de trabajo del contexto del dominio (el mismo que usa el sync engine). Las pantallas lo usan para la
   * aritmética de fechas que muestran (conservar la duración al cambiar el inicio, contar días), así en v2 un
   * calendario de días hábiles se enchufa acá sin tocarlas. No cambia al abrir o cerrar proyectos.
   */
  calendar: Calendar;
  /**
   * Deshacer / rehacer: los changesets propios de esta sesión en este proyecto (`dispatch` y `revert` los suman).
   * Se vacía al abrir y cerrar.
   */
  undoStack: UndoStack;

  /**
   * Abre el proyecto: crea el SyncEngine, se suscribe al realtime y carga. Con el mismo proyecto y
   * usuario ya abierto (o abriéndose), no hace nada. Con otro, cierra el anterior primero.
   */
  open: (projectId: string, userId: string) => Promise<void>;
  /** Cierra el proyecto (los commits pendientes se terminan de mandar). */
  close: () => Promise<void>;
  /**
   * Acción del usuario. Devuelve el resultado del dominio **sincrónico** (con `updated` ya aplicado
   * en el store) y `committed`, la promesa del guardado. Los errores del dominio no se notifican.
   */
  dispatch: (action: Action) => DispatchResult;
  /**
   * Vista previa de revertir un changeset: `{ ok: true, changeset, conflicts, result }`, con `result` el dry-run de
   * `revert` (con `calendar`). Sin conflictos se puede revertir sin preguntar; con `result.ok === false`, no se puede.
   */
  previewRevert: (changesetId: string) => Promise<RevertPreview>;
  /** Revierte un changeset (un changeset nuevo, que se commitea como cualquier acción). Se puede deshacer. */
  revert: (changesetId: string) => Promise<DispatchResult>;
  /**
   * Vista previa de deshacer o rehacer: la entrada de arriba de la pila y `previewRevert` de ella, o `null` si la
   * pila está vacía. Si ya no se puede revertir (`preview.ok` o `preview.result.ok` en `false`), la entrada se saca
   * de la pila: el que llama muestra el motivo.
   */
  previewStep: (direction: UndoDirection) => Promise<UndoPreview | null>;
  /**
   * Deshace o rehace la entrada `expectedId` (la que devolvió `previewStep`): la revierte (un changeset de
   * reversión, como Revertir en el Historial) y la pasa a la otra pila. Falla con `not-found` si ya no está arriba.
   * Con un error del dominio la entrada se descarta. Si el guardado de la reversión se pierde, la entrada vuelve a su
   * pila (sigue vigente), salvo que también se haya perdido el suyo.
   */
  step: (direction: UndoDirection, expectedId: string) => Promise<DispatchResult>;
  /** El `ProjectState` actual (lo usa el adapter de SVAR fuera de React). */
  getSnapshot: () => ProjectState;
}

export interface ProjectStoreDeps {
  transport: Transport;
  notify: Notifier;
  newId: () => string;
  calendar?: Calendar;
  /** Changesets nuevos (propios confirmados y ajenos) para el historial. */
  onChangesets?: (entries: ChangesetEntry[]) => void;
}

const EMPTY_STATE: ProjectState = createState();

const NOT_OPEN: DispatchResult = {
  ok: false,
  error: { code: 'not-found', message: 'El proyecto no está abierto.' },
  committed: Promise.resolve({ status: 'skipped' }),
};

const STALE_STEP: DispatchResult = {
  ok: false,
  error: { code: 'not-found', message: 'Tus últimos cambios se actualizaron mientras tanto. Probá de nuevo.' },
  committed: Promise.resolve({ status: 'skipped' }),
};

const CLOSED = {
  projectId: null,
  userId: null,
  status: 'idle' as LoadStatus,
  error: null,
  errorCode: null,
  project: null,
  members: [],
  state: EMPTY_STATE,
  lastChange: null,
  pending: 0,
  undoStack: EMPTY_UNDO,
};

export function createProjectStore(deps: ProjectStoreDeps) {
  let engine: SyncEngine | null = null;
  let opening: Promise<void> | null = null;
  // Cada apertura lleva un número; lo de una apertura vieja (ya cerrada) no toca el store.
  let generation = 0;
  const calendar = deps.calendar ?? calendarDays;

  return create<ProjectStoreState>()((set, get) => {
    /** Saca entradas de la pila (solo si el proyecto sigue siendo el mismo). */
    const forget = (from: SyncEngine, ids: string[]) => {
      if (engine === from) set((s) => ({ undoStack: dropEntries(s.undoStack, ids) }));
    };
    /** Changesets cuyo guardado no llegó al servidor (su cambio se deshizo solo). */
    const lost = new Set<string>();
    /** Si el guardado no llega al servidor, el cambio se deshizo solo: sus entradas ya no van. */
    const forgetIfLost = (from: SyncEngine, result: DispatchResult, ids: string[]) => {
      void result.committed.then((outcome) => {
        if (outcome.status !== 'rejected' && outcome.status !== 'discarded') return;
        for (const id of ids) lost.add(id);
        forget(from, ids);
      });
    };
    /** Una acción nueva del usuario: arriba de la pila de deshacer. */
    const record = (from: SyncEngine, result: DispatchResult) => {
      if (!result.ok || engine !== from) return;
      const { id, summary } = result.changeset;
      set((s) => ({ undoStack: recordAction(s.undoStack, { id, summary }) }));
      forgetIfLost(from, result, [id]);
    };

    return {
      ...CLOSED,
      calendar,

      open: (projectId, userId) => {
        const current = get();
        if (current.projectId === projectId && current.userId === userId && current.status !== 'error') {
          return opening ?? Promise.resolve();
        }
        // El anterior se cierra en segundo plano: desde acá ya no toca el store.
        const previous = engine;
        engine = null;
        void previous?.dispose();

        const mine = ++generation;
        const live = () => mine === generation;
        const adapter: StoreAdapter = {
          getState: () => get().state,
          setState: (state, change) => {
            if (live()) set({ state, lastChange: change });
          },
          addChangesets: (entries) => {
            if (live()) deps.onChangesets?.(entries);
          },
          setSyncStatus: (status) => {
            if (live()) set({ pending: status.pending });
          },
        };
        const created = new SyncEngine({
          projectId,
          transport: deps.transport,
          store: adapter,
          ctx: { calendar, newId: deps.newId, userId },
          notify: deps.notify,
        });
        engine = created;
        set({ ...CLOSED, projectId, userId, status: 'loading' });

        opening = (async () => {
          try {
            const snapshot = await created.start();
            if (live()) set({ status: 'ready', project: snapshot.project, members: snapshot.members });
          } catch (error) {
            if (!live()) return;
            engine = null;
            void created.dispose();
            set({ status: 'error', error: errorMessage(error), errorCode: loadErrorCode(error) });
          } finally {
            if (live()) opening = null;
          }
        })();
        return opening;
      },

      close: async () => {
        const closing = engine;
        engine = null;
        opening = null;
        generation += 1;
        set(CLOSED);
        await closing?.dispose();
      },

      dispatch: (action) => {
        const current = engine;
        if (!current) return NOT_OPEN;
        const result = current.dispatch(action);
        record(current, result);
        return result;
      },

      previewRevert: (changesetId) =>
        engine
          ? engine.previewRevert(changesetId)
          : Promise.resolve({ ok: false, error: { code: 'not-found', message: 'El proyecto no está abierto.' } }),

      revert: async (changesetId) => {
        const current = engine;
        if (!current) return NOT_OPEN;
        const result = await current.revert(changesetId);
        record(current, result);
        return result;
      },

      previewStep: async (direction) => {
        const current = engine;
        const entry = peek(get().undoStack, direction);
        if (!current || !entry) return null;
        const preview = await current.previewRevert(entry.id);
        if (!preview.ok || !preview.result.ok) forget(current, [entry.id]);
        return { entry, preview };
      },

      step: async (direction, expectedId) => {
        const current = engine;
        if (!current) return NOT_OPEN;
        const entry = peek(get().undoStack, direction);
        if (entry?.id !== expectedId) return STALE_STEP;
        const result = await current.revert(entry.id);
        if (!result.ok) {
          forget(current, [entry.id]);
          return result;
        }
        const inverse = { id: result.changeset.id, summary: entry.summary };
        if (engine === current) set((s) => ({ undoStack: settleStep(s.undoStack, direction, entry.id, inverse) }));
        void result.committed.then((outcome) => {
          if (engine !== current || (outcome.status !== 'rejected' && outcome.status !== 'discarded')) return;
          lost.add(inverse.id);
          // El engine volvió atrás la reversión: `entry` sigue vigente y vuelve a su pila, salvo que su propio
          // guardado también se haya perdido (estaba antes en la cola y se rechazó: su `forgetIfLost` corre antes).
          if (lost.has(entry.id)) forget(current, [inverse.id]);
          else set((s) => ({ undoStack: unsettleStep(s.undoStack, direction, entry, inverse.id) }));
        });
        return result;
      },

      getSnapshot: () => get().state,
    };
  });
}

export const useProject = createProjectStore({
  transport: new PbTransport(pb),
  notify: pushNotification,
  newId,
  onChangesets: (entries) => useHistory.getState().receive(entries),
});

// ---------------------------------------------------------------------------
// Selectores. Devuelven referencias estables mientras no cambie lo que leen (Zustand 5 necesita
// selectores estables: uno que arma un array nuevo en cada llamada produce un loop de renders).
// ---------------------------------------------------------------------------

type ProjectSlice = Pick<ProjectStoreState, 'state' | 'members'>;

function compareSiblings(a: Task, b: Task): number {
  if (a.sort !== b.sort) return a.sort - b.sort;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

const visibleCache = new WeakMap<ProjectState['tasks'], Task[]>();

/**
 * Tareas no borradas en orden jerárquico (recorrido en profundidad): cada fase seguida de sus
 * hijas, las hermanas por `sort` (y por id si empatan). Una tarea cuyo padre no está visible va a
 * la raíz.
 */
export function selectVisibleTasks(s: ProjectSlice): Task[] {
  const cached = visibleCache.get(s.state.tasks);
  if (cached) return cached;
  const active = [...s.state.tasks.values()].filter((t) => !t.deleted);
  const ids = new Set(active.map((t) => t.id));
  const children = new Map<string | null, Task[]>();
  for (const t of active) {
    const parent = t.parent !== null && ids.has(t.parent) ? t.parent : null;
    children.set(parent, [...(children.get(parent) ?? []), t]);
  }
  const ordered: Task[] = [];
  const visit = (parent: string | null) => {
    for (const t of (children.get(parent) ?? []).sort(compareSiblings)) {
      ordered.push(t);
      visit(t.id);
    }
  };
  visit(null);
  visibleCache.set(s.state.tasks, ordered);
  return ordered;
}

export interface Predecessor {
  link: Link;
  task: Task;
}

const predecessorsCache = new WeakMap<ProjectState, Map<string, Predecessor[]>>();

/** Predecesoras activas de una tarea (links no borrados desde tareas no borradas), por inicio. */
export function selectPredecessors(s: ProjectSlice, taskId: string): Predecessor[] {
  let byTask = predecessorsCache.get(s.state);
  if (!byTask) {
    byTask = new Map();
    predecessorsCache.set(s.state, byTask);
  }
  const cached = byTask.get(taskId);
  if (cached) return cached;
  const result: Predecessor[] = [];
  for (const link of s.state.links.values()) {
    if (link.deleted || link.target !== taskId) continue;
    const task = s.state.tasks.get(link.source);
    if (task && !task.deleted) result.push({ link, task });
  }
  result.sort((a, b) => (a.task.start < b.task.start ? -1 : a.task.start > b.task.start ? 1 : compareSiblings(a.task, b.task)));
  byTask.set(taskId, result);
  return result;
}

/** Una tarea por id (también si está borrada), o `undefined`. */
export function selectTask(s: ProjectSlice, id: string): Task | undefined {
  return s.state.tasks.get(id);
}

export function selectMembers(s: ProjectSlice): UserSummary[] {
  return s.members;
}

const membersCache = new WeakMap<UserSummary[], ReadonlyMap<string, UserSummary>>();

/** Miembros por id (para mostrar el avatar del responsable). */
export function selectMembersById(s: ProjectSlice): ReadonlyMap<string, UserSummary> {
  let map = membersCache.get(s.members);
  if (!map) {
    map = new Map(s.members.map((m) => [m.id, m]));
    membersCache.set(s.members, map);
  }
  return map;
}

export function selectIsSaving(s: Pick<ProjectStoreState, 'pending'>): boolean {
  return s.pending > 0;
}

/** La próxima acción que deshacer revertiría, o `null`. */
export function selectNextUndo(s: Pick<ProjectStoreState, 'undoStack'>): UndoEntry | null {
  return peek(s.undoStack, 'undo');
}

/** La próxima acción que rehacer volvería a aplicar, o `null`. */
export function selectNextRedo(s: Pick<ProjectStoreState, 'undoStack'>): UndoEntry | null {
  return peek(s.undoStack, 'redo');
}

export function selectCanUndo(s: Pick<ProjectStoreState, 'undoStack'>): boolean {
  return canUndo(s.undoStack);
}

export function selectCanRedo(s: Pick<ProjectStoreState, 'undoStack'>): boolean {
  return canRedo(s.undoStack);
}
