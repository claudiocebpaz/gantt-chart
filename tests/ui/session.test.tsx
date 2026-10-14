import { ClientResponseError } from 'pocketbase';
import { describe, expect, it, vi } from 'vitest';
import type { AuthApi, SessionUser } from '@/pb/auth';
import { toAuthError } from '@/pb/auth';
import { createSessionStore } from '@/store/session';

const ANA: SessionUser = {
  id: 'u1',
  name: 'Ana Pérez',
  email: 'ana@empresa.com',
  role: 'admin',
  avatarUrl: null,
  avatarSmallUrl: null,
};

function pbError(status: number, data?: Record<string, { code: string; message: string }>) {
  return new ClientResponseError({ status, response: { message: 'x', data: data ?? {} } });
}

/** AuthApi en memoria: simula authStore de PocketBase (con onChange). */
function fakeApi(overrides: Partial<AuthApi> = {}, stored: SessionUser | null = null) {
  let current = stored;
  const listeners = new Set<(u: SessionUser | null) => void>();
  const emit = () => listeners.forEach((l) => l(current));
  const api: AuthApi = {
    currentUser: () => current,
    refresh: vi.fn(() => Promise.resolve(current ?? ANA)),
    login: vi.fn(() => {
      current = ANA;
      emit();
      return Promise.resolve(ANA);
    }),
    logout: vi.fn(() => {
      current = null;
      emit();
    }),
    requestPasswordReset: vi.fn(() => Promise.resolve()),
    confirmPasswordReset: vi.fn(() => Promise.resolve()),
    updateProfile: vi.fn((_id: string, changes: { name?: string }) => {
      current = { ...(current ?? ANA), name: changes.name ?? ANA.name };
      emit();
      return Promise.resolve(current);
    }),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...overrides,
  };
  return { api, setCurrent: (u: SessionUser | null) => ((current = u), emit()) };
}

describe('store de sesión: init', () => {
  it('sin sesión guardada queda anónimo sin ir al servidor', async () => {
    const { api } = fakeApi();
    const store = createSessionStore(api);
    expect(store.getState().status).toBe('loading');
    await store.getState().init();
    expect(store.getState()).toMatchObject({ status: 'anonymous', user: null });
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('con sesión guardada hace authRefresh y queda autenticado; init es idempotente', async () => {
    const { api } = fakeApi({}, ANA);
    const store = createSessionStore(api);
    await Promise.all([store.getState().init(), store.getState().init()]);
    await store.getState().init();
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(store.getState()).toMatchObject({ status: 'authenticated', user: ANA });
  });

  it('si authRefresh falla (token vencido, usuario desactivado) cierra la sesión', async () => {
    const { api } = fakeApi({ refresh: vi.fn(() => Promise.reject(pbError(401))) }, ANA);
    const store = createSessionStore(api);
    await store.getState().init();
    expect(api.logout).toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ status: 'anonymous', user: null });
  });

  it.each([0, 429, 500, 502, 503])(
    'sin conexión o con el servidor caído (%i) no cierra la sesión: sigue con el usuario guardado',
    async (status) => {
      const { api } = fakeApi({ refresh: vi.fn(() => Promise.reject(pbError(status))) }, ANA);
      const store = createSessionStore(api);
      await store.getState().init();
      expect(api.logout).not.toHaveBeenCalled();
      expect(store.getState()).toMatchObject({ status: 'authenticated', user: ANA });
    },
  );

  it.each([401, 403, 404])('authRefresh con %i cierra la sesión', async (status) => {
    const { api } = fakeApi({ refresh: vi.fn(() => Promise.reject(pbError(status))) }, ANA);
    const store = createSessionStore(api);
    await store.getState().init();
    expect(api.logout).toHaveBeenCalled();
    expect(store.getState().status).toBe('anonymous');
  });
});

