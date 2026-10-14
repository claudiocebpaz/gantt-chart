import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { ClientResponseError } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { StoreApi, UseBoundStore } from 'zustand';
import { createAppRouter } from '@/router';
import { useProject } from '@/store/project';
import { createProjectsStore, useProjects, type ProjectsApi, type ProjectSummary } from '@/store/projects';
import { useSession, type SessionUser } from '@/store/session';
import { createUsersStore, useUsers, type UserAdminRow, type UsersApi } from '@/store/users';
import { AppProviders } from '@/ui';

// Pantalla de Proyectos (docs/ui-ux.md §6.5) sobre el árbol de rutas real. Los stores son los de la app, creados con
// sus fábricas sobre APIs falsas en memoria (sin PocketBase), y espejados en los singletons que usa la pantalla.

const ANA: SessionUser = { id: 'u1', name: 'Ana Pérez', email: 'ana@empresa.com', role: 'admin', avatarUrl: null, avatarSmallUrl: null };
const JUAN: SessionUser = { ...ANA, id: 'u2', name: 'Juan Gómez', email: 'juan@empresa.com', role: 'member' };

const PEOPLE: UserAdminRow[] = [
  row('u1', 'Ana Pérez', 'admin'),
  row('u2', 'Juan Gómez', 'member'),
  row('u3', 'Luz Díaz', 'member'),
  row('u4', 'Pedro Baja', 'member', true),
];

function row(id: string, name: string, role: 'admin' | 'member', disabled = false): UserAdminRow {
  return {
    id,
    name,
    email: `${name.split(' ')[0]!.toLowerCase()}@empresa.com`,
    role,
    disabled,
    avatarUrl: null,
    avatarLargeUrl: null,
    created: '2026-01-01 10:00:00.000Z',
  };
}

function summary(id: string) {
  const person = PEOPLE.find((p) => p.id === id)!;
  return { id, name: person.name, avatarUrl: null, avatarLargeUrl: null };
}

function project(id: string, name: string, overrides: Partial<ProjectSummary> = {}): ProjectSummary {
  return {
    id,
    name,
    description: '',
    owner: 'u1',
    archived: false,
    members: [],
    created: '2026-10-01 10:00:00.000Z',
    updated: '2026-10-01 10:00:00.000Z',
    ...overrides,
  };
}

function pbError(status: number, data: Record<string, { code: string; message: string }> = {}) {
  return new ClientResponseError({ status, response: { message: 'x', data } });
}

/** API de proyectos en memoria, con la semántica de la real (lista por nombre, filtro de archivados). */
function fakeProjectsApi(initial: ProjectSummary[], overrides: Partial<ProjectsApi> = {}): ProjectsApi {
  let db = [...initial];
  const save = (p: ProjectSummary) => {
    db = [...db.filter((x) => x.id !== p.id), p];
    return Promise.resolve(p);
  };
  const find = (id: string) => db.find((p) => p.id === id)!;
  return {
    list: vi.fn<ProjectsApi['list']>(({ includeArchived }) =>
      Promise.resolve(db.filter((p) => includeArchived || !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'es'))),
    ),
    create: vi.fn<ProjectsApi['create']>((input) =>
      save(
        project('p-new', input.name, {
          description: input.description ?? '',
          owner: input.owner,
          members: (input.members ?? []).map(summary),
        }),
      ),
    ),
    update: vi.fn<ProjectsApi['update']>((id, patch) => save({ ...find(id), ...patch })),
    setArchived: vi.fn<ProjectsApi['setArchived']>((id, archived) => save({ ...find(id), archived })),
    setMembers: vi.fn<ProjectsApi['setMembers']>((id, members) => save({ ...find(id), members: members.map(summary) })),
    addMember: vi.fn<ProjectsApi['addMember']>((id, userId) =>
      save({ ...find(id), members: [...find(id).members, summary(userId)] }),
    ),
    removeMember: vi.fn<ProjectsApi['removeMember']>((id, userId) =>
      save({ ...find(id), members: find(id).members.filter((m) => m.id !== userId) }),
    ),
    ...overrides,
  };
}

