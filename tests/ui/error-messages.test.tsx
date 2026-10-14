import { ClientResponseError } from 'pocketbase';
import { describe, expect, it } from 'vitest';
import { errorMessage, loadErrorCode } from '@/pb/errors';

// Textos de error de las queries y mutaciones (src/pb/errors.ts): los estándar son exactamente los de
// docs/ui-ux.md §9.3. Se comparan contra el texto literal de la spec, no contra las constantes.

function pbError(status: number, extra: Record<string, unknown> = {}) {
  return new ClientResponseError({ status, response: { status, message: 'x', data: {} }, ...extra });
}

describe('errorMessage', () => {
  it.each([
    ['sin respuesta', pbError(0), 'No pudimos conectarnos con el servidor. Revisá tu conexión.'],
    ['request abortado', pbError(0, { isAbort: true }), 'No pudimos conectarnos con el servidor. Revisá tu conexión.'],
    ['502', pbError(502), 'No pudimos conectarnos con el servidor. Revisá tu conexión.'],
    ['503', pbError(503), 'No pudimos conectarnos con el servidor. Revisá tu conexión.'],
    ['504', pbError(504), 'No pudimos conectarnos con el servidor. Revisá tu conexión.'],
    ['401', pbError(401), 'Tu sesión venció. Ingresá de nuevo para seguir.'],
    ['403', pbError(403), 'No tenés permiso para hacer esto.'],
    ['429', pbError(429), 'Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.'],
    ['500', pbError(500), 'Algo salió mal. Probá de nuevo en un rato.'],
    ['un error que no es de PocketBase', new Error('x'), 'Algo salió mal. Probá de nuevo en un rato.'],
    ['404', pbError(404), 'No lo encontramos, o no tenés acceso.'],
    ['400 sin errores por campo', pbError(400), 'El servidor rechazó los datos. Revisalos y probá de nuevo.'],
  ])('%s', (_name, error, text) => {
    expect(errorMessage(error)).toBe(text);
  });

  it('400 con errores por campo: los junta en español', () => {
    const error = new ClientResponseError({
      status: 400,
      response: { status: 400, message: 'x', data: { email: { code: 'validation_not_unique', message: 'x' } } },
    });
    expect(errorMessage(error)).toBe('El email ya está en uso.');
  });
});

describe('loadErrorCode', () => {
  it.each([
    [pbError(404), 'not-found'],
    [pbError(401), 'forbidden'],
    [pbError(403), 'forbidden'],
    [pbError(0), 'network'],
    [pbError(503), 'network'],
    [pbError(500), 'unknown'],
    [pbError(400), 'unknown'],
    [{ code: 'network', message: 'x' }, 'network'],
    [{ code: 'forbidden', message: 'x' }, 'forbidden'],
    [{ code: 'version-conflict', message: 'x' }, 'unknown'],
    [new Error('x'), 'unknown'],
    [null, 'unknown'],
  ])('%o → %s', (error, code) => {
    expect(loadErrorCode(error)).toBe(code);
  });
});
