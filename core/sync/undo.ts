// Deshacer / rehacer: pilas de changesets propios de la sesión. Pura e inmutable.
//
// - Deshacer revierte el changeset de arriba de `undo`; el changeset de esa reversión pasa a `redo`.
// - Rehacer revierte esa reversión (revertir un revert vuelve a aplicar el original); el changeset
//   nuevo vuelve a `undo`.
// - Una acción nueva del usuario vacía `redo`.
// - Solo se guardan los changesets que hizo el usuario en esta sesión; los de otros nunca entran.

/** Un changeset que se puede revertir desde la pila, con su texto para el tooltip. */
export interface UndoEntry {
  id: string;
  summary: string;
}

/** Las dos pilas, con el tope al final. */
export interface UndoStack {
  readonly undo: readonly UndoEntry[];
  readonly redo: readonly UndoEntry[];
}

export type UndoDirection = 'undo' | 'redo';

/** Cuántas acciones se pueden deshacer como máximo (las más viejas se descartan). */
export const UNDO_LIMIT = 50;

export const EMPTY_UNDO: UndoStack = { undo: [], redo: [] };

export function canUndo(s: UndoStack): boolean {
  return s.undo.length > 0;
}

export function canRedo(s: UndoStack): boolean {
  return s.redo.length > 0;
}

/** La entrada que se revertiría al deshacer o rehacer, o `null`. */
export function peek(s: UndoStack, direction: UndoDirection): UndoEntry | null {
  return s[direction].at(-1) ?? null;
}

/** Una acción nueva del usuario: arriba de `undo` (con el tope de `UNDO_LIMIT`) y `redo` vacío. */
export function recordAction(s: UndoStack, entry: UndoEntry): UndoStack {
  return { undo: [...s.undo, entry].slice(-UNDO_LIMIT), redo: [] };
}

/**
 * Deshacer o rehacer salió bien: saca `expectedId` del tope de `direction` y pone `inverse` (el changeset que lo
 * revirtió) arriba de la otra pila. Si el tope ya no es `expectedId`, no cambia nada.
 */
export function settleStep(s: UndoStack, direction: UndoDirection, expectedId: string, inverse: UndoEntry): UndoStack {
  if (peek(s, direction)?.id !== expectedId) return s;
  const from = s[direction].slice(0, -1);
  if (direction === 'undo') return { undo: from, redo: [...s.redo, inverse] };
  return { undo: [...s.undo, inverse].slice(-UNDO_LIMIT), redo: from };
}

/**
 * El guardado de un deshacer o rehacer se rechazó: el engine volvió atrás la reversión, así que `entry` sigue
 * vigente. Saca `inverseId` del tope de la otra pila y devuelve `entry` arriba de `direction`. Si `inverseId` ya no
 * está arriba (hubo otro paso o una acción nueva), solo lo saca.
 */
export function unsettleStep(s: UndoStack, direction: UndoDirection, entry: UndoEntry, inverseId: string): UndoStack {
  const other: UndoDirection = direction === 'undo' ? 'redo' : 'undo';
  if (peek(s, other)?.id !== inverseId) return dropEntries(s, [inverseId]);
  const back = [...s[direction], entry];
  const rest = s[other].slice(0, -1);
  return direction === 'undo' ? { undo: back.slice(-UNDO_LIMIT), redo: rest } : { undo: rest, redo: back };
}

/** Saca de las dos pilas los changesets con estos ids (un commit rechazado, o uno que ya no se puede revertir). */
export function dropEntries(s: UndoStack, ids: Iterable<string>): UndoStack {
  const gone = new Set(ids);
  const keep = (e: UndoEntry) => !gone.has(e.id);
  if (s.undo.every(keep) && s.redo.every(keep)) return s;
  return { undo: s.undo.filter(keep), redo: s.redo.filter(keep) };
}
