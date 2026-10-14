/**
 * Sesión del usuario (Zustand). Única fuente de "quién está logueado" para rutas, layout y pantallas.
 * La Fase 4 lee `useSession.getState().user?.id` para el contexto del dominio.
 */
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { pbAuth, toAuthError, type AuthApi, type AuthError, type ProfileChanges, type SessionUser } from '@/pb/auth';
import { resetDataStores } from './reset';

export type { AuthError, AuthErrorCode, SessionUser, UserRole } from '@/pb/auth';

/**
 * - `loading`: todavía no se verificó la sesión guardada (al arrancar).
 * - `authenticated` / `anonymous`: resultado.
 */
export type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

export type ActionResult = { ok: true } | { ok: false; error: AuthError };

export interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
  /** Verifica la sesión guardada (authRefresh). Idempotente: devuelve siempre la misma promesa. */
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<ActionResult>;
  logout: () => void;
  requestPasswordReset: (email: string) => Promise<ActionResult>;
  confirmPasswordReset: (token: string, password: string, passwordConfirm: string) => Promise<ActionResult>;
  updateProfile: (changes: ProfileChanges) => Promise<ActionResult>;
}

export type SessionStore = UseBoundStore<StoreApi<SessionState>>;

export interface SessionStoreOptions {
  /**
   * Se llama cuando se va el usuario que estaba (cerró sesión, acá o en otra pestaña, o entró otra cuenta), después
   * de actualizar la sesión. La app limpia ahí los datos del cliente (`resetDataStores`).
   */
  onSignOut?: () => void;
}

/** Crea el store sobre una AuthApi (PocketBase en la app, un fake en los tests). */
export function createSessionStore(api: AuthApi, options: SessionStoreOptions = {}): SessionStore {
  let initPromise: Promise<void> | null = null;

  const store = create<SessionState>()((set, get) => ({
    status: 'loading',
    user: null,

    init: () => {
      initPromise ??= (async () => {
        const stored = api.currentUser();
        if (!stored) {
          set({ status: 'anonymous', user: null });
          return;
        }
        try {
          const user = await api.refresh();
          set({ status: 'authenticated', user });
        } catch (err) {
          // Token vencido, usuario desactivado o borrado (401/403/404): se cierra la sesión.
          if (toAuthError(err, 'refresh').code === 'forbidden') {
            api.logout();
            set({ status: 'anonymous', user: null });
            return;
          }
          // Sin conexión o servidor caído (0, 5xx, 429): no se cierra la sesión por un problema que no es de
          // credenciales. Se sigue con el usuario guardado y el próximo pedido lo valida (las API rules mandan).
          set({ status: 'authenticated', user: stored });
        }
      })();
      return initPromise;
    },

    login: async (email, password) => {
      try {
        const user = await api.login(email.trim(), password);
        set({ status: 'authenticated', user });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: toAuthError(err, 'login') };
      }
    },

    logout: () => {
      api.logout();
      set({ status: 'anonymous', user: null });
    },

    requestPasswordReset: async (email) => {
      try {
        await api.requestPasswordReset(email.trim());
        return { ok: true };
      } catch (err) {
        return { ok: false, error: toAuthError(err, 'request-reset') };
      }
    },

    confirmPasswordReset: async (token, password, passwordConfirm) => {
      try {
        await api.confirmPasswordReset(token, password, passwordConfirm);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: toAuthError(err, 'confirm-reset') };
      }
    },

    updateProfile: async (changes) => {
      const current = get().user;
      if (!current) return { ok: false, error: { code: 'forbidden' } };
      try {
        const user = await api.updateProfile(current.id, changes);
        set({ user });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: toAuthError(err, 'update-profile') };
      }
    },
  }));

  // Login, logout, refresh o cambios desde otra pestaña (LocalAuthStore escucha `storage`).
  api.onChange((user) => {
    const previous = store.getState().user;
    if (store.getState().status === 'loading' && user) return; // init todavía no terminó de validar
    store.setState({ user, status: user ? 'authenticated' : 'anonymous' });
    if (previous && previous.id !== user?.id) options.onSignOut?.();
  });

  return store;
}

export const useSession = createSessionStore(pbAuth, { onSignOut: () => void resetDataStores() });

/** Atajo: el usuario de la sesión (o null). */
export function useSessionUser(): SessionUser | null {
  return useSession((s) => s.user);
}
