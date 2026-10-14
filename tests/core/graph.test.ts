import { describe, expect, it } from 'vitest';
import { buildGraph, summarySpan, topologicalOrder, wouldCreateCycle } from '@core/domain';
import { link, state, summary, task } from './helpers';

function sample() {
  return state(
    [
      task('B', '2026-03-02', '2026-03-03', { sort: 2 }),
      task('A', '2026-03-02', '2026-03-03', { sort: 2 }),
      summary('S', '2026-03-02', '2026-03-09', { sort: 1 }),
      task('C2', '2026-03-05', '2026-03-09', { parent: 'S', sort: 2 }),
      summary('S1', '2026-03-02', '2026-03-05', { parent: 'S', sort: 1 }),
      task('C1', '2026-03-02', '2026-03-05', { parent: 'S1' }),
      task('Del', '2026-03-02', '2026-03-03', { deleted: true }),
      task('Orphan', '2026-03-02', '2026-03-03', { parent: 'Del', sort: 3 }),
    ],
    [
      link('A', 'B'),
      link('A', 'C1'),
      link('A', 'Del'),
      link('B', 'C2', { deleted: true }),
    ],
  );
}

describe('buildGraph', () => {
  it('hijas activas ordenadas por sort y después por id; huérfanas en la raíz', () => {
    const g = buildGraph(sample());
    expect(g.children(null).map((t) => t.id)).toEqual(['S', 'A', 'B', 'Orphan']);
    expect(g.children('S').map((t) => t.id)).toEqual(['S1', 'C2']);
    expect(g.children('C1')).toEqual([]);
    expect(g.children('nope')).toEqual([]);
  });

  it('task / isActive / isContainer', () => {
    const g = buildGraph(sample());
    expect(g.task('A')?.id).toBe('A');
    expect(g.task('Del')).toBeUndefined();
    expect(g.task('nope')).toBeUndefined();
    expect(g.isActive('A')).toBe(true);
    expect(g.isActive('Del')).toBe(false);
    expect(g.isActive('nope')).toBe(false);
    expect(g.isContainer('S')).toBe(true);
    expect(g.isContainer('S1')).toBe(true);
    expect(g.isContainer('A')).toBe(false);
  });

  it('ancestros (del más cercano a la raíz) y descendientes activos', () => {
    const g = buildGraph(sample());
    expect(g.ancestors('C1')).toEqual(['S1', 'S']);
    expect(g.ancestors('S')).toEqual([]);
    expect(g.ancestors('Orphan')).toEqual([]);
    expect(g.descendants('S')).toEqual(['S1', 'C1', 'C2']);
    expect(g.descendants('A')).toEqual([]);
  });

  it('links entrantes y salientes, sin borrados ni links a tareas borradas', () => {
    const g = buildGraph(sample());
    expect(g.outgoing('A').map((l) => l.id)).toEqual(['A>B', 'A>C1']);
    expect(g.incoming('B').map((l) => l.id)).toEqual(['A>B']);
    expect(g.incoming('C2')).toEqual([]);
    expect(g.incoming('nope')).toEqual([]);
  });
});

describe('topologicalOrder', () => {
  it('padres antes que hijas y predecesoras antes que sucesoras', () => {
    const order = topologicalOrder(sample()) ?? [];
    expect(order).toHaveLength(7);
    expect(order).not.toContain('Del');
    expect(order.indexOf('S')).toBeLessThan(order.indexOf('S1'));
    expect(order.indexOf('S1')).toBeLessThan(order.indexOf('C1'));
    expect(order.indexOf('A')).toBeLessThan(order.indexOf('B'));
    expect(order.indexOf('A')).toBeLessThan(order.indexOf('C1'));
  });

  it('devuelve null si hay un ciclo', () => {
    const s = state(
      [task('A', '2026-03-02', '2026-03-03'), task('B', '2026-03-03', '2026-03-04')],
      [link('A', 'B'), link('B', 'A')],
    );
    expect(topologicalOrder(s)).toBeNull();
  });
});

describe('datos inválidos: jerarquía circular', () => {
  // X dentro de Y e Y dentro de X: no se puede crear con las acciones, pero puede venir de la base.
  const circular = () =>
    state([
      summary('X', '2026-03-02', '2026-03-03', { parent: 'Y' }),
      summary('Y', '2026-03-05', '2026-03-06', { parent: 'X' }),
    ]);

  it('los recorridos terminan', () => {
    const g = buildGraph(circular());
    expect(g.descendants('X')).toEqual(['Y']);
    expect(g.ancestors('X')).toEqual(['Y']);
    expect(summarySpan(circular(), 'X')).toEqual({ start: '2026-03-02', end: '2026-03-03' });
  });

  it('el orden topológico la reporta como ciclo', () => {
    expect(topologicalOrder(circular())).toBeNull();
  });
});

describe('wouldCreateCycle (más casos)', () => {
  it('detecta ciclos que pasan por la jerarquía de fases', () => {
    // C1 está en S1 y C2 en S2. C1 → S2 obliga a C2 a ir después de C1;
    // C2 → S1 obligaría a C1 a ir después de C2.
    const s = state(
      [
        summary('S1', '2026-03-02', '2026-03-03'),
        task('C1', '2026-03-02', '2026-03-03', { parent: 'S1' }),
        summary('S2', '2026-03-03', '2026-03-04'),
        task('C2', '2026-03-03', '2026-03-04', { parent: 'S2' }),
      ],
      [link('C1', 'S2')],
    );
    expect(wouldCreateCycle(s, 'C2', 'S1')).toMatchObject({ code: 'cycle' });
    expect(wouldCreateCycle(s, 'S2', 'C1')).toMatchObject({ code: 'cycle' });
    expect(wouldCreateCycle(s, 'C1', 'C2')).toBeNull();
  });

  it('tareas inexistentes o borradas', () => {
    const s = sample();
    expect(wouldCreateCycle(s, 'A', 'nope')).toMatchObject({ code: 'not-found' });
    expect(wouldCreateCycle(s, 'Del', 'A')).toMatchObject({ code: 'not-found' });
  });

  it('los mensajes mencionan las tareas', () => {
    const s = state(
      [task('A', '2026-03-02', '2026-03-03', { text: 'Diseño' }), task('B', '2026-03-03', '2026-03-04', { text: 'Build' })],
      [link('A', 'B')],
    );
    expect(wouldCreateCycle(s, 'B', 'A')?.message).toContain("'Diseño'");
  });
});

describe('summarySpan', () => {
  it('min/max de las hijas activas, recursivo', () => {
    const s = state([
      summary('R', '2000-01-01', '2000-01-02'),
      summary('S', '2000-01-01', '2000-01-02', { parent: 'R' }),
      task('C1', '2026-03-04', '2026-03-06', { parent: 'S' }),
      task('C2', '2026-03-02', '2026-03-03', { parent: 'R' }),
      task('C3', '2026-01-01', '2026-12-31', { parent: 'S', deleted: true }),
    ]);
    expect(summarySpan(s, 'R')).toEqual({ start: '2026-03-02', end: '2026-03-06' });
    expect(summarySpan(s, 'S')).toEqual({ start: '2026-03-04', end: '2026-03-06' });
  });

  it('null si no es una fase con hijas activas', () => {
    const s = state([summary('S', '2026-03-02', '2026-03-03'), task('A', '2026-03-02', '2026-03-03')]);
    expect(summarySpan(s, 'S')).toBeNull();
    expect(summarySpan(s, 'A')).toBeNull();
    expect(summarySpan(s, 'nope')).toBeNull();
  });
});
