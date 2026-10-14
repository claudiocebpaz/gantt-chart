import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { StoreApi, UseBoundStore } from 'zustand';
import { createAppRouter } from '@/router';
import { createHistoryStore, useHistory } from '@/store/history';
import { createMyTasksStore, useMyTasks } from '@/store/myTasks';
import { createProjectStore, useProject } from '@/store/project';
import { createProjectsStore, useProjects } from '@/store/projects';
import { useSession, type ActionResult, type SessionState, type SessionUser } from '@/store/session';
import { createUsersStore, useUsers } from '@/store/users';
import { AppProviders } from '@/ui';
import { FakeServer, FakeTransport } from '../core/sync/fakes';

// Integración de rutas, guards, shell y pantallas de acceso/perfil sobre el árbol de rutas real (memory history).
// La sesión es el store real (`useSession`) con estado y acciones fijados por test. Los stores de datos que cargan
// las pantallas (proyectos, proyecto, historial, mis tareas, usuarios) son los reales, hechos con sus fábricas sobre
// dependencias en memoria y espejados en los singletons: ningún test va a la red.

const ANA: SessionUser = { id: 'u1', name: 'Ana Pérez', email: 'ana@empresa.com', role: 'admin', avatarUrl: null, avatarSmallUrl: null };
const JUAN: SessionUser = { ...ANA, id: 'u2', name: 'Juan Gómez', email: 'juan@empresa.com', role: 'member' };

const initialSession = useSession.getInitialState();

/** Singletons de datos y su estado inicial, para restaurarlos después de cada test. */
const DATA_STORES = [useProject, useHistory, useProjects, useMyTasks, useUsers] as UseBoundStore<StoreApi<object>>[];
const initialData = DATA_STORES.map((store) => store.getInitialState());
const stops: Array<() => void | Promise<void>> = [];
let apiCalls: { mock: { calls: unknown[][] }; mockRestore: () => void } | null = null;

/** Espeja un store hecho con su fábrica (sobre dependencias en memoria) en el singleton que usa la pantalla. */
function mirror<S>(target: UseBoundStore<StoreApi<S>>, source: UseBoundStore<StoreApi<S>>): void {
  target.setState(source.getState(), true);
  stops.push(source.subscribe((state) => target.setState(state, true)));
}

function fakeDataStores() {
  const project = createProjectStore({
    transport: new FakeTransport(new FakeServer()),
    notify: () => {},
    newId: () => crypto.randomUUID().replace(/-/g, '').slice(0, 15),
  });
  mirror(useProject, project);
  stops.push(() => project.getState().close());
  mirror(
    useHistory,
    createHistoryStore({
      query: () => Promise.resolve({ items: [], page: 1, perPage: 30, totalItems: 0, hasMore: false }),
    }),
  );
  mirror(
    useProjects,
    createProjectsStore({
      list: () => Promise.resolve([]),
      create: () => Promise.reject(new Error('no se usa')),
      update: () => Promise.reject(new Error('no se usa')),
      setArchived: () => Promise.reject(new Error('no se usa')),
      setMembers: () => Promise.reject(new Error('no se usa')),
      addMember: () => Promise.reject(new Error('no se usa')),
      removeMember: () => Promise.reject(new Error('no se usa')),
    }),
  );
  mirror(useMyTasks, createMyTasksStore(() => Promise.resolve([])));
  mirror(
    useUsers,
    createUsersStore({
      list: () => Promise.resolve([]),
      invite: () => Promise.reject(new Error('no se usa')),
      sendInvitation: () => Promise.resolve(),
      setRole: () => Promise.reject(new Error('no se usa')),
      setDisabled: () => Promise.reject(new Error('no se usa')),
    }),
  );
}

function setSession(user: SessionUser | null, overrides: Partial<SessionState> = {}) {
  useSession.setState({
    status: user ? 'authenticated' : 'anonymous',
    user,
    init: () => Promise.resolve(),
    ...overrides,
  });
}

function renderApp(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createAppRouter({ history });
  render(
    <AppProviders forceTheme="light">
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, history };
}

function location(history: ReturnType<typeof createMemoryHistory>) {
  return history.location.pathname + history.location.search;
}

beforeEach(async () => {
  await page.viewport(1280, 800);
  fakeDataStores();
  apiCalls = vi.spyOn(window, 'fetch');
});

afterEach(async () => {
  // Primero se desmonta: con los stores ya restaurados, una pantalla montada volvería a cargar contra la red.
  cleanup();
  for (const stop of stops.splice(0)) await stop();
  DATA_STORES.forEach((store, i) => store.setState(initialData[i]!, true));
  useSession.setState(initialSession, true);
  // Ninguna pantalla habló con PocketBase.
  const calls = apiCalls?.mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input))) ?? [];
  apiCalls?.mockRestore();
  expect(calls.filter((url) => url.includes('/api/'))).toEqual([]);
});

