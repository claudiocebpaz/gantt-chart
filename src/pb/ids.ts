// Ids y secretos generados en el cliente con `crypto.getRandomValues` (sin sesgo de módulo).

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!@#%^*+=';

/** Largo de un id de PocketBase. */
export const ID_LENGTH = 15;

/** Formato de id que acepta PocketBase por defecto. */
export const ID_PATTERN = /^[a-z0-9]{15}$/;

function randomString(alphabet: string, length: number): string {
  // Se descartan los bytes >= al mayor múltiplo del alfabeto que entra en 256: así cada
  // caracter es equiprobable.
  const limit = 256 - (256 % alphabet.length);
  const bytes = new Uint8Array(Math.max(16, length * 2));
  let out = '';
  while (out.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      out += alphabet[byte % alphabet.length];
      if (out.length === length) break;
    }
  }
  return out;
}

/**
 * Id nuevo para una tarea, un link o un changeset: 15 caracteres `[a-z0-9]`, como los que genera
 * PocketBase. Se inyecta en el dominio como `ctx.newId`.
 */
export function newId(): string {
  return randomString(ID_ALPHABET, ID_LENGTH);
}

/** Secreto aleatorio fuerte (por ejemplo, la contraseña inicial de un usuario invitado). */
export function randomSecret(length = 32): string {
  return randomString(SECRET_ALPHABET, length);
}
