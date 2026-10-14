// Resultado de una mutación de las pantallas (crear proyecto, invitar usuario…). Los slices no
// avisan por su cuenta: devuelven el error en español y, si los hay, los errores por campo, y la
// pantalla decide si lo muestra en el formulario o con un aviso.
import { errorMessage, fieldErrors } from '@/pb/errors';

export type MutationResult<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      /** Texto en español. */
      error: string;
      /** Errores por campo (`{ email: 'El email ya está en uso.' }`). */
      fields: Record<string, string>;
    };

export function ok<T>(value: T): MutationResult<T> {
  return { ok: true, value };
}

export function failure<T>(error: unknown): MutationResult<T> {
  return { ok: false, error: errorMessage(error), fields: fieldErrors(error) };
}

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