describe('guards y redirecciones', () => {
  it('sin sesión, una ruta privada manda a /login con redirect', async () => {
    setSession(null);
    const { history } = renderApp('/projects/p1?view=list');
    await screen.findByRole('heading', { level: 1, name: 'Ingresá a Gantt PM' });
    expect(history.location.pathname).toBe('/login');
    // El router agrega los defaults validados (zoom=week) a la URL guardada.
    const redirect = new URL(new URLSearchParams(history.location.search).get('redirect')!, 'http://x');
    expect(redirect.pathname).toBe('/projects/p1');
    expect(redirect.searchParams.get('view')).toBe('list');
  });

  it('"/" lleva a Proyectos', async () => {
    setSession(JUAN);
    const { history } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Proyectos' });
    expect(history.location.pathname).toBe('/projects');
  });

  it('con sesión, /login va al redirect saneado o a Proyectos', async () => {
    setSession(JUAN);
    const first = renderApp('/login?redirect=%2Fmy-tasks');
    await screen.findByRole('heading', { level: 1, name: 'Mis tareas' });
    expect(first.history.location.pathname).toBe('/my-tasks');
  });

  it('un redirect a otro dominio se ignora', async () => {
    setSession(JUAN);
    const { history } = renderApp('/login?redirect=%2F%2Fevil.example.com');
    await screen.findByRole('heading', { level: 1, name: 'Proyectos' });
    expect(history.location.pathname).toBe('/projects');
  });

  it('un miembro que entra a /admin/users ve "sin acceso"', async () => {
    setSession(JUAN);
    renderApp('/admin/users');
    await screen.findByRole('heading', { level: 1, name: 'No tenés acceso a esta sección' });
  });

  it('un admin ve Usuarios; /admin redirige a /admin/users', async () => {
    setSession(ANA);
    const { history } = renderApp('/admin');
    await screen.findByRole('heading', { level: 1, name: 'Usuarios' });
    expect(history.location.pathname).toBe('/admin/users');
  });

  it('una ruta inexistente muestra 404', async () => {
    setSession(JUAN);
    renderApp('/no-existe');
    await screen.findByRole('heading', { level: 1, name: 'No encontramos esta página' });
  });
});

