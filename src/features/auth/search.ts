import { z } from 'zod';

/**
 * `redirect` solo acepta rutas internas: empieza con "/" y no con "//" ni "/\" (evita open redirects a otro dominio).
 */
export function sanitizeRedirect(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return undefined;
  return value;
}

export const loginSearchSchema = z.object({
  redirect: z
    .string()
    .optional()
    .catch(undefined)
    .transform((value) => sanitizeRedirect(value)),
  /** `ok` al volver de elegir una contraseña nueva. */
  reset: z.enum(['ok']).optional().catch(undefined),
});

export type LoginSearch = z.output<typeof loginSearchSchema>;

export const resetPasswordSearchSchema = z.object({
  token: z.string().optional().catch(undefined),
});

export type ResetPasswordSearch = z.output<typeof resetPasswordSearchSchema>;
