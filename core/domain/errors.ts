// Errores tipados del dominio (uso interno).
import type { DomainError, DomainErrorCode } from './types';

export function domainError(code: DomainErrorCode, message: string): DomainError {
  return { code, message };
}

export function failure(code: DomainErrorCode, message: string): { ok: false; error: DomainError } {
  return { ok: false, error: domainError(code, message) };
}

/** Nombre de una tarea para los mensajes, entre comillas latinas (docs/ui-ux.md §9.1): `«Diseño UI»`. */
export function quote(text: string): string {
  return `«${text}»`;
}

export const NO_CHANGES = 'No hay cambios para guardar.';
