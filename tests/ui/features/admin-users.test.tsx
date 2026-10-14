import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { ClientResponseError } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createAppRouter } from '@/router';
import { useSession, type SessionUser } from '@/store/session';
import { createUsersStore, useUsers, type InviteResult, type UserAdminRow, type UsersApi } from '@/store/users';
import { AppProviders } from '@/ui';

// Admin de usuarios (docs/ui-ux.md §6.10) sobre el árbol de rutas real. El store es el de la app, creado con su
// fábrica sobre una API falsa en memoria (sin PocketBase) y espejado en el singleton que usa la pantalla.

const ANA: SessionUser = { id: 'u1', name: 'Ana Pérez', email: 'ana@empresa.com', role: 'admin', avatarUrl: null, avatarSmallUrl: null };
const JUAN: SessionUser = { ...ANA, id: 'u2', name: 'Juan Gómez', email: 'juan@empresa.com', role: 'member' };

function row(id: string, name: string, email: string, role: 'admin' | 'member' = 'member', disabled = false): UserAdminRow {
  return { id, name, email, role, disabled, avatarUrl: null, avatarLargeUrl: null, created: '2026-01-01 10:00:00.000Z' };
}

const USERS = [
  row('u1', 'Ana Pérez', 'ana@empresa.com', 'admin'),
  row('u2', 'Juan Gómez', 'juan@empresa.com'),
  row('u3', 'Luz Díaz', 'luz@empresa.com', 'member', true),
];

function pbError(status: number, data: Record<string, { code: string; message: string }> = {}) {
  return new ClientResponseError({ status, response: { message: 'x', data } });
}

/** API de usuarios en memoria, con la semántica de la real. */
function fakeUsersApi(initial: UserAdminRow[], overrides: Partial<UsersApi> = {}): UsersApi {
  let db = [...initial];
  const save = (u: UserAdminRow) => {
    db = [...db.filter((x) => x.id !== u.id), u];
    return Promise.resolve(u);
  };
  const find = (id: string) => db.find((u) => u.id === id)!;
  return {
    list: vi.fn<UsersApi['list']>(() => Promise.resolve([...db].sort((a, b) => a.name.localeCompare(b.name, 'es')))),
    invite: vi.fn<UsersApi['invite']>(
      (input): Promise<InviteResult> =>
        save(row('u-new', input.name, input.email, input.role ?? 'member')).then((user) => ({ user, invitationSent: true })),
    ),
    sendInvitation: vi.fn<UsersApi['sendInvitation']>(() => Promise.resolve()),
    setRole: vi.fn<UsersApi['setRole']>((id, role) => save({ ...find(id), role })),
    setDisabled: vi.fn<UsersApi['setDisabled']>((id, disabled) => save({ ...find(id), disabled })),
    ...overrides,
  };
}

const cleanups: Array<() => void> = [];

interface SetupOptions {
  user?: SessionUser;
  users?: UserAdminRow[];
  api?: Partial<UsersApi>;
}

function setup({ user = ANA, users = USERS, api = {} }: SetupOptions = {}) {
  useSession.setState({ status: 'authenticated', user, init: () => Promise.resolve() });
  const usersApi = fakeUsersApi(users, api);
  const store = createUsersStore(usersApi);
  useUsers.setState(store.getState(), true);
  cleanups.push(store.subscribe((s) => useUsers.setState(s, true)));
  const history = createMemoryHistory({ initialEntries: ['/admin/users'] });
  render(
    <AppProviders forceTheme="light">
      <RouterProvider router={createAppRouter({ history })} />
    </AppProviders>,
  );
  return { usersApi };
}

const initial = { session: useSession.getInitialState(), users: useUsers.getInitialState() };

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(() => {
  // Primero se desmonta: si no, la pantalla vería el store real y volvería a cargar contra la red.
  cleanup();
  cleanups.splice(0).forEach((stop) => stop());
  useSession.setState(initial.session, true);
  useUsers.setState(initial.users, true);
});

/**
 * El dialog, ya con su foco inicial. El Modal lo pone en un requestAnimationFrame, que con varios archivos de test en
 * paralelo puede llegar tarde y robarle el foco a un `fill` en curso.
 */
async function findDialog(name: string): Promise<HTMLElement> {
  const dialog = await screen.findByRole('dialog', { name });
  await waitFor(() => expect(dialog !== document.activeElement && dialog.contains(document.activeElement)).toBe(true));
  return dialog;
}

async function table(): Promise<HTMLElement> {
  return screen.findByRole('table', { name: 'Usuarios' });
}

async function userRow(name: string): Promise<HTMLElement> {
  const rows = within(await table()).getAllByRole('row');
  const found = rows.find((r) => within(r).queryByText(name));
  if (!found) throw new Error(`No hay fila para ${name}`);
  return found;
}

async function openMenu(name: string): Promise<HTMLElement[]> {
  await userEvent.click(await screen.findByRole('button', { name: `Acciones para ${name}` }));
  await screen.findByRole('menu');
  return screen.getAllByRole('menuitem');
}

