// Historial del proyecto (changesets): filtro por usuario, carga incremental y realtime.
// Los changesets nuevos (propios confirmados y ajenos) llegan del sync engine vía `receive`.
// Revertir no está acá: es una acción del proyecto (`useProject.getState().revert(id)`).
import type { ChangesetEntry, ChangesetQuery, Page } from '@core/sync';
import { create } from 'zustand';
import { errorMessage } from '@/pb/errors';
import { HISTORY_PAGE_SIZE, listChangesets } from '@/pb/history';
import { pb } from '@/pb/client';
import type { LoadStatus } from './result';

export interface HistoryState {
  projectId: string | null;
  /** Filtro por usuario (`null`: todos). */
  user: string | null;
  /** Del más nuevo al más viejo, sin repetidos. */
  items: ChangesetEntry[];
  /** Última página cargada (0 si no se cargó ninguna). */
  page: number;
  hasMore: boolean;
  status: LoadStatus;
  /** `loadMore` en curso (la lista ya está visible). */
  loadingMore: boolean;
  error: string | null;
  /** Carga la primera página (reinicia la lista). */
  load: (projectId: string, options?: { user?: string | null }) => Promise<void>;
  /** Carga la página siguiente, si hay. */
  loadMore: () => Promise<void>;
  /** Cambia el filtro y recarga. */
  setUser: (user: string | null) => Promise<void>;
  /** Changesets nuevos del sync engine. Se suman si son del proyecto y pasan el filtro. */
  receive: (entries: readonly ChangesetEntry[]) => void;
  reset: () => void;
}

export interface HistoryStoreDeps {
  query: (projectId: string, query: ChangesetQuery) => Promise<Page<ChangesetEntry>>;
  perPage?: number;
}

/** Orden del servidor: `-created,-id`. */
function newestFirst(a: ChangesetEntry, b: ChangesetEntry): number {
  if (a.created !== b.created) return a.created < b.created ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

function merge(current: readonly ChangesetEntry[], incoming: readonly ChangesetEntry[]): ChangesetEntry[] {
  const byId = new Map(current.map((c) => [c.id, c]));
  for (const entry of incoming) byId.set(entry.id, entry);
  return [...byId.values()].sort(newestFirst);
}

const INITIAL = {
  projectId: null,
  user: null,
  items: [],
  page: 0,
  hasMore: false,
  status: 'idle' as LoadStatus,
  loadingMore: false,
  error: null,
};

export function createHistoryStore(deps: HistoryStoreDeps) {
  const perPage = deps.perPage ?? HISTORY_PAGE_SIZE;
  // Cada carga lleva un número: una respuesta vieja (otro filtro, otro proyecto) se descarta.
  let request = 0;

  return create<HistoryState>()((set, get) => ({
    ...INITIAL,

    load: async (projectId, options = {}) => {
      const user = options.user ?? null;
      const token = ++request;
      set({ projectId, user, items: [], page: 0, hasMore: false, status: 'loading', loadingMore: false, error: null });
      try {
        const page = await deps.query(projectId, { user, page: 1, perPage });
        if (token !== request) return;
        set((s) => ({ items: merge(s.items, page.items), page: 1, hasMore: page.hasMore, status: 'ready' }));
      } catch (error) {
        if (token === request) set({ status: 'error', error: errorMessage(error) });
      }
    },

    loadMore: async () => {
      const { projectId, user, page, hasMore, status, loadingMore } = get();
      if (!projectId || !hasMore || status !== 'ready' || loadingMore) return;
      const token = request;
      set({ loadingMore: true, error: null });
      try {
        const next = await deps.query(projectId, { user, page: page + 1, perPage });
        if (token !== request) return;
        // La lista pudo correrse por los changesets que llegaron por realtime: `merge` deduplica.
        set((s) => ({ items: merge(s.items, next.items), page: page + 1, hasMore: next.hasMore, loadingMore: false }));
      } catch (error) {
        if (token === request) set({ loadingMore: false, error: errorMessage(error) });
      }
    },

    setUser: async (user) => {
      const { projectId } = get();
      if (projectId) await get().load(projectId, { user });
    },

    receive: (entries) => {
      const { projectId, user, status } = get();
      if (!projectId || status === 'idle') return;
      const accepted = entries.filter((e) => e.project === projectId && e.created !== '' && (user === null || e.user === user));
      if (accepted.length > 0) set((s) => ({ items: merge(s.items, accepted) }));
    },

    reset: () => {
      request += 1;
      set(INITIAL);
    },
  }));
}

export const useHistory = createHistoryStore({ query: (projectId, query) => listChangesets(pb, projectId, query) });
