/**
 * Conversiones date-only ↔ Date local para los controles de fecha de SVAR.
 *
 * La API de /src/ui trabaja con strings "YYYY-MM-DD". SVAR trabaja con Date locales. Reglas para que funcione con
 * zonas con cambio de horario a medianoche (America/Santiago):
 * - de string a Date: `new Date(y, m - 1, d)`; si la medianoche no existe, el navegador da 01:00 del MISMO día;
 * - de Date a string: solo getFullYear/getMonth/getDate (nunca toISOString, que pasa a UTC).
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** Valida que sea un "YYYY-MM-DD" de un día que existe. */
export function isIsoDate(value: string): boolean {
  const m = ISO.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

/** "YYYY-MM-DD" → Date local del mismo día (o null si no es válido). */
export function isoToLocalDate(value: string | null | undefined): Date | null {
  if (!value || !isIsoDate(value)) return null;
  const [y, mo, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(y, mo - 1, d);
}

/** Date local → "YYYY-MM-DD" del día calendario que ve el usuario. */
export function localDateToIso(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Date local → "dd/mm/aaaa". */
export function formatDisplayDate(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${pad(date.getFullYear(), 4)}`;
}

/**
 * Texto tipeado → Date local. Acepta "d/m/aaaa", "dd/mm/aaaa", "d-m-aaaa", "d.m.aaaa" y años de dos dígitos (20xx).
 * Devuelve null si está vacío y `Invalid Date` si no se entiende (así SVAR conserva el valor anterior).
 */
export function parseDisplayDate(text: string): Date | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(trimmed);
  if (!m) return new Date(Number.NaN);
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const iso = `${pad(y, 4)}-${pad(mo)}-${pad(d)}`;
  return isoToLocalDate(iso) ?? new Date(Number.NaN);
}