function fakeUsersApi(): UsersApi {
  return {
    list: vi.fn(() => Promise.resolve(PEOPLE)),
    invite: vi.fn(() => Promise.reject(new Error('no se usa'))),
    sendInvitation: vi.fn(() => Promise.resolve()),
    setRole: vi.fn(() => Promise.reject(new Error('no se usa'))),
    setDisabled: vi.fn(() => Promise.reject(new Error('no se usa'))),
  };
}

const cleanups: Array<() => void> = [];

/** Espeja un store creado con su fábrica (sobre una API falsa) en el singleton que usa la pantalla. */
function mirror<S>(target: UseBoundStore<StoreApi<S>>, source: UseBoundStore<StoreApi<S>>) {
  target.setState(source.getState(), true);
  cleanups.push(source.subscribe((s) => target.setState(s, true)));
}

interface SetupOptions {
  user?: SessionUser;
  projects?: ProjectSummary[];
  api?: Partial<ProjectsApi>;
  path?: string;
}

function setup({ user = ANA, projects = [], api = {}, path = '/projects' }: SetupOptions = {}) {
  useSession.setState({ status: 'authenticated', user, init: () => Promise.resolve() });
  const projectsApi = fakeProjectsApi(projects, api);
  mirror(useProjects, createProjectsStore(projectsApi));
  const usersApi = fakeUsersApi();
  mirror(useUsers, createUsersStore(usersApi));
  const history = createMemoryHistory({ initialEntries: [path] });
  render(
    <AppProviders forceTheme="light">
      <RouterProvider router={createAppRouter({ history })} />
    </AppProviders>,
  );
  return { projectsApi, usersApi, history };
}

const initial = {
  session: useSession.getInitialState(),
  projects: useProjects.getInitialState(),
  users: useUsers.getInitialState(),
  project: useProject.getInitialState(),
};

beforeEach(async () => {
  await page.viewport(1280, 800);
  // Abrir un proyecto (tras crearlo) no tiene que ir a la red en estos tests.
  useProject.setState({ open: vi.fn(() => Promise.resolve()), close: vi.fn(() => Promise.resolve()) });
});

afterEach(() => {
  // Primero se desmonta: si no, la pantalla vería los stores reales y volvería a cargar contra la red.
  cleanup();
  cleanups.splice(0).forEach((stop) => stop());
  useSession.setState(initial.session, true);
  useProjects.setState(initial.projects, true);
  useUsers.setState(initial.users, true);
  useProject.setState(initial.project, true);
});

const WEB = project('p1', 'Lanzamiento web', {
  description: 'Rediseño del sitio institucional.',
  members: [summary('u1'), summary('u2')],
});
const APP = project('p2', 'App móvil', { members: [summary('u2')] });
const OLD = project('p3', 'Intranet vieja', { archived: true, members: [summary('u2')] });

/**
 * El dialog, ya con su foco inicial. El Modal lo pone en un requestAnimationFrame, que con varios archivos de test en
 * paralelo puede llegar tarde y robarle el foco a un `fill` en curso.
 */
async function findDialog(name: string): Promise<HTMLElement> {
  const dialog = await screen.findByRole('dialog', { name });
  await waitFor(() => expect(dialog !== document.activeElement && dialog.contains(document.activeElement)).toBe(true));
  return dialog;
}

async function cards(): Promise<HTMLElement[]> {
  const list = await screen.findByRole('list', { name: /Proyectos/ });
  return within(list).getAllByRole('article');
}