describe('store de sesión: acciones', () => {
  it('login correcto autentica y recorta el email', async () => {
    const { api } = fakeApi();
    const store = createSessionStore(api);
    await store.getState().init();
    const result = await store.getState().login('  ana@empresa.com ', 'secreta123');
    expect(result).toEqual({ ok: true });
    expect(api.login).toHaveBeenCalledWith('ana@empresa.com', 'secreta123');
    expect(store.getState()).toMatchObject({ status: 'authenticated', user: ANA });
  });

  it.each([
    [400, 'invalid-credentials'],
    [403, 'account-disabled'],
    [429, 'rate-limited'],
    [0, 'network'],
    [502, 'network'],
    [503, 'network'],
    [500, 'unknown'],
  ])('login con error %i → %s', async (status, code) => {
    const { api } = fakeApi({ login: vi.fn(() => Promise.reject(pbError(status))) });
    const store = createSessionStore(api);
    const result = await store.getState().login('ana@empresa.com', 'x');
    expect(result).toEqual({ ok: false, error: expect.objectContaining({ code }) as unknown });
    expect(store.getState().user).toBeNull();
  });

  it('logout limpia la sesión', async () => {
    const { api } = fakeApi({}, ANA);
    const store = createSessionStore(api);
    await store.getState().init();
    store.getState().logout();
    expect(api.logout).toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ status: 'anonymous', user: null });
  });

  it('un cierre de sesión desde otra pestaña (authStore.onChange) deja anónimo', async () => {
    const { api, setCurrent } = fakeApi({}, ANA);
    const store = createSessionStore(api);
    await store.getState().init();
    setCurrent(null);
    expect(store.getState().status).toBe('anonymous');
  });

  it('onSignOut: al irse el usuario (logout, otra pestaña u otra cuenta), una vez y con la sesión ya actualizada', async () => {
    const { api, setCurrent } = fakeApi({}, ANA);
    const seen: (string | null)[] = [];
    const store = createSessionStore(api, { onSignOut: () => seen.push(store.getState().user?.id ?? null) });
    await store.getState().init();

    // Renovar el token o editar el perfil no es irse.
    setCurrent(ANA);
    await store.getState().updateProfile({ name: 'Ana P.' });
    expect(seen).toEqual([]);

    store.getState().logout();
    expect(seen).toEqual([null]);
    expect(store.getState().status).toBe('anonymous');

    // Volver a entrar no dispara nada; otra cuenta desde otra pestaña, sí.
    await store.getState().login('ana@empresa.com', 'x');
    expect(seen).toEqual([null]);
    setCurrent({ ...ANA, id: 'u2', name: 'Juan Gómez' });
    expect(seen).toEqual([null, 'u2']);
    setCurrent(null); // cierre desde otra pestaña
    expect(seen).toEqual([null, 'u2', null]);
  });

  it('onSignOut no se llama si no había usuario (sesión vencida al arrancar)', async () => {
    const { api } = fakeApi({ refresh: vi.fn(() => Promise.reject(pbError(401))) }, ANA);
    const onSignOut = vi.fn();
    const store = createSessionStore(api, { onSignOut });
    await store.getState().init();
    expect(store.getState().status).toBe('anonymous');
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it('requestPasswordReset y confirmPasswordReset', async () => {
    const { api } = fakeApi();
    const store = createSessionStore(api);
    expect(await store.getState().requestPasswordReset(' ana@empresa.com ')).toEqual({ ok: true });
    expect(api.requestPasswordReset).toHaveBeenCalledWith('ana@empresa.com');
    expect(await store.getState().confirmPasswordReset('tok', 'nueva1234', 'nueva1234')).toEqual({ ok: true });
    expect(api.confirmPasswordReset).toHaveBeenCalledWith('tok', 'nueva1234', 'nueva1234');
  });

  it('confirmPasswordReset con token inválido → invalid-token', async () => {
    const { api } = fakeApi({
      confirmPasswordReset: vi.fn(() =>
        Promise.reject(pbError(400, { token: { code: 'validation_invalid_token', message: 'x' } })),
      ),
    });
    const store = createSessionStore(api);
    const result = await store.getState().confirmPasswordReset('vencido', 'nueva1234', 'nueva1234');
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-token' } });
  });

  it('updateProfile manda los cambios del usuario de la sesión y actualiza el estado', async () => {
    const { api } = fakeApi({}, ANA);
    const store = createSessionStore(api);
    await store.getState().init();
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    expect(await store.getState().updateProfile({ name: 'Ana P.', avatar: file })).toEqual({ ok: true });
    expect(api.updateProfile).toHaveBeenCalledWith('u1', { name: 'Ana P.', avatar: file });
    expect(store.getState().user?.name).toBe('Ana P.');
  });

  it('updateProfile sin sesión no llama al servidor', async () => {
    const { api } = fakeApi();
    const store = createSessionStore(api);
    await store.getState().init();
    expect(await store.getState().updateProfile({ name: 'X' })).toMatchObject({ ok: false });
    expect(api.updateProfile).not.toHaveBeenCalled();
  });
});

describe('toAuthError', () => {
  it('mapea errores de validación con los códigos por campo', () => {
    const error = toAuthError(pbError(400, { name: { code: 'validation_required', message: 'x' } }), 'update-profile');
    expect(error).toEqual({ code: 'validation', fields: { name: 'validation_required' } });
  });

  it('errores que no son de PocketBase son unknown', () => {
    expect(toAuthError(new Error('x'), 'login')).toEqual({ code: 'unknown' });
  });
});
