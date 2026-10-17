import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  dropEntries,
  EMPTY_UNDO,
  peek,
  recordAction,
  settleStep,
  UNDO_LIMIT,
  type UndoStack,
  unsettleStep,
} from '@core/sync';

const entry = (id: string) => ({ id, summary: `Cambio ${id}` });

function recordAll(ids: string[], s: UndoStack = EMPTY_UNDO): UndoStack {
  return ids.reduce((acc, id) => recordAction(acc, entry(id)), s);
}

describe('pila de deshacer', () => {
  it('vacía: no hay nada para deshacer ni rehacer', () => {
    expect(canUndo(EMPTY_UNDO)).toBe(false);
    expect(canRedo(EMPTY_UNDO)).toBe(false);
    expect(peek(EMPTY_UNDO, 'undo')).toBeNull();
    expect(peek(EMPTY_UNDO, 'redo')).toBeNull();
  });

  it('una acción nueva queda arriba de la pila de deshacer', () => {
    const s = recordAll(['a', 'b']);
    expect(peek(s, 'undo')).toEqual(entry('b'));
    expect(canRedo(s)).toBe(false);
  });

  it('deshacer pasa la entrada a rehacer con el id del changeset que la revirtió', () => {
    const s = settleStep(recordAll(['a', 'b']), 'undo', 'b', { id: 'r1', summary: 'Deshizo: Cambio b' });
    expect(peek(s, 'undo')).toEqual(entry('a'));
    expect(peek(s, 'redo')).toEqual({ id: 'r1', summary: 'Deshizo: Cambio b' });
  });

  it('rehacer vuelve a la pila de deshacer sin vaciar el resto de rehacer', () => {
    let s = recordAll(['a', 'b']);
    s = settleStep(s, 'undo', 'b', { id: 'rb', summary: 'Deshizo b' });
    s = settleStep(s, 'undo', 'a', { id: 'ra', summary: 'Deshizo a' });
    s = settleStep(s, 'redo', 'ra', { id: 'a2', summary: 'Rehizo a' });
    expect(s.undo.map((e) => e.id)).toEqual(['a2']);
    expect(s.redo.map((e) => e.id)).toEqual(['rb']);
  });

  it('una acción nueva vacía la pila de rehacer', () => {
    let s = settleStep(recordAll(['a']), 'undo', 'a', { id: 'ra', summary: 'Deshizo a' });
    s = recordAction(s, entry('c'));
    expect(canRedo(s)).toBe(false);
    expect(s.undo.map((e) => e.id)).toEqual(['c']);
  });

  it(`guarda como máximo ${UNDO_LIMIT} acciones (se pierden las más viejas)`, () => {
    const ids = Array.from({ length: UNDO_LIMIT + 5 }, (_, i) => `c${i}`);
    const s = recordAll(ids);
    expect(s.undo).toHaveLength(UNDO_LIMIT);
    expect(s.undo[0]?.id).toBe('c5');
    expect(peek(s, 'undo')?.id).toBe(`c${UNDO_LIMIT + 4}`);
  });

  it('settleStep con un tope que ya no es el esperado no cambia nada', () => {
    const s = recordAll(['a', 'b']);
    expect(settleStep(s, 'undo', 'a', entry('x'))).toBe(s);
  });

  it('unsettleStep: un deshacer rechazado devuelve la entrada a deshacer y saca la reversión', () => {
    const s0 = recordAll(['a', 'b']);
    const s1 = settleStep(s0, 'undo', 'b', { id: 'rb', summary: 'Cambio b' });
    expect(unsettleStep(s1, 'undo', entry('b'), 'rb')).toEqual(s0);
  });

  it('unsettleStep: un rehacer rechazado devuelve la entrada a rehacer', () => {
    const s1 = settleStep(recordAll(['a']), 'undo', 'a', { id: 'ra', summary: 'Cambio a' });
    const s2 = settleStep(s1, 'redo', 'ra', { id: 'a2', summary: 'Cambio a' });
    expect(unsettleStep(s2, 'redo', { id: 'ra', summary: 'Cambio a' }, 'a2')).toEqual(s1);
  });

  it('unsettleStep: si la reversión ya no está arriba, solo la saca', () => {
    let s = settleStep(recordAll(['a']), 'undo', 'a', { id: 'ra', summary: 'Cambio a' });
    s = recordAction(s, entry('c'));
    expect(unsettleStep(s, 'undo', entry('a'), 'ra').undo.map((e) => e.id)).toEqual(['c']);
  });

  it('dropEntries saca ids de las dos pilas', () => {
    let s = recordAll(['a', 'b', 'c']);
    s = settleStep(s, 'undo', 'c', { id: 'rc', summary: 'Deshizo c' });
    s = dropEntries(s, ['b', 'rc']);
    expect(s.undo.map((e) => e.id)).toEqual(['a']);
    expect(s.redo).toEqual([]);
  });

  it('dropEntries sin ids presentes devuelve la misma pila', () => {
    const s = recordAll(['a']);
    expect(dropEntries(s, ['z'])).toBe(s);
  });
});