describe('Proyectos: según el rol', () => {
  it('un miembro ve sus proyectos como links, sin acciones de admin', async () => {
    setup({ user: JUAN, projects: [WEB, APP] });
    expect(await screen.findByRole('heading', { level: 1, name: 'Proyectos' })).toBeTruthy();
    expect(screen.getByText('Los proyectos en los que participás.')).toBeTruthy();
    const [app, web] = await cards();
    expect(within(app!).getByRole('heading', { name: 'App móvil' })).toBeTruthy();
    expect(within(web!).getByRole('link', { name: 'Lanzamiento web' }).getAttribute('href')).toBe('/projects/p1');
    expect(within(web!).getByText('Rediseño del sitio institucional.')).toBeTruthy();
    expect(within(web!).getByText('2 miembros')).toBeTruthy();
    expect(within(web!).getByRole('img', { name: 'Ana Pérez y Juan Gómez' })).toBeTruthy();
    expect(within(app!).getByText('Sin descripción')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nuevo proyecto' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Opciones de/ })).toBeNull();
  });

  it('un admin ve "Nuevo proyecto" y el menú de cada tarjeta', async () => {
    setup({ projects: [WEB] });
    expect(await screen.findByText('Todos los proyectos del equipo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nuevo proyecto' })).toBeTruthy();
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de «Lanzamiento web»' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Editar', 'Miembros', 'Archivar']);
  });
});

describe('Proyectos: estados', () => {
  it('cargando: spinner con texto (después de 300 ms)', async () => {
    setup({ api: { list: () => new Promise(() => {}) } });
    expect(await screen.findByText('Cargando proyectos…')).toBeTruthy();
  });

  it('vacío para un admin: invita a crear el primero', async () => {
    setup();
    expect(await screen.findByRole('heading', { name: 'Todavía no hay proyectos' })).toBeTruthy();
    expect(screen.getByText('Creá el primero y sumá a tu equipo.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Nuevo proyecto' })).toHaveLength(2);
  });

  it('vacío para un miembro: explica cómo va a llegar a uno', async () => {
    setup({ user: JUAN });
    expect(await screen.findByRole('heading', { name: 'Todavía no estás en ningún proyecto' })).toBeTruthy();
    expect(screen.getByText('Cuando un administrador te sume a uno, aparece acá.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nuevo proyecto' })).toBeNull();
  });

  it('al volver, muestra la lista anterior mientras recarga; con otra cuenta, no', async () => {
    setup({ projects: [WEB] });
    expect(await screen.findByRole('link', { name: 'Lanzamiento web' })).toBeTruthy();
    cleanup();
    // Vuelve la misma cuenta: la lista aparece al instante aunque la recarga no termine.
    useProjects.setState({ load: () => new Promise(() => {}) });
    const renderAgain = () =>
      render(
        <AppProviders forceTheme="light">
          <RouterProvider router={createAppRouter({ history: createMemoryHistory({ initialEntries: ['/projects'] }) })} />
        </AppProviders>,
      );
    renderAgain();
    expect(await screen.findByRole('link', { name: 'Lanzamiento web' })).toBeTruthy();
    cleanup();
    // Cierra sesión y entra otra persona en la misma pestaña: no ve los proyectos de la anterior.
    useSession.setState({ user: JUAN });
    renderAgain();
    expect(await screen.findByText('Cargando proyectos…')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Lanzamiento web' })).toBeNull();
  });

  it('error: muestra la causa y "Reintentar" vuelve a cargar', async () => {
    const list = vi
      .fn<ProjectsApi['list']>()
      .mockRejectedValueOnce(pbError(0))
      .mockResolvedValue([WEB]);
    setup({ api: { list } });
    expect(await screen.findByRole('heading', { name: 'No pudimos cargar los proyectos' })).toBeTruthy();
    expect(screen.getByText(/No pudimos conectarnos con el servidor/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: 'Lanzamiento web' })).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith({ includeArchived: true });
  });
});