describe('Usuarios: lista', () => {
  it('tabla con nombre, email, rol y estado; la fila propia lleva "Vos"', async () => {
    setup();
    expect(await screen.findByRole('heading', { level: 1, name: 'Usuarios' })).toBeTruthy();
    expect(screen.getByText('Quién puede entrar a Gantt PM y con qué rol.')).toBeTruthy();
    const headers = within(await table()).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Usuario', 'Rol', 'Estado', 'Acciones']);
    const ana = await userRow('Ana Pérez');
    expect(within(ana).getByText('ana@empresa.com')).toBeTruthy();
    expect(within(ana).getByText('Admin')).toBeTruthy();
    expect(within(ana).getByText('Activo')).toBeTruthy();
    expect(within(ana).getByText('Vos')).toBeTruthy();
    const luz = await userRow('Luz Díaz');
    expect(within(luz).getByText('Miembro')).toBeTruthy();
    expect(within(luz).getByText('Desactivado')).toBeTruthy();
    expect(within(luz).queryByText('Vos')).toBeNull();
    expect(screen.getByText('3 usuarios · 1 desactivado')).toBeTruthy();
  });

  it('un miembro que entra por URL ve "sin acceso" y no se cargan usuarios', async () => {
    const { usersApi } = setup({ user: JUAN });
    expect(await screen.findByRole('heading', { level: 1, name: 'No tenés acceso a esta sección' })).toBeTruthy();
    expect(usersApi.list).not.toHaveBeenCalled();
  });

  it('el buscador filtra por nombre o email, sin importar tildes', async () => {
    setup();
    await table();
    await userEvent.fill(screen.getByRole('textbox', { name: 'Buscar usuarios' }), 'perez');
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2));
    expect(screen.getByText('1 de 3')).toBeTruthy();
    await userEvent.fill(screen.getByRole('textbox', { name: 'Buscar usuarios' }), 'zzz');
    expect(await screen.findByRole('heading', { name: 'No encontramos a nadie' })).toBeTruthy();
    expect(screen.getByText('Nadie coincide con «zzz».')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4));
  });
});

