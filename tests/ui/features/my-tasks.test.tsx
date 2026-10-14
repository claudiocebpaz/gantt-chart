import { addCalendarDays, type Task } from '@core/domain';
import type { UserSummary } from '@core/sync';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { StoreApi, UseBoundStore } from 'zustand';
import { createAppRouter } from '@/router';
import { createMyTasksStore, type MyTask, type MyTasksApi, useMyTasks } from '@/store/myTasks';
import { createProjectsStore, type ProjectSummary, type ProjectsApi, useProjects } from '@/store/projects';
import { type SessionUser, useSession } from '@/store/session';
import { AppProviders, todayIso } from '@/ui';

// Mis tareas (docs/ui-ux.md §6.9) sobre los stores reales (createMyTasksStore, createProjectsStore) con una API falsa
// que filtra como PocketBase. Las fechas son relativas a hoy, para probar "Vencida" y "Vence hoy".

const ANA: SessionUser = { id: 'u1', name: 'Ana Pérez', email: 'ana@empresa.com', role: 'member', avatarUrl: null, avatarSmallUrl: null };
const ANA_SUMMARY: UserSummary = { id: 'u1', name: 'Ana Pérez', avatarUrl: null, avatarLargeUrl: null };

const WEB = { id: 'p1', name: 'Lanzamiento web' };
const APP = { id: 'p2', name: 'App móvil' };

const today = todayIso();
const day = (n: number) => addCalendarDays(today, n);

function task(id: string, project: string, text: string, start: string, end: string, extra: Partial<Task> = {}): Task {
  return { id, project, text, start, end, progress: 0, type: 'task', parent: null, assignee: ANA.id, sort: 0, version: 1, deleted: false, ...extra };
}

const DISENO = { id: 'f-diseno', name: 'Diseño' };

const MINE: MyTask[] = [
  // Terminó anteayer y no está hecha: vencida.
  { task: task('t-over', WEB.id, 'Relevamiento', day(-5), day(-1), { progress: 40 }), project: WEB, phase: null },
  // Su último día es hoy.
  {
    task: task('t-today', WEB.id, 'Wireframes', day(-2), day(1), { progress: 20, parent: DISENO.id }),
    project: WEB,
    phase: DISENO,
  },
  { task: task('t-later', WEB.id, 'Maqueta', day(1), day(5), { parent: DISENO.id }), project: WEB, phase: DISENO },
  { task: task('t-done', WEB.id, 'Kickoff', day(-10), day(-9), { progress: 100 }), project: WEB, phase: null },
  { task: task('t-ms', APP.id, 'Entrega', day(3), day(3), { type: 'milestone' }), project: APP, phase: null },
  { task: task('t-app', APP.id, 'Diseño app', day(0), day(4), { progress: 60 }), project: APP, phase: null },
];

function summary(p: { id: string; name: string }, members: UserSummary[]): ProjectSummary {
  return { ...p, description: '', owner: null, archived: false, members, created: '', updated: '' };
}

/** Copia el estado (con sus acciones) de un store hecho con la fábrica al singleton que usa la pantalla. */
function mirror<S>(target: UseBoundStore<StoreApi<S>>, source: UseBoundStore<StoreApi<S>>): () => void {
  target.setState(source.getState(), true);
  return source.subscribe((state) => target.setState(state, true));
}

interface Setup {
  calls: Parameters<MyTasksApi>[1][];
}

let stops: (() => void)[] = [];

