/**
 * Autenticación y perfil sobre el SDK de PocketBase 0.28 (contra PocketBase 0.40.5).
 * El store de sesión (src/store/session.ts) usa esta interfaz; las pantallas nunca la importan.
 */
import { ClientResponseError } from 'pocketbase';
import { pb, type UserRecord } from './client';

export type UserRole = 'admin' | 'member';

/** Usuario de la sesión, ya listo para la UI. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** Thumb 100x100 del avatar, o null. */
  avatarUrl: string | null;
  /** Thumb 40x40 del avatar, o null. */
  avatarSmallUrl: string | null;
}

export type AuthErrorCode =
  | 'invalid-credentials'
  | 'account-disabled'
  | 'rate-limited'
  | 'network'
  | 'invalid-token'
  | 'validation'
  | 'forbidden'
  | 'unknown';

export interface AuthError {
  code: AuthErrorCode;
  /** Errores por campo que devuelve PocketBase (`{ campo: código }`, por ejemplo `{ name: 'validation_required' }`). */
  fields?: Record<string, string>;
}

export type AuthAction = 'login' | 'refresh' | 'request-reset' | 'confirm-reset' | 'update-profile';

export interface ProfileChanges {
  name?: string;
  /** File = reemplazar, null = quitar, undefined = no tocar. */
  avatar?: File | null;
}

/** Lo que el store de sesión necesita de la plataforma (en tests se reemplaza por un fake). */
export interface AuthApi {
  /** Usuario guardado con token vigente (sin ir al servidor), o null. */
  currentUser: () => SessionUser | null;
  /** Renueva el token y trae el usuario actualizado. */
  refresh: () => Promise<SessionUser>;
  login: (email: string, password: string) => Promise<SessionUser>;
  logout: () => void;
  /** PocketBase responde 204 exista o no el email. */
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordReset: (token: string, password: string, passwordConfirm: string) => Promise<void>;
  updateProfile: (userId: string, changes: ProfileChanges) => Promise<SessionUser>;
  /** Cambios de sesión (login, logout, refresh, otra pestaña). Devuelve la función para desuscribirse. */
  onChange: (listener: (user: SessionUser | null) => void) => () => void;
}

const USERS = 'users';

export function toSessionUser(record: UserRecord): SessionUser {
  const thumb = (size: string) => (record.avatar ? pb.files.getURL(record, record.avatar, { thumb: size }) : null);
  return {
    id: record.id,
    name: record.name || record.email,
    email: record.email,
    role: record.role === 'admin' ? 'admin' : 'member',
    avatarUrl: thumb('100x100'),
    avatarSmallUrl: thumb('40x40'),
  };
}

function fieldCodes(err: ClientResponseError): Record<string, string> | undefined {
  const data = (err.response as { data?: Record<string, { code?: string }> } | undefined)?.data;
  if (!data || typeof data !== 'object') return undefined;
  const result: Record<string, string> = {};
  for (const [field, value] of Object.entries(data)) {
    if (value && typeof value.code === 'string') result[field] = value.code;
  }
  return Object.keys(result).length ? result : undefined;
}

/** Normaliza un error del SDK al código que entiende la UI, según la acción. */
export function toAuthError(err: unknown, action: AuthAction): AuthError {
  if (!(err instanceof ClientResponseError)) return { code: 'unknown' };
  const status = err.status;
  // 0: sin respuesta. 502/503/504: el proxy no llega a PocketBase. Para el usuario es lo mismo: no hay servidor.
  if (status === 0 || status === 502 || status === 503 || status === 504) return { code: 'network' };
  if (status === 429) return { code: 'rate-limited' };
  const fields = fieldCodes(err);
  switch (action) {
    case 'login':
      if (status === 400) return { code: 'invalid-credentials' };
      if (status === 403) return { code: 'account-disabled' };
      break;
    case 'refresh':
      if (status === 401 || status === 403 || status === 404) return { code: 'forbidden' };
      break;
    case 'confirm-reset':
      if (status === 400) {
        if (fields?.token || !fields) return { code: 'invalid-token', fields };
        return { code: 'validation', fields };
      }
      break;
    case 'request-reset':
    case 'update-profile':
      if (status === 400) return { code: 'validation', fields };
      if (status === 403 || status === 404) return { code: 'forbidden' };
      break;
  }
  return { code: 'unknown', fields };
}

function currentRecord(): UserRecord | null {
  const record = pb.authStore.record;
  return record && record.collectionName === USERS ? (record as UserRecord) : null;
}

export const pbAuth: AuthApi = {
  currentUser() {
    const record = currentRecord();
    return record && pb.authStore.isValid ? toSessionUser(record) : null;
  },

  async refresh() {
    const { record } = await pb.collection(USERS).authRefresh<UserRecord>();
    return toSessionUser(record);
  },

  async login(email, password) {
    const { record } = await pb.collection(USERS).authWithPassword<UserRecord>(email, password);
    return toSessionUser(record);
  },

  logout() {
    pb.authStore.clear();
  },

  async requestPasswordReset(email) {
    await pb.collection(USERS).requestPasswordReset(email);
  },

  async confirmPasswordReset(token, password, passwordConfirm) {
    await pb.collection(USERS).confirmPasswordReset(token, password, passwordConfirm);
  },

  async updateProfile(userId, changes) {
    const body: Record<string, unknown> = {};
    if (changes.name !== undefined) body.name = changes.name;
    if (changes.avatar !== undefined) body.avatar = changes.avatar; // File → FormData (lo convierte el SDK); null → borra
    // El SDK actualiza authStore si el registro editado es el de la sesión.
    const record = await pb.collection(USERS).update<UserRecord>(userId, body);
    return toSessionUser(record);
  },

  onChange(listener) {
    return pb.authStore.onChange(() => {
      listener(pbAuth.currentUser());
    });
  },
};