describe('Usuarios: estados', () => {
  it('cargando', async () => {
    setup({ api: { list: () => new Promise(() => {}) } });
    expect(await screen.findByText('Cargando usuarios…')).toBeTruthy();
  });

  it('error con reintento', async () => {
    const list = vi
      .fn<UsersApi['list']>()
      .mockRejectedValueOnce(pbError(500))
      .mockResolvedValue(USERS);
    setup({ api: { list } });
    expect(await screen.findByRole('heading', { name: 'No pudimos cargar los usuarios' })).toBeTruthy();
    expect(screen.getByText('Algo salió mal en el servidor. Probá de nuevo.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await table()).toBeTruthy();
  });

  it('vacío', async () => {
    setup({ users: [] });
    expect(await screen.findByRole('heading', { name: 'Todavía no hay usuarios' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Nuevo usuario' })).toHaveLength(2);
  });
});

describe('Usuarios: alta con invitación', () => {
  async function openInvite(): Promise<HTMLElement> {
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    return findDialog('Nuevo usuario');
  }

  it('valida nombre y email antes de enviar', async () => {
    const { usersApi } = setup();
    const dialog = await openInvite();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear y enviar invitación' }));
    expect(await within(dialog).findByText('Ingresá el nombre.')).toBeTruthy();
    expect(within(dialog).getByText('Ingresá el email.')).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('textbox', { name: 'Nombre' }));
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Email' }), 'ana@empresa');
    expect(within(dialog).getByText('Revisá el formato del email.')).toBeTruthy();
    expect(usersApi.invite).not.toHaveBeenCalled();
  });

  it('crea con rol Miembro por defecto, avisa que mandó la invitación y suma la fila', async () => {
    const { usersApi } = setup();
    const dialog = await openInvite();
    expect(within(dialog).getByText(/Le mandamos un mail para que elija su contraseña/)).toBeTruthy();
    expect(within(dialog).getByRole<HTMLSelectElement>('combobox', { name: 'Rol' }).value).toBe('member');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), ' Marta Ríos ');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Email' }), 'marta@empresa.com');
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(usersApi.invite).toHaveBeenCalledWith({ name: 'Marta Ríos', email: 'marta@empresa.com', role: 'member' }),
    );
    expect(await screen.findByText('Invitación enviada a marta@empresa.com.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(await userRow('Marta Ríos')).getByText('Miembro')).toBeTruthy();
  });

  it('se puede dar de alta como admin', async () => {
    const { usersApi } = setup();
    const dialog = await openInvite();
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), 'Marta Ríos');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Email' }), 'marta@empresa.com');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Rol' }), 'admin');
    expect(within(dialog).getByText(/Ve todos los proyectos/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear y enviar invitación' }));
    await waitFor(() => expect(usersApi.invite).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin' })));
  });

  it('email repetido: el error va al campo con el texto de la spec', async () => {
    setup({
      api: { invite: () => Promise.reject(pbError(400, { email: { code: 'validation_not_unique', message: 'x' } })) },
    });
    const dialog = await openInvite();
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), 'Otra Ana');
    const email = within(dialog).getByRole('textbox', { name: 'Email' });
    await userEvent.fill(email, 'ana@empresa.com');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear y enviar invitación' }));
    expect(await within(dialog).findByText('Ya hay un usuario con este email.')).toBeTruthy();
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(email);
  });

  it('si la cuenta se creó pero el mail no salió, lo dice y ofrece reenviar', async () => {
    const { usersApi } = setup({
      api: {
        invite: (input) =>
          Promise.resolve({ user: row('u-new', input.name, input.email), invitationSent: false }),
        sendInvitation: vi
          .fn<UsersApi['sendInvitation']>()
          .mockRejectedValueOnce(pbError(429))
          .mockResolvedValue(undefined),
      },
    });
    const dialog = await openInvite();
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Nombre' }), 'Marta Ríos');
    await userEvent.fill(within(dialog).getByRole('textbox', { name: 'Email' }), 'marta@empresa.com');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear y enviar invitación' }));
    const result = await findDialog('Creamos la cuenta de Marta Ríos');
    expect(within(result).getByText('No pudimos mandar la invitación')).toBeTruthy();
    // La fila ya está, aunque falte el mail.
    expect(await userRow('Marta Ríos')).toBeTruthy();
    // Primer reenvío: límite de envíos (el error queda en el modal).
    await userEvent.click(within(result).getByRole('button', { name: 'Reenviar invitación' }));
    expect((await within(result).findByRole('alert')).textContent).toContain('Demasiados intentos seguidos');
    // Segundo: sale.
    await userEvent.click(within(result).getByRole('button', { name: 'Reenviar invitación' }));
    expect(await screen.findByText('Invitación enviada a marta@empresa.com.')).toBeTruthy();
    expect(usersApi.sendInvitation).toHaveBeenLastCalledWith('marta@empresa.com');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Usuarios: acciones', () => {
  it('la propia cuenta no se puede cambiar', async () => {
    const { usersApi } = setup();
    await table();
    await userEvent.click(screen.getByRole('button', { name: 'Acciones para Ana Pérez' }));
    const menu = await screen.findByRole('menu');
    expect(menu.textContent).toContain('No podés cambiar tu propia cuenta');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => [i.textContent?.trim(), i.getAttribute('aria-disabled')])).toEqual([
      ['Hacer miembro', 'true'],
      ['Desactivar', 'true'],
    ]);
    await userEvent.keyboard('{Escape}');
    expect(usersApi.setRole).not.toHaveBeenCalled();
  });

  it('menú de otro usuario activo y de uno desactivado', async () => {
    setup();
    expect((await openMenu('Juan Gómez')).map((i) => i.textContent?.trim())).toEqual([
      'Hacer admin',
      'Reenviar invitación',
      'Desactivar',
    ]);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect((await openMenu('Luz Díaz')).map((i) => i.textContent?.trim())).toEqual(['Hacer admin', 'Reactivar']);
  });

  it('hacer admin pide confirmación y actualiza el rol', async () => {
    const { usersApi } = setup();
    await openMenu('Juan Gómez');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Hacer admin' }));
    const dialog = await findDialog('¿Hacer admin a Juan Gómez?');
    expect(within(dialog).getByText(/Va a ver todos los proyectos/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hacer admin' }));
    expect(usersApi.setRole).toHaveBeenCalledWith('u2', 'admin');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(await userRow('Juan Gómez')).getByText('Admin')).toBeTruthy();
  });

  it('desactivar pide confirmación (destructiva: foco en Cancelar) y el error queda en el modal', async () => {
    const setDisabled = vi
      .fn<UsersApi['setDisabled']>()
      .mockRejectedValueOnce(pbError(403))
      .mockImplementation((id, disabled) => Promise.resolve({ ...USERS.find((u) => u.id === id)!, disabled }));
    setup({ api: { setDisabled } });
    await openMenu('Juan Gómez');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Desactivar' }));
    const dialog = await findDialog('¿Desactivar a Juan Gómez?');
    expect(within(dialog).getByText(/No va a poder ingresar/)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancelar' })));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('No tenés permiso para hacer esto.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(setDisabled).toHaveBeenLastCalledWith('u2', true);
    expect(within(await userRow('Juan Gómez')).getByText('Desactivado')).toBeTruthy();
  });

  it('reactivar es directo', async () => {
    const { usersApi } = setup();
    await openMenu('Luz Díaz');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Reactivar' }));
    expect(usersApi.setDisabled).toHaveBeenCalledWith('u3', false);
    await waitFor(async () => expect(within(await userRow('Luz Díaz')).getByText('Activo')).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reenviar invitación aclara el límite de 2 minutos y avisa al terminar', async () => {
    const { usersApi } = setup();
    await openMenu('Juan Gómez');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Reenviar invitación' }));
    const dialog = await findDialog('¿Reenviar la invitación a Juan Gómez?');
    expect(within(dialog).getByText(/hace menos de 2 minutos, no sale otro/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reenviar' }));
    expect(usersApi.sendInvitation).toHaveBeenCalledWith('juan@empresa.com');
    expect(await screen.findByText('Invitación reenviada a juan@empresa.com.')).toBeTruthy();
  });
});