describe('Proyectos: filtro Activos / Archivados', () => {
  it('sin archivados no hay filtro', async () => {
    setup({ projects: [WEB] });
    await cards();
    expect(screen.queryByRole('group', { name: 'Mostrar' })).toBeNull();
  });

  it('con archivados: el filtro va a la URL y los archivados llevan su tag', async () => {
    const { history } = setup({ projects: [WEB, OLD] });
    expect((await cards()).map((c) => within(c).getByRole('heading').textContent)).toEqual(['Lanzamiento web']);
    const active = screen.getByRole('button', { name: 'Activos (1)' });
    expect(active.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Archivados (1)' }));
    await waitFor(() => expect(history.location.search).toBe('?status=archived'));
    const [old] = await cards();
    expect(within(old!).getByRole('heading').textContent).toBe('Intranet vieja');
    expect(within(old!).getByText('Archivado')).toBeTruthy();
    // Volver a Activos limpia la URL.
    await userEvent.click(screen.getByRole('button', { name: 'Activos (1)' }));
    await waitFor(() => expect(history.location.search).toBe(''));
  });

  it('un miembro también ve sus proyectos archivados', async () => {
    setup({ user: JUAN, projects: [OLD], path: '/projects?status=archived' });
    const [old] = await cards();
    expect(within(old!).getByText('Archivado')).toBeTruthy();
  });

  it('archivados vacío: ofrece volver a los activos', async () => {
    const { history } = setup({ projects: [WEB], path: '/projects?status=archived' });
    expect(await screen.findByRole('heading', { name: 'No hay proyectos archivados' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Ver activos' }));
    await waitFor(() => expect(history.location.search).toBe(''));
    expect(await screen.findByRole('link', { name: 'Lanzamiento web' })).toBeTruthy();
  });
});

describe('Proyectos: crear', () => {
  it('valida el nombre antes de enviar y enfoca el campo', async () => {
    const { projectsApi } = setup({ projects: [WEB] });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo proyecto' }));
    const dialog = await findDialog('Nuevo proyecto');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear proyecto' }));
    expect(await within(dialog).findByText('Ingresá el nombre del proyecto.')).toBeTruthy();
    const name = within(dialog).getByRole('textbox', { name: 'Nombre' });
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(name);
    expect(projectsApi.create).not.toHaveBeenCalled();
  });

  it('crea con quien lo crea como dueño y miembro sugerido, y abre el proyecto', async () => {
    const { projectsApi, history } = setup({ projects: [WEB] });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo proyecto' }));
    const dialog = await findDialog('Nuevo proyecto');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), '  Campaña de verano ');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Descripción' }), 'Piezas para redes.');
    // Enter en un campo envía (el botón visible está en el pie del modal).
    within(dialog).getByRole('textbox', { name: 'Nombre' }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(projectsApi.create).toHaveBeenCalledWith({
        name: 'Campaña de verano',
        description: 'Piezas para redes.',
        owner: 'u1',
        members: ['u1'],
      }),
    );
    await waitFor(() => expect(history.location.pathname).toBe('/projects/p-new'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('los errores de campo del servidor van al campo; los generales, a un aviso', async () => {
    const create = vi
      .fn<ProjectsApi['create']>()
      .mockRejectedValueOnce(pbError(400, { name: { code: 'validation_not_unique', message: 'x' } }))
      .mockRejectedValueOnce(pbError(403));
    setup({ projects: [WEB], api: { create } });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo proyecto' }));
    const dialog = await findDialog('Nuevo proyecto');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre' });
    await userEvent.fill(name, 'Lanzamiento web');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear proyecto' }));
    expect(await within(dialog).findByText('El nombre ya está en uso.')).toBeTruthy();
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).queryByRole('alert')).toBeNull();
    // Al cambiar el campo, el error del servidor se va.
    await userEvent.fill(name, 'Lanzamiento web 2');
    expect(within(dialog).queryByText('El nombre ya está en uso.')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear proyecto' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('No tenés permiso para hacer esto.');
  });

  it('mientras guarda no se puede cerrar', async () => {
    setup({ projects: [WEB], api: { create: () => new Promise(() => {}) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo proyecto' }));
    const dialog = await findDialog('Nuevo proyecto');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), 'Nuevo');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear proyecto' }));
    expect(await within(dialog).findByRole('button', { name: 'Creando…' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Cerrar' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Nuevo proyecto' })).toBeTruthy();
  });
});

describe('Proyectos: editar y miembros', () => {
  it('editar cambia nombre y descripción (solo lo que cambió)', async () => {
    const { projectsApi } = setup({ projects: [WEB] });
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de «Lanzamiento web»' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    const dialog = await findDialog('Editar proyecto');
    const save = within(dialog).getByRole('button', { name: 'Guardar cambios' });
    // Sin cambios, no hay nada que guardar.
    expect(save.hasAttribute('disabled')).toBe(true);
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), 'Lanzamiento web 2026');
    await userEvent.click(save);
    await waitFor(() => expect(projectsApi.update).toHaveBeenCalledWith('p1', { name: 'Lanzamiento web 2026' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('link', { name: 'Lanzamiento web 2026' })).toBeTruthy();
  });

  it('miembros: quitar a alguien avisa la consecuencia y guarda la lista nueva', async () => {
    const { projectsApi } = setup({ projects: [WEB] });
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de «Lanzamiento web»' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Miembros' }));
    const dialog = await findDialog('Miembros de «Lanzamiento web»');
    expect(within(dialog).getByRole('button', { name: 'Guardar cambios' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Miembros' }));
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.wx-popup');
      expect(el).not.toBeNull();
      return el!;
    });
    const options = Array.from(popup.querySelectorAll<HTMLElement>('.wx-item'));
    // Las personas desactivadas no se ofrecen.
    expect(options.some((o) => o.textContent?.includes('Pedro Baja'))).toBe(false);
    await userEvent.click(options.find((o) => o.textContent?.includes('Juan Gómez'))!);
    await userEvent.keyboard('{Escape}');
    expect(
      (await within(dialog).findByText(/Al guardar, Juan Gómez deja de ser miembro/)).textContent,
    ).toContain('Las tareas que tenga asignadas se conservan.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(projectsApi.setMembers).toHaveBeenCalledWith('p1', ['u1']));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('1 miembro')).toBeTruthy();
  });
});

describe('Proyectos: archivar y desarchivar', () => {
  it('archivar pide confirmación y, al confirmar, lo saca de los activos con un aviso', async () => {
    const { projectsApi } = setup({ projects: [WEB, APP] });
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de «Lanzamiento web»' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Archivar' }));
    const dialog = await findDialog('¿Archivar «Lanzamiento web»?');
    expect(within(dialog).getByText(/Las tareas y el historial se conservan/)).toBeTruthy();
    // Cancelar no archiva.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(projectsApi.setArchived).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Opciones de «Lanzamiento web»' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Archivar' }));
    const again = await findDialog('¿Archivar «Lanzamiento web»?');
    await userEvent.click(within(again).getByRole('button', { name: 'Archivar' }));
    expect(projectsApi.setArchived).toHaveBeenCalledWith('p1', true);
    const toast = await screen.findByText('«Lanzamiento web» quedó archivado.');
    expect(toast.closest('[role="status"]')).not.toBeNull();
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Lanzamiento web' })).toBeNull());
    // Aparece el filtro, con el archivado del otro lado.
    expect(screen.getByRole('button', { name: 'Archivados (1)' })).toBeTruthy();
  });

  it('si archivar falla, el error queda dentro de la confirmación', async () => {
    setup({ projects: [WEB], api: { setArchived: () => Promise.reject(pbError(403)) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de «Lanzamiento web»' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Archivar' }));
    const dialog = await findDialog('¿Archivar «Lanzamiento web»?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archivar' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('No tenés permiso para hacer esto.');
  });

  it('desarchivar es directo y avisa que volvió a Activos', async () => {
    const { projectsApi } = setup({ projects: [WEB, OLD], path: '/projects?status=archived' });
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de «Intranet vieja»' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Desarchivar' }));
    expect(projectsApi.setArchived).toHaveBeenCalledWith('p3', false);
    expect(await screen.findByText('«Intranet vieja» volvió a Activos.')).toBeTruthy();
  });
});