function setup({ items = MINE, api }: { items?: MyTask[]; api?: MyTasksApi } = {}): Setup {
  const calls: Setup['calls'] = [];
  const myTasks = createMyTasksStore(
    api ??
      ((_userId, query) => {
        calls.push(query);
        const status = query.status ?? 'open';
        const result = items
          .filter(({ task: t }) => (status === 'open' ? t.progress < 100 : status === 'done' ? t.progress === 100 : true))
          .filter(({ project }) => !query.project || project.id === query.project)
          .sort((a, b) => a.task.start.localeCompare(b.task.start));
        return Promise.resolve(result);
      }),
  );
  const fail = () => Promise.reject(new Error('no se usa'));
  const projectsApi: ProjectsApi = {
    list: () =>
      Promise.resolve([
        summary(WEB, [ANA_SUMMARY]),
        summary(APP, [ANA_SUMMARY]),
        summary({ id: 'p3', name: 'Ajeno' }, []),
      ]),
    create: fail,
    update: fail,
    setArchived: fail,
    setMembers: fail,
    addMember: fail,
    removeMember: fail,
  };
  stops = [mirror(useMyTasks, myTasks), mirror(useProjects, createProjectsStore(projectsApi))];
  useSession.setState({ status: 'authenticated', user: ANA, init: () => Promise.resolve() });
  return { calls };
}

function renderApp(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(
    <AppProviders forceTheme="light">
      <RouterProvider router={createAppRouter({ history })} />
    </AppProviders>,
  );
  return history;
}

function searchOf(history: ReturnType<typeof createMemoryHistory>): URLSearchParams {
  return new URLSearchParams(history.location.search);
}

async function group(name: string): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { level: 2, name });
  return heading.closest('section') as HTMLElement;
}

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  useMyTasks.setState(useMyTasks.getInitialState(), true);
  useProjects.setState(useProjects.getInitialState(), true);
  useSession.setState(useSession.getInitialState(), true);
});

describe('Mis tareas', () => {
  it('agrupa por proyecto (por nombre) y ordena: vencidas, vence hoy, después por fin', async () => {
    setup();
    renderApp('/my-tasks');

    const web = await group('Lanzamiento web');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['App móvil', 'Lanzamiento web']);
    expect(within(web).getByText('3 tareas')).toBeTruthy();
    expect(within(web).getByText('1 vencida')).toBeTruthy();

    const rows = within(web).getAllByRole('link').filter((a) => a.classList.contains('my-task'));
    expect(rows.map((r) => r.querySelector('.my-task__name')?.textContent)).toEqual(['Relevamiento', 'Wireframes', 'Maqueta']);
    expect(within(rows[0]!).getByText('Vencida')).toBeTruthy();
    expect(within(rows[1]!).getByText('Vence hoy')).toBeTruthy();
    expect(rows[0]!.getAttribute('aria-label')).toMatch(/^Relevamiento\. tarea, .*\. vencida\. avance 40%$/);
    expect(within(rows[0]!).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');

    // El hito no muestra avance.
    const app = await group('App móvil');
    const milestone = within(app).getByRole('link', { name: /^Entrega\. hito/ });
    expect(within(milestone).queryByRole('progressbar')).toBeNull();
    expect(within(app).getByRole('link', { name: 'Abrir proyecto «App móvil»' }).getAttribute('href')).toBe('/projects/p2?view=gantt');
  });

  it('debajo del nombre muestra la fase que la contiene, también en el nombre accesible', async () => {
    setup();
    renderApp('/my-tasks');
    const web = await group('Lanzamiento web');

    const maqueta = within(web).getByRole('link', { name: /^Maqueta, en la fase Diseño\. tarea, / });
    expect(maqueta.querySelector('.my-task__name')?.textContent).toBe('Maqueta');
    expect(maqueta.querySelector('.my-task__phase')?.textContent).toBe('Fase: Diseño');
    expect(within(web).getByRole('link', { name: /^Wireframes, en la fase Diseño\./ })).toBeTruthy();

    // Sin fase: una sola línea.
    const relevamiento = within(web).getByRole('link', { name: /^Relevamiento\. tarea, / });
    expect(relevamiento.querySelector('.my-task__phase')).toBeNull();

    // Las dos líneas entran en la fila de 44 px, en escritorio y en celular (donde la fila pasa a dos renglones).
    const height = () => maqueta.getBoundingClientRect().height;
    expect(height()).toBeLessThanOrEqual(44);
    expect(maqueta.querySelector('.my-task__phase')!.getBoundingClientRect().width).toBeGreaterThan(0);
    await page.viewport(375, 800);
    await waitFor(() => expect(maqueta.querySelector('.my-task__phase')!.getBoundingClientRect().width).toBeGreaterThan(0));
    const main = maqueta.querySelector('.my-task__main')!.getBoundingClientRect();
    const when = maqueta.querySelector('.my-task__when')!.getBoundingClientRect();
    expect(when.top).toBeGreaterThanOrEqual(main.bottom - 1); // fechas debajo del nombre y la fase
  });

  it('el estado se filtra desde el segmentado y queda en la URL', async () => {
    const { calls } = setup();
    const history = renderApp('/my-tasks');
    await group('Lanzamiento web');

    await userEvent.click(screen.getByRole('button', { name: 'Completadas' }));
    await waitFor(() => expect(searchOf(history).get('status')).toBe('done'));
    const done = await screen.findByRole('link', { name: /^Kickoff\. tarea, .*\. completada$/ });
    expect(done.classList).toContain('my-task--done');
    expect(screen.queryByText('Relevamiento')).toBeNull();
    expect(calls.at(-1)).toEqual({ status: 'done', project: null });
  });

  it('el proyecto se filtra desde el selector (solo mis proyectos) y queda en la URL', async () => {
    const { calls } = setup();
    const history = renderApp('/my-tasks?status=all');
    await group('Lanzamiento web');

    const select = screen.getByLabelText<HTMLSelectElement>('Proyecto');
    const options = [...select.options].filter((o) => !o.hidden).map((o) => o.textContent);
    expect(options).toEqual(['Todos los proyectos', 'App móvil', 'Lanzamiento web']);
    await userEvent.selectOptions(select, APP.id);
    await waitFor(() => expect(searchOf(history).get('project')).toBe(APP.id));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Lanzamiento web' })).toBeNull());
    expect(await group('App móvil')).toBeTruthy();
    expect(calls.at(-1)).toEqual({ status: 'all', project: APP.id });
  });

  it('una tarea lleva al proyecto con esa tarea seleccionada, en el Gantt', async () => {
    setup();
    const history = renderApp('/my-tasks');
    const web = await group('Lanzamiento web');

    await userEvent.click(within(web).getByRole('link', { name: /^Maqueta, en la fase Diseño\./ }));
    await waitFor(() => expect(history.location.pathname).toBe('/projects/p1'));
    expect(searchOf(history).get('task')).toBe('t-later');
    expect(searchOf(history).get('view')).toBe('gantt');
  });
});

