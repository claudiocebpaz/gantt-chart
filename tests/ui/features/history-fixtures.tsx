// Fixtures de la pantalla de Historial: el store real (createProjectStore + SyncEngine, createHistoryStore) sobre un
// servidor en memoria (FakeServer/FakeTransport de los tests del sync), conectado a los singletons que usa la pantalla.
// Los changesets se arman con el dominio real (`applyAction`), así el detalle y los conflictos son los de verdad.
import {
  type Action,
  type ChangesetDraft,
  applyAction,
  applyUpdated,
  calendarDays,
  type Calendar,
  createState,
  type Link,
  type ProjectState,
  revert as revertChangeset,
  type Task,
} from '@core/domain';
import type { ChangesetEntry, ChangesetQuery, Notification, Page, ProjectInfo, UserSummary } from '@core/sync';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { StoreApi, UseBoundStore } from 'zustand';
import { createAppRouter } from '@/router';
import { createHistoryStore, useHistory } from '@/store/history';
import { createProjectStore, useProject } from '@/store/project';
import { type SessionUser, useSession } from '@/store/session';
import { AppProviders } from '@/ui';
import { PROJECT, USER } from '../../core/helpers';
import { FakeServer, FakeTransport } from '../../core/sync/fakes';

export { PROJECT };

export const ANA: UserSummary = { id: USER, name: 'Ana Pérez', avatarUrl: null, avatarLargeUrl: null };
export const JUAN: UserSummary = { id: 'u2', name: 'Juan Gómez', avatarUrl: null, avatarLargeUrl: null };

export const SESSION_ANA: SessionUser = {
  id: ANA.id,
  name: ANA.name,
  email: 'ana@empresa.com',
  role: 'member',
  avatarUrl: null,
  avatarSmallUrl: null,
};

/** Servidor en memoria con proyecto y miembros propios; lo que se guarda queda a nombre de Ana (la sesión). */
export class HistoryServer extends FakeServer {
  project: ProjectInfo = { id: PROJECT, name: 'Lanzamiento web', description: '', owner: null, archived: false };
  members: UserSummary[] = [ANA, JUAN];

  override snapshot() {
    return { ...super.snapshot(), project: this.project, members: this.members };
  }

  override entry(changeset: ChangesetDraft): ChangesetEntry {
    return { ...super.entry(changeset), author: ANA };
  }
}

/** Arma un historial aplicando acciones con el dominio real, en orden. */
export class Scenario {
  state: ProjectState;
  /** Del más nuevo al más viejo (como los devuelve el servidor). */
  entries: ChangesetEntry[] = [];
  private ids = 0;
  private minute = 0;

  constructor(tasks: Task[], links: Link[] = []) {
    this.state = createState(tasks, links);
  }

  private stamp(): string {
    this.minute += 1;
    return `2026-10-13 10:${String(this.minute).padStart(2, '0')}:00.000Z`;
  }

  act(author: UserSummary, action: Action): ChangesetEntry {
    const result = applyAction(this.state, action, {
      calendar: calendarDays,
      newId: () => `cs${++this.ids}`,
      userId: author.id,
    });
    if (!result.ok) throw new Error(result.error.message);
    this.state = applyUpdated(this.state, result.updated);
    const entry: ChangesetEntry = { ...result.changeset, created: this.stamp(), author };
    this.entries.unshift(entry);
    return entry;
  }

  /** Revierte un changeset del escenario con el `revert` real del dominio. */
  revert(author: UserSummary, id: string): ChangesetEntry {
    const original = this.entries.find((e) => e.id === id);
    if (!original) throw new Error(`No existe el changeset ${id}`);
    const result = revertChangeset(original, this.state, {
      calendar: calendarDays,
      newId: () => `cs${++this.ids}`,
      userId: author.id,
    });
    if (!result.ok) throw new Error(result.error.message);
    this.state = applyUpdated(this.state, result.updated);
    const entry: ChangesetEntry = { ...result.changeset, created: this.stamp(), author };
    this.entries.unshift(entry);
    return entry;
  }

  server(): HistoryServer {
    const server = new HistoryServer([...this.state.tasks.values()], [...this.state.links.values()]);
    server.changesets = [...this.entries];
    return server;
  }
}

export interface HistorySetup {
  server: HistoryServer;
  transport: FakeTransport;
  notifications: Notification[];
  queries: ChangesetQuery[];
  /** Cierra el engine y devuelve los singletons a su estado inicial. */
  teardown: () => Promise<void>;
}

/** Copia el estado (con sus acciones) de un store hecho con la fábrica al singleton que usa la pantalla. */
function mirror<S>(target: UseBoundStore<StoreApi<S>>, source: UseBoundStore<StoreApi<S>>): () => void {
  target.setState(source.getState(), true);
  return source.subscribe((state) => target.setState(state, true));
}

export function setupHistory(
  server: HistoryServer,
  options: {
    perPage?: number;
    query?: (projectId: string, q: ChangesetQuery) => Promise<Page<ChangesetEntry>>;
    /** Calendario del contexto del dominio (por defecto, el del store: días corridos). */
    calendar?: Calendar;
  } = {},
): HistorySetup {
  const transport = new FakeTransport(server);
  const notifications: Notification[] = [];
  const queries: ChangesetQuery[] = [];
  let ids = 0;

  const query =
    options.query ??
    ((projectId: string, q: ChangesetQuery): Promise<Page<ChangesetEntry>> => {
      queries.push(q);
      const page = q.page ?? 1;
      const perPage = q.perPage ?? 30;
      const all = server.changesets.filter((c) => c.project === projectId && (!q.user || c.user === q.user));
      const items = all.slice((page - 1) * perPage, page * perPage);
      return Promise.resolve({ items, page, perPage, totalItems: all.length, hasMore: page * perPage < all.length });
    });

  const history = createHistoryStore({ query, perPage: options.perPage });
  const project = createProjectStore({
    transport,
    notify: (n) => notifications.push(n),
    newId: () => `new${String(++ids).padStart(12, '0')}`,
    calendar: options.calendar,
    onChangesets: (entries) => history.getState().receive(entries),
  });
  const stopHistory = mirror(useHistory, history);
  const stopProject = mirror(useProject, project);

  useSession.setState({ status: 'authenticated', user: SESSION_ANA, init: () => Promise.resolve() });

  return {
    server,
    transport,
    notifications,
    queries,
    teardown: async () => {
      stopHistory();
      stopProject();
      await project.getState().close();
      useHistory.setState(useHistory.getInitialState(), true);
      useProject.setState(useProject.getInitialState(), true);
      useSession.setState(useSession.getInitialState(), true);
    },
  };
}

export function renderApp(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createAppRouter({ history });
  render(
    <AppProviders forceTheme="light">
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { history, router };
}

/** Tarea de fixture (fin exclusivo, como el dominio). */
export function task(id: string, text: string, start: string, end: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    project: PROJECT,
    text,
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
