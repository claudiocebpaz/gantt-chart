import { describe, expect, it } from 'vitest';
import { countTasksByAssignee } from '@core/domain';
import { milestone, summary, task } from './helpers';

const MEMBERS = new Set(['ana', 'beto']);

describe('countTasksByAssignee', () => {
  it('cuenta tareas e hitos por responsable', () => {
    const counts = countTasksByAssignee(
      [
        task('A', '2026-09-01', '2026-09-03', { assignee: 'ana' }),
        task('B', '2026-09-01', '2026-09-03', { assignee: 'ana', progress: 100 }),
        milestone('M', '2026-09-05', { assignee: 'ana' }),
        task('C', '2026-09-01', '2026-09-03', { assignee: 'beto' }),
      ],
      MEMBERS,
    );
    expect(counts.byAssignee.get('ana')).toBe(3);
    expect(counts.byAssignee.get('beto')).toBe(1);
    expect(counts.unassigned).toBe(0);
  });

  it('las fases no cuentan, aunque tengan responsable', () => {
    const counts = countTasksByAssignee(
      [summary('F', '2026-09-01', '2026-09-10', { assignee: 'ana' }), task('A', '2026-09-01', '2026-09-03', { parent: 'F' })],
      MEMBERS,
    );
    expect(counts.byAssignee.has('ana')).toBe(false);
    expect(counts.unassigned).toBe(1);
  });

  it('las borradas no cuentan', () => {
    const counts = countTasksByAssignee(
      [
        task('A', '2026-09-01', '2026-09-03', { assignee: 'ana', deleted: true }),
        task('B', '2026-09-01', '2026-09-03', { deleted: true }),
      ],
      MEMBERS,
    );
    expect(counts.byAssignee.size).toBe(0);
    expect(counts.unassigned).toBe(0);
  });

  it('sin responsable, o con uno que ya no es miembro, cuenta como sin responsable', () => {
    const counts = countTasksByAssignee(
      [
        task('A', '2026-09-01', '2026-09-03'),
        milestone('M', '2026-09-05'),
        task('B', '2026-09-01', '2026-09-03', { assignee: 'ex-miembro' }),
      ],
      MEMBERS,
    );
    expect(counts.byAssignee.has('ex-miembro')).toBe(false);
    expect(counts.unassigned).toBe(3);
  });

  it('un miembro sin tareas no aparece', () => {
    const counts = countTasksByAssignee([task('A', '2026-09-01', '2026-09-03', { assignee: 'ana' })], MEMBERS);
    expect(counts.byAssignee.has('beto')).toBe(false);
  });

  it('acepta cualquier iterable (por ejemplo, los valores del estado)', () => {
    const tasks = new Map([['A', task('A', '2026-09-01', '2026-09-03', { assignee: 'beto' })]]);
    expect(countTasksByAssignee(tasks.values(), MEMBERS).byAssignee.get('beto')).toBe(1);
  });
});