describe('Mis tareas: estados', () => {
  it('cargando', async () => {
    setup({ api: () => new Promise(() => {}) });
    renderApp('/my-tasks');
    expect(await screen.findByText('Cargando tus tareas…')).toBeTruthy();
  });

  it('vacío según el filtro', async () => {
    setup({ items: [] });
    const history = renderApp('/my-tasks');
    expect(await screen.findByRole('heading', { name: 'No tenés tareas abiertas' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Completadas' }));
    expect(await screen.findByRole('heading', { name: 'Todavía no completaste tareas' })).toBeTruthy();

    await userEvent.selectOptions(screen.getByLabelText<HTMLSelectElement>('Proyecto'), WEB.id);
    expect(await screen.findByRole('heading', { name: 'No tenés tareas completadas en «Lanzamiento web»' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todos los proyectos' }));
    await waitFor(() => expect(searchOf(history).get('project')).toBeNull());
    expect(await screen.findByRole('heading', { name: 'Todavía no completaste tareas' })).toBeTruthy();
  });

  it('error con Reintentar', async () => {
    let calls = 0;
    setup({
      api: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error('caído')) : Promise.resolve(MINE.filter((m) => m.task.progress < 100));
      },
    });
    renderApp('/my-tasks');

    expect(await screen.findByRole('heading', { name: 'No pudimos cargar tus tareas' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await group('Lanzamiento web')).toBeTruthy();
  });
});
