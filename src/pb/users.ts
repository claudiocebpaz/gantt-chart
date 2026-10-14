// Usuarios: lista y gestión por el admin. El alta funciona como invitación (AGENTS §5): el admin
// crea la cuenta con una contraseña aleatoria que nadie conoce y dispara el reset de contraseña;
// ese mail es la invitación. Sin hooks.
import type { UserSummary } from '@core/sync';
import type PocketBase from 'pocketbase';
import { randomSecret } from './ids';
import { type Role, toUserSummary, type UserRecord } from './records';

export interface UserAdminRow extends UserSummary {
  /** Visible para el admin (`manageRule`). */
  email: string;
  role: Role;
  disabled: boolean;
  created: string;
}

export interface NewUser {
  email: string;
  name: string;
  /** Por defecto `member` (PocketBase no tiene defaults en un `select`). */
  role?: Role;
}

export interface InviteResult {
  user: UserAdminRow;
  /** `false` si la cuenta se creó pero el pedido de reset falló (por ejemplo, por rate limit). */
  invitationSent: boolean;
}

const NO_CANCEL = { requestKey: null } as const;

function toAdminRow(pb: PocketBase, r: UserRecord): UserAdminRow {
  return {
    ...toUserSummary(pb, r),
    email: r.email ?? '',
    role: r.role,
    disabled: Boolean(r.disabled),
    created: r.created ?? '',
  };
}

/** Admin: todos los usuarios, por nombre (con email, rol y estado). */
export async function listUsers(pb: PocketBase): Promise<UserAdminRow[]> {
  const records = await pb.collection('users').getFullList<UserRecord>({ ...NO_CANCEL, sort: 'name,id', batch: 500 });
  return records.map((r) => toAdminRow(pb, r));
}

/** Usuarios activos para elegir (por ejemplo, al sumar miembros a un proyecto). */
export async function listActiveUsers(pb: PocketBase): Promise<UserSummary[]> {
  const records = await pb
    .collection('users')
    .getFullList<UserRecord>({ ...NO_CANCEL, filter: 'disabled = false', sort: 'name,id', batch: 500 });
  return records.map((r) => toUserSummary(pb, r));
}

/**
 * Admin: da de alta un usuario y le manda la invitación (el mail de reset de contraseña).
 * Si el alta falla, tira. Si el mail falla, el usuario queda creado y `invitationSent` es `false`
 * (se puede reenviar con `sendInvitation`).
 */
export async function inviteUser(pb: PocketBase, input: NewUser): Promise<InviteResult> {
  const password = randomSecret(32);
  const record = await pb.collection('users').create<UserRecord>(
    {
      email: input.email.trim(),
      emailVisibility: false,
      password,
      passwordConfirm: password,
      name: input.name.trim(),
      role: input.role ?? 'member',
      disabled: false,
    },
    NO_CANCEL,
  );
  const user = toAdminRow(pb, record);
  try {
    await sendInvitation(pb, user.email);
    return { user, invitationSent: true };
  } catch {
    return { user, invitationSent: false };
  }
}

/** Manda (o reenvía) la invitación: el mail de reset de contraseña de PocketBase. */
export async function sendInvitation(pb: PocketBase, email: string): Promise<void> {
  await pb.collection('users').requestPasswordReset(email, NO_CANCEL);
}

/** Admin: cambia el rol. */
export async function setUserRole(pb: PocketBase, id: string, role: Role): Promise<UserAdminRow> {
  return toAdminRow(pb, await pb.collection('users').update<UserRecord>(id, { role }, NO_CANCEL));
}

/** Admin: desactiva o reactiva. Un usuario desactivado no puede entrar ni usar un token vigente. */
export async function setUserDisabled(pb: PocketBase, id: string, disabled: boolean): Promise<UserAdminRow> {
  return toAdminRow(pb, await pb.collection('users').update<UserRecord>(id, { disabled }, NO_CANCEL));
}
