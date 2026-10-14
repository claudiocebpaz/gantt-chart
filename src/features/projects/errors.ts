import type { MutationResult } from '@/store/result';

type Failure = Extract<MutationResult<unknown>, { ok: false }>;

/**
 * Reparte el error de una mutación entre los campos del formulario y el aviso general (docs/ui-ux.md §4.1): los
 * errores de campos que el formulario muestra van al campo; el resto (o el error sin campos) va al `Alert`.
 */
export function splitMutationError<F extends string>(
  failure: Failure,
  shown: readonly F[],
): { fields: Partial<Record<F, string>>; general: string | null } {
  const fields: Partial<Record<F, string>> = {};
  const others: string[] = [];
  for (const [field, message] of Object.entries(failure.fields)) {
    if ((shown as readonly string[]).includes(field)) fields[field as F] = message;
    else others.push(message);
  }
  const hasFieldErrors = Object.keys(fields).length > 0;
  const general = others.length > 0 ? others.join(' ') : hasFieldErrors ? null : failure.error;
  return { fields, general };
}
