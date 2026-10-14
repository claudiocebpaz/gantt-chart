// Errores del SDK de PocketBase → errores tipados del sync y textos en español para las pantallas.
import type { CommitError, CommitErrorCode, Write } from '@core/sync';
import { ClientResponseError } from 'pocketbase';

/** Sub-request que hizo fallar un batch. Solo viene la primera; las demás no corren o se deshacen. */
export interface BatchFailure {
  index: number;
  status: number;
  message: string;
  data: Record<string, unknown>;
}

/**
 * Interpreta el error de un batch rechazado. PocketBase 0.40.5 responde 400 con
 * `{ data: { requests: { "<índice>": { code: "batch_request_failed", response: { status, message, data } } } } }`.
 * Devuelve `null` si el error no es de una sub-request (por ejemplo, batch demasiado grande).
 */
export function batchFailure(error: ClientResponseError): BatchFailure | null {
  const requests = (error.response?.data as { requests?: unknown } | undefined)?.requests;
  if (!requests || typeof requests !== 'object') return null;
  for (const [key, value] of Object.entries(requests as Record<string, unknown>)) {
    const index = Number(key);
    const response = (value as { response?: { status?: unknown; message?: unknown; data?: unknown } } | null)?.response;
    if (!Number.isInteger(index) || !response || typeof response.status !== 'number') continue;
    return {
      index,
      status: response.status,
      message: typeof response.message === 'string' ? response.message : '',
      data: (response.data as Record<string, unknown> | undefined) ?? {},
    };
  }
  return null;
}

function isNetworkError(error: ClientResponseError): boolean {
  return error.isAbort || error.status === 0;
}

/**
 * Error de un commit (batch con las escrituras y, al final, el changeset):
 * - 404 en un update → `version-conflict` (la update rule exige `version` mayor que la guardada);
 * - 401 / 403 → `forbidden`; 400 → `validation`; sin respuesta → `network`; el resto → `unknown`.
 */
export function toCommitError(error: unknown, writes: readonly Write[]): CommitError {
  if (!(error instanceof ClientResponseError)) {
    return { code: 'unknown', message: error instanceof Error ? error.message : String(error) };
  }
  if (isNetworkError(error)) return { code: 'network', message: error.message };

  const failure = batchFailure(error);
  const status = failure?.status ?? error.status;
  const message = failure?.message || error.message;
  const index = failure?.index;
  const write = index !== undefined ? writes[index] : undefined;

  let code: CommitErrorCode;
  if (status === 404 && write?.op === 'update') code = 'version-conflict';
  else if (status === 401 || status === 403) code = 'forbidden';
  else if (status === 400) code = 'validation';
  else code = 'unknown';

  return index === undefined ? { code, message, status } : { code, message, status, index };
}

// ---------------------------------------------------------------------------
// Por qué falló una carga
// ---------------------------------------------------------------------------

/**
 * Causa de un error de carga, para que la pantalla elija el estado que muestra:
 * - `not-found`: no existe, o la view rule no deja verlo (PocketBase responde 404 en los dos casos);
 * - `forbidden`: 401 / 403;
 * - `network`: sin respuesta, o 502 / 503 / 504 (el proxy no llega a PocketBase);
 * - `unknown`: el resto.
 */
export type LoadErrorCode = 'not-found' | 'forbidden' | 'network' | 'unknown';

/** 502/503/504: el proxy responde pero PocketBase no. Para el usuario es lo mismo que no tener conexión. */
const NO_SERVER = new Set([502, 503, 504]);

/** Errores del SDK (`ClientResponseError`) o del transport (con un `code` como `CommitError`). */
export function loadErrorCode(error: unknown): LoadErrorCode {
  if (error instanceof ClientResponseError) {
    if (isNetworkError(error) || NO_SERVER.has(error.status)) return 'network';
    if (error.status === 404) return 'not-found';
    if (error.status === 401 || error.status === 403) return 'forbidden';
    return 'unknown';
  }
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return code === 'not-found' || code === 'forbidden' || code === 'network' ? code : 'unknown';
}

// ---------------------------------------------------------------------------
// Textos para las pantallas
// ---------------------------------------------------------------------------

const FIELD_CODES: Record<string, string> = {
  validation_required: 'es obligatorio',
  validation_not_unique: 'ya está en uso',
  validation_is_email: 'no es un email válido',
  validation_invalid_email: 'no es un email válido',
  validation_length_out_of_range: 'tiene un largo inválido',
  validation_length_too_long: 'es demasiado largo',
  validation_length_too_short: 'es demasiado corto',
  validation_values_mismatch: 'no coincide',
};

const FIELD_NAMES: Record<string, string> = {
  email: 'El email',
  name: 'El nombre',
  password: 'La contraseña',
  passwordConfirm: 'La confirmación de la contraseña',
  role: 'El rol',
  description: 'La descripción',
  members: 'Los miembros',
};

/** Errores por campo de un 400 de PocketBase, en español (`{ email: 'El email ya está en uso' }`). */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ClientResponseError)) return {};
  const data = (error.response?.data ?? {}) as Record<string, { code?: string; message?: string } | undefined>;
  const out: Record<string, string> = {};
  for (const [field, detail] of Object.entries(data)) {
    if (!detail || typeof detail !== 'object' || typeof detail.code !== 'string') continue;
    const name = FIELD_NAMES[field] ?? `El campo «${field}»`;
    out[field] = `${name} ${FIELD_CODES[detail.code] ?? 'no es válido'}.`;
  }
  return out;
}

/**
 * Textos de error. Los que tienen un mensaje estándar en docs/ui-ux.md §9.3 (red, desconocido, sesión vencida,
 * rate limit, sin permiso) son exactamente ese; los demás no tienen uno en la spec.
 */
export const ERROR_MESSAGES = {
  network: 'No pudimos conectarnos con el servidor. Revisá tu conexión.',
  unknown: 'Algo salió mal. Probá de nuevo en un rato.',
  sessionExpired: 'Tu sesión venció. Ingresá de nuevo para seguir.',
  rateLimited: 'Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.',
  forbidden: 'No tenés permiso para hacer esto.',
  notFound: 'No lo encontramos, o no tenés acceso.',
  invalidData: 'El servidor rechazó los datos. Revisalos y probá de nuevo.',
} as const;

/**
 * Texto en español para mostrar el error de una query o mutación. Sin respuesta, o 502/503/504 (el proxy no llega a
 * PocketBase), es "sin conexión", igual que en la sesión (docs/ui-ux.md §4.4).
 */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ClientResponseError)) return ERROR_MESSAGES.unknown;
  if (isNetworkError(error) || NO_SERVER.has(error.status)) return ERROR_MESSAGES.network;
  switch (error.status) {
    case 400: {
      const fields = Object.values(fieldErrors(error));
      return fields.length > 0 ? fields.join(' ') : ERROR_MESSAGES.invalidData;
    }
    case 401:
      return ERROR_MESSAGES.sessionExpired;
    case 403:
      return ERROR_MESSAGES.forbidden;
    case 404:
      return ERROR_MESSAGES.notFound;
    case 429:
      return ERROR_MESSAGES.rateLimited;
    default:
      return ERROR_MESSAGES.unknown;
  }
}
