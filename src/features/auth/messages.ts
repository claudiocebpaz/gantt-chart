import type { AuthError } from '@/store/session';

/** Microcopy de errores de acceso (docs/ui-ux.md §6.1–6.3 y §9.3). */
export const AUTH_MESSAGES = {
  network: 'No pudimos conectarnos con el servidor. Revisá tu conexión.',
  rateLimited: 'Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.',
  unknown: 'Algo salió mal. Probá de nuevo en un rato.',
  invalidCredentials: 'El email o la contraseña no son correctos.',
  accountDisabled: 'Tu cuenta está desactivada. Pedile a un administrador que la reactive.',
  invalidToken: 'El link venció o ya se usó. Pedí uno nuevo.',
  emailRequired: 'Ingresá tu email.',
  emailFormat: 'Revisá el formato del email.',
  passwordRequired: 'Ingresá tu contraseña.',
  passwordTooShort: 'Tiene que tener al menos 8 caracteres.',
  passwordMismatch: 'Las contraseñas no coinciden.',
} as const;

export const MIN_PASSWORD_LENGTH = 8;

export function authErrorMessage(error: AuthError): string {
  switch (error.code) {
    case 'network':
      return AUTH_MESSAGES.network;
    case 'rate-limited':
      return AUTH_MESSAGES.rateLimited;
    case 'invalid-credentials':
      return AUTH_MESSAGES.invalidCredentials;
    case 'account-disabled':
      return AUTH_MESSAGES.accountDisabled;
    case 'invalid-token':
      return AUTH_MESSAGES.invalidToken;
    default:
      return AUTH_MESSAGES.unknown;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return AUTH_MESSAGES.emailRequired;
  if (!EMAIL.test(email)) return AUTH_MESSAGES.emailFormat;
  return null;
}

export function validateNewPassword(value: string): string | null {
  if (!value) return AUTH_MESSAGES.passwordRequired;
  if (value.length < MIN_PASSWORD_LENGTH) return AUTH_MESSAGES.passwordTooShort;
  return null;
}
