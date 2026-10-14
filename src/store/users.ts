// Admin de usuarios: lista, alta con invitación, rol y desactivación. Las mutaciones devuelven un
// `MutationResult` y actualizan la lista; no avisan por su cuenta (lo decide la pantalla).
import { create } from 'zustand';
import { pb } from '@/pb/client';
import { errorMessage } from '@/pb/errors';
import type { Role } from '@/pb/records';
import {
  type InviteResult,
  inviteUser,
  listUsers,
  type NewUser,
  sendInvitation,
  setUserDisabled,
  setUserRole,
  type UserAdminRow,
} from '@/pb/users';
import { failure, type LoadStatus, type MutationResult, ok } from './result';

export type { InviteResult, NewUser, Role, UserAdminRow };

export interface UsersState {
  /** Por nombre. */
  items: UserAdminRow[];
  status: LoadStatus;
  error: string | null;
  load: () => Promise<void>;
  /**
   * Alta: crea el usuario (rol `member` por defecto) y le manda la invitación (mail de reset).
   * Si la cuenta se creó pero el mail no salió, `value.invitationSent` es `false`.
   */
  invite: (input: NewUser) => Promise<MutationResult<InviteResult>>;
  /** Reenvía la invitación (mail de reset de contraseña). */
  resendInvitation: (email: string) => Promise<MutationResult<null>>;
  setRole: (id: string, role: Role) => Promise<MutationResult<UserAdminRow>>;
  /** Desactivar (`true`) o reactivar (`false`). */
  setDisabled: (id: string, disabled: boolean) => Promise<MutationResult<UserAdminRow>>;
  /** Vuelve al estado inicial y descarta las cargas en curso (al cerrar sesión). */
  reset: () => void;
}

export interface UsersApi {
  list: () => Promise<UserAdminRow[]>;
  invite: (input: NewUser) => Promise<InviteResult>;
  sendInvitation: (email: string) => Promise<void>;
  setRole: (id: string, role: Role) => Promise<UserAdminRow>;
  setDisabled: (id: string, disabled: boolean) => Promise<UserAdminRow>;
}

function byName(a: UserAdminRow, b: UserAdminRow): number {
  return a.name.localeCompare(b.name, 'es') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function createUsersStore(api: UsersApi) {
  let request = 0;
  // Sube con cada `reset`: una mutación que termina después (de la sesión anterior) no toca la lista.
  let epoch = 0;

  return create<UsersState>()((set) => {
    const upsert = (user: UserAdminRow, since: number) => {
      if (since !== epoch) return;
      set((s) => ({ items: [...s.items.filter((u) => u.id !== user.id), user].sort(byName) }));
    };
    const mutate = async (run: () => Promise<UserAdminRow>): Promise<MutationResult<UserAdminRow>> => {
      const mine = epoch;
      try {
        const user = await run();
        upsert(user, mine);
        return ok(user);
      } catch (error) {
        return failure(error);
      }
    };

    return {
      items: [],
      status: 'idle',
      error: null,

      load: async () => {
        const token = ++request;
        set({ status: 'loading', error: null });
        try {
          const items = await api.list();
          if (token === request) set({ items, status: 'ready' });
        } catch (error) {
          if (token === request) set({ status: 'error', error: errorMessage(error) });
        }
      },
      invite: async (input) => {
        const mine = epoch;
        try {
          const result = await api.invite(input);
          upsert(result.user, mine);
          return ok(result);
        } catch (error) {
          return failure(error);
        }
      },
      resendInvitation: async (email) => {
        try {
          await api.sendInvitation(email);
          return ok(null);
        } catch (error) {
          return failure(error);
        }
      },
      setRole: (id, role) => mutate(() => api.setRole(id, role)),
      setDisabled: (id, disabled) => mutate(() => api.setDisabled(id, disabled)),
      reset: () => {
        request += 1;
        epoch += 1;
        set({ items: [], status: 'idle', error: null });
      },
    };
  });
}

export function usersApi(client = pb): UsersApi {
  return {
    list: () => listUsers(client),
    invite: (input) => inviteUser(client, input),
    sendInvitation: (email) => sendInvitation(client, email),
    setRole: (id, role) => setUserRole(client, id, role),
    setDisabled: (id, disabled) => setUserDisabled(client, id, disabled),
  };
}

export const useUsers = createUsersStore(usersApi());
