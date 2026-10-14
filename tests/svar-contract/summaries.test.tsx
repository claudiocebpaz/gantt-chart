// Las fases (summaries): SVAR MIT deriva sus fechas de las hijas (min inicio, max fin) y /core también. El adapter
// nunca le manda fechas a una fase con hijas: en pantalla manda lo que deriva SVAR de las tareas que le dio /core.
// Estos tests verifican que eso coincide con `summarySpan` de /core y con lo guardado, después de cada operación.
import type { IApi } from '@svar-ui/react-gantt';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { summarySpan } from '@core/domain';
import type { ProjectStore } from '@/gantt';
import { projectView } from '@/gantt/bridge';
import {
  dragBar,
  dragRowBelow,
  expectInSync,
  milestone,
  mountGantt,
  openProject,
  settle,
  standardProject,
  storeDates,
  summary,
  svarDates,
  task,
} from './harness';

/** Cada fase con hijas: lo que deriva SVAR = `summarySpan` de /core = lo guardado en el store. */
function expectSpansMatch(api: IApi, store: ProjectStore): void {
  const state = store.getState().state;
  const containers = [...projectView(state).containers];
  expect(containers.length).toBeGreaterThan(0);
  for (const id of containers) {
    const span = summarySpan(state, id);
    expect({ id, ...svarDates(api, id) }).toEqual({ id, ...span });
    expect({ id, ...storeDates(store, id) }).toEqual({ id, ...span });
  }
}

describe('fases: SVAR deriva lo mismo que /core', () => {
  it('al cargar', async () => {
    const { tasks, links } = standardProject();
    const h = await openProject(tasks, links);
    const g = await mountGantt(h.store);
    expectSpansMatch(g.api, h.store);
  });

  it('al cargar fechas de fase inconsistentes, en pantalla manda el min/max de las hijas; el próximo cambio lo guarda', async () => {
    const h = await openProject([
      summary('F', '2026-09-01', '2026-09-30'), // guardado mal: las hijas terminan el 8
      task('A', '2026-09-01', '2026-09-04', { parent: 'F', sort: 0 }),
      task('B', '2026-09-04', '2026-09-08', { parent: 'F', sort: 1 }),
    ]);
    const g = await mountGantt(h.store);
    expect(svarDates(g.api, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-08' });

    await dragBar('B', 40);

    expect(storeDates(h.store, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-09' });
    expectSpansMatch(g.api, h.store);
    expectInSync(g.api, h.store);
  });

  it('al mover una hija hacia afuera del rango (fin y comienzo de la fase)', async () => {
    const { tasks, links } = standardProject();
    const h = await openProject(tasks, links);
    const g = await mountGantt(h.store);

    await dragBar('B', 120);
    expectSpansMatch(g.api, h.store);
    await dragBar('A', -80);
    expectSpansMatch(g.api, h.store);
    expectInSync(g.api, h.store);
  });

  it('fases anidadas', async () => {
    const h = await openProject([
      summary('F1', '2026-09-01', '2026-09-10', { sort: 0 }),
      summary('F2', '2026-09-03', '2026-09-10', { parent: 'F1', sort: 0 }),
      task('X', '2026-09-03', '2026-09-10', { parent: 'F2', sort: 0 }),
      task('Y', '2026-09-01', '2026-09-02', { parent: 'F1', sort: 1 }),
    ]);
    const g = await mountGantt(h.store);
    expectSpansMatch(g.api, h.store);

    await dragBar('X', 160);
    expect(storeDates(h.store, 'F1')).toEqual({ start: '2026-09-01', end: '2026-09-14' });
    expectSpansMatch(g.api, h.store);
    expectInSync(g.api, h.store);
  });

  it('una fase con solo un hito dura 0 días en los dos', async () => {
    const h = await openProject([
      summary('F', '2026-09-06', '2026-09-06', { sort: 0 }),
      milestone('M', '2026-09-06', { parent: 'F', sort: 0 }),
    ]);
    const g = await mountGantt(h.store);
    expectSpansMatch(g.api, h.store);

    await dragBar('M', 40);
    expect(storeDates(h.store, 'F')).toEqual({ start: '2026-09-07', end: '2026-09-07' });
    expectSpansMatch(g.api, h.store);
  });

  it('una fase vacía dentro de otra cuenta con sus propias fechas', async () => {
    const h = await openProject([
      summary('F', '2026-09-01', '2026-09-20', { sort: 0 }),
      task('A', '2026-09-01', '2026-09-04', { parent: 'F', sort: 0 }),
      summary('E', '2026-09-15', '2026-09-20', { parent: 'F', sort: 1 }),
    ]);
    const g = await mountGantt(h.store);
    expectSpansMatch(g.api, h.store);

    await dragBar('A', 40);
    expectSpansMatch(g.api, h.store);
  });

  it('al borrar la última hija, la fase conserva sus fechas en los dos', async () => {
    const h = await openProject([
      summary('F', '2026-09-01', '2026-09-04', { sort: 0 }),
      task('A', '2026-09-01', '2026-09-04', { parent: 'F', sort: 0 }),
    ]);
    const g = await mountGantt(h.store);

    await act(async () => {
      await g.api.exec('delete-task', { id: 'A' });
    });
    await settle();

    expect(storeDates(h.store, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-04' });
    expect(svarDates(g.api, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-04' });
    expectInSync(g.api, h.store);
  });

  it('al sacar una tarea de una fase arrastrando la fila, la fase se achica en los dos', async () => {
    const { tasks, links } = standardProject();
    const h = await openProject(tasks, links.filter((l) => l.id !== 'A>B'));
    const g = await mountGantt(h.store);

    await dragRowBelow('B', 'D');

    expect(h.store.getState().state.tasks.get('B')?.parent).toBeNull();
    expect(storeDates(h.store, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-04' });
    expectSpansMatch(g.api, h.store);
    expectInSync(g.api, h.store);
  });

  it('al agregar una hija desde afuera del Gantt (toolbar), la fase se agranda en los dos', async () => {
    const { tasks, links } = standardProject();
    const h = await openProject(tasks, links);
    const g = await mountGantt(h.store);

    await act(async () => {
      h.store.getState().dispatch({
        type: 'create-task',
        task: { project: 'p1', text: 'Nueva', start: '2026-09-07', end: '2026-09-12', parent: 'F' },
      });
    });
    await settle();

    expect(storeDates(h.store, 'F')).toEqual({ start: '2026-09-01', end: '2026-09-12' });
    expectSpansMatch(g.api, h.store);
    expectInSync(g.api, h.store);
  });
});