describe('shell', () => {
  it('navegación con ítem activo y sin Administración para miembros', async () => {
    setSession(JUAN);
    renderApp('/projects/p1');
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    const projects = await waitFor(() => {
      const link = nav.querySelector('a[href="/projects"]');
      expect(link?.getAttribute('aria-current')).toBe('page');
      return link;
    });
    expect(projects?.textContent).toContain('Proyectos');
    expect(nav.textContent).toContain('Mis tareas');
    expect(nav.textContent).not.toContain('Usuarios');
    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toBeTruthy();
    expect(screen.getByRole('main')).toBeTruthy();
  });

  it('los admins ven Usuarios en la navegación', async () => {
    setSession(ANA);
    renderApp('/projects');
    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' });
    expect(nav.textContent).toContain('Usuarios');
  });

  it('el botón de tema alterna claro/oscuro', async () => {
    setSession(JUAN);
    render(
      <AppProviders>
        <RouterProvider router={createAppRouter({ history: createMemoryHistory({ initialEntries: ['/projects'] }) })} />
      </AppProviders>,
    );
    const before = document.documentElement.dataset.theme;
    const toggle = await screen.findByRole('button', { name: /Usar tema (oscuro|claro)/ });
    await userEvent.click(toggle);
    await waitFor(() => expect(document.documentElement.dataset.theme).not.toBe(before));
    // Vuelve a dejarlo como estaba (la preferencia se guarda).
    await userEvent.click(await screen.findByRole('button', { name: /Usar tema (oscuro|claro)/ }));
    window.localStorage.removeItem('gantt-pm:theme');
  });

  it('el menú de cuenta muestra nombre y email, lleva al perfil y cierra sesión', async () => {
    setSession(JUAN);
    const logout = vi.fn(() => useSession.setState({ status: 'anonymous', user: null }));
    useSession.setState({ logout });
    const { history } = renderApp('/projects');
    await userEvent.click(await screen.findByRole('button', { name: 'Cuenta de Juan Gómez' }));
    const menu = await screen.findByRole('menu');
    expect(menu.textContent).toContain('juan@empresa.com');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mi perfil' }));
    await screen.findByRole('heading', { level: 1, name: 'Mi perfil' });
    expect(history.location.pathname).toBe('/profile');

    await userEvent.click(screen.getByRole('button', { name: 'Cuenta de Juan Gómez' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(logout).toHaveBeenCalled();
    await screen.findByRole('heading', { level: 1, name: 'Ingresá a Gantt PM' });
    expect(history.location.pathname).toBe('/login');
  });

  it('en móvil la navegación se abre con el botón ☰ y se cierra con Esc', async () => {
    await page.viewport(390, 800);
    setSession(JUAN);
    renderApp('/projects');
    const toggle = await screen.findByRole('button', { name: 'Abrir navegación' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Cerrar navegación' }).getAttribute('aria-expanded')).toBe('true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abrir navegación' })).toBeTruthy());
  });
});

describe('search params (convención ruta → pantalla)', () => {
  it('proyecto: defaults y cambios que escriben la URL', async () => {
    setSession(JUAN);
    const { history } = renderApp('/projects/p1');
    const gantt = await screen.findByRole('button', { name: 'Gantt' });
    expect(gantt.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Semana' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Mes' }));
    await waitFor(() => expect(new URLSearchParams(history.location.search).get('zoom')).toBe('month'));
    await userEvent.click(screen.getByRole('button', { name: 'Lista' }));
    await waitFor(() => expect(new URLSearchParams(history.location.search).get('view')).toBe('list'));
  });

  it('valores inválidos caen al default', async () => {
    setSession(JUAN);
    renderApp('/my-tasks?status=cualquiera');
    const open = await screen.findByRole('button', { name: 'Abiertas' });
    expect(open.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('login', () => {
  it('valida antes de enviar y enfoca el primer campo con error', async () => {
    setSession(null);
    const login = vi.fn((): Promise<ActionResult> => Promise.resolve({ ok: true }));
    useSession.setState({ login });
    renderApp('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('Ingresá tu email.')).toBeTruthy();
    expect(screen.getByText('Ingresá tu contraseña.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/^Email/));
    await userEvent.type(screen.getByLabelText(/^Email/), 'ana@');
    expect(screen.getByText('Revisá el formato del email.')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it('credenciales inválidas: mensaje claro, sin decir cuál campo falló, y vacía la contraseña', async () => {
    setSession(null);
    useSession.setState({
      login: () => Promise.resolve({ ok: false, error: { code: 'invalid-credentials' } }),
    });
    renderApp('/login');
    await userEvent.fill(await screen.findByLabelText(/^Email/), 'ana@empresa.com');
    await userEvent.fill(screen.getByLabelText(/^Contraseña/), 'mala');
    await userEvent.keyboard('{Enter}');
    expect((await screen.findByRole('alert')).textContent).toContain('El email o la contraseña no son correctos.');
    expect(screen.getByLabelText<HTMLInputElement>(/^Contraseña/).value).toBe('');
  });

  it('cuenta desactivada', async () => {
    setSession(null);
    useSession.setState({ login: () => Promise.resolve({ ok: false, error: { code: 'account-disabled' } }) });
    renderApp('/login');
    await userEvent.fill(await screen.findByLabelText(/^Email/), 'ana@empresa.com');
    await userEvent.fill(screen.getByLabelText(/^Contraseña/), 'secreta123');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Tu cuenta está desactivada');
  });

  it('login correcto vuelve a la página pedida', async () => {
    setSession(null);
    const login = vi.fn((email: string, password: string): Promise<ActionResult> => {
      void email;
      void password;
      useSession.setState({ status: 'authenticated', user: JUAN });
      return Promise.resolve({ ok: true });
    });
    useSession.setState({ login });
    const { history } = renderApp('/projects/p1?view=list');
    await userEvent.fill(await screen.findByLabelText(/^Email/), 'juan@empresa.com');
    await userEvent.fill(screen.getByLabelText(/^Contraseña/), 'secreta123');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(login).toHaveBeenCalledWith('juan@empresa.com', 'secreta123');
    await screen.findByRole('heading', { level: 1, name: 'Proyecto' });
    expect(history.location.pathname).toBe('/projects/p1');
    expect(new URLSearchParams(history.location.search).get('view')).toBe('list');
  });

  it('los campos tienen autocomplete para gestores de contraseñas', async () => {
    setSession(null);
    renderApp('/login');
    expect((await screen.findByLabelText(/^Email/)).getAttribute('autocomplete')).toBe('username');
    expect(screen.getByLabelText(/^Contraseña/).getAttribute('autocomplete')).toBe('current-password');
    expect(screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).getAttribute('href')).toBe('/forgot-password');
  });
});

describe('recuperar contraseña', () => {
  it('confirma el envío sin revelar si el email existe', async () => {
    setSession(null);
    const requestPasswordReset = vi.fn((): Promise<ActionResult> => Promise.resolve({ ok: true }));
    useSession.setState({ requestPasswordReset });
    renderApp('/forgot-password');
    await userEvent.fill(await screen.findByLabelText(/^Email/), 'quien@empresa.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    await screen.findByRole('heading', { level: 1, name: 'Revisá tu correo' });
    expect(screen.getByRole('status').textContent).toContain('Si hay una cuenta con quien@empresa.com');
    expect(requestPasswordReset).toHaveBeenCalledWith('quien@empresa.com');
  });

  it('rate limit se muestra como error', async () => {
    setSession(null);
    useSession.setState({ requestPasswordReset: () => Promise.resolve({ ok: false, error: { code: 'rate-limited' } }) });
    renderApp('/forgot-password');
    await userEvent.fill(await screen.findByLabelText(/^Email/), 'ana@empresa.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Hiciste muchos intentos seguidos');
  });
});

describe('nueva contraseña', () => {
  it('sin token muestra el link inválido', async () => {
    setSession(null);
    renderApp('/reset-password');
    await screen.findByRole('heading', { level: 1, name: 'Este link no es válido' });
    expect(screen.getByRole('link', { name: 'Pedir un link nuevo' })).toBeTruthy();
  });

  it('valida largo y coincidencia, y al guardar vuelve a /login?reset=ok', async () => {
    setSession(null);
    const confirmPasswordReset = vi.fn((): Promise<ActionResult> => Promise.resolve({ ok: true }));
    useSession.setState({ confirmPasswordReset });
    const { history } = renderApp('/reset-password?token=abc123');
    await userEvent.fill(await screen.findByLabelText(/^Contraseña nueva/), 'corta');
    await userEvent.fill(screen.getByLabelText(/^Repetí la contraseña/), 'otra');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('Tiene que tener al menos 8 caracteres.')).toBeTruthy();
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeTruthy();

    await userEvent.fill(screen.getByLabelText(/^Contraseña nueva/), 'segura1234');
    await userEvent.fill(screen.getByLabelText(/^Repetí la contraseña/), 'segura1234');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(confirmPasswordReset).toHaveBeenCalledWith('abc123', 'segura1234', 'segura1234');
    await screen.findByText('Listo, ya podés ingresar con tu nueva contraseña.');
    expect(location(history)).toBe('/login?reset=ok');
  });

  it('token vencido ofrece pedir uno nuevo', async () => {
    setSession(null);
    useSession.setState({ confirmPasswordReset: () => Promise.resolve({ ok: false, error: { code: 'invalid-token' } }) });
    renderApp('/reset-password?token=viejo');
    await userEvent.fill(await screen.findByLabelText(/^Contraseña nueva/), 'segura1234');
    await userEvent.fill(screen.getByLabelText(/^Repetí la contraseña/), 'segura1234');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('El link venció o ya se usó');
    expect(screen.getByRole('link', { name: 'Pedir un link nuevo' })).toBeTruthy();
  });
});

describe('mi perfil', () => {
  it('guarda el nombre y avisa con un toast; sin cambios el botón está deshabilitado', async () => {
    setSession(JUAN);
    const updateProfile = vi.fn((changes: { name?: string }): Promise<ActionResult> => {
      useSession.setState({ user: { ...JUAN, name: changes.name ?? JUAN.name } });
      return Promise.resolve({ ok: true });
    });
    useSession.setState({ updateProfile });
    renderApp('/profile');
    const save = await screen.findByRole('button', { name: 'Guardar cambios' });
    expect(save.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Miembro')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^Email/).readOnly).toBe(true);
    await userEvent.fill(screen.getByLabelText(/^Nombre/), 'Juan G.');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(updateProfile).toHaveBeenCalledWith({ name: 'Juan G.', avatar: undefined });
    expect(await screen.findByText('Perfil actualizado.')).toBeTruthy();
  });

  it('nombre vacío no se envía', async () => {
    setSession(JUAN);
    const updateProfile = vi.fn();
    useSession.setState({ updateProfile });
    renderApp('/profile');
    await userEvent.fill(await screen.findByLabelText(/^Nombre/), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Ingresá tu nombre.')).toBeTruthy();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('error del servidor queda en el formulario', async () => {
    setSession(JUAN);
    useSession.setState({ updateProfile: () => Promise.resolve({ ok: false, error: { code: 'network' } }) });
    renderApp('/profile');
    await userEvent.fill(await screen.findByLabelText(/^Nombre/), 'Juan G.');
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    });
    expect((await screen.findByRole('alert')).textContent).toContain('No pudimos conectarnos con el servidor');
  });
});
