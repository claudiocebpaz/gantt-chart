// Menú contextual de tareas (docs/ui-ux.md §7.4) sobre el Gantt real: qué ofrece según la tarea y que cada acción
// despache lo correcto al store (/core decide). Lo arma `ContextMenu` de /src/ui a partir de `onContextMenu`.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { taskMenuItems } from '@/gantt';
import { bar, expectInSync, mountGantt, openProject, settle, standardProject } from './harness';

async function standard(props: Parameters<typeof mountGantt>[1] = {}) {
  const { tasks, links } = standardProject();
  const h = await openProject(tasks, links);
  const g = await mountGantt(h.store, props);
  return { ...h, g };
}

/** Clic derecho sobre la barra de una tarea (o en el vacío del timeline si `id` es null). */
async function openMenu(id: string | null): Promise<HTMLElement> {
  const target = id ? bar(id) : document.querySelector<HTMLElement>('.wx-area')!;
  const rect = target.getBoundingClientRect();
  const x = id ? rect.left + 4 : rect.right - 20;
  const y = id ? rect.top + 4 : rect.bottom - 20;
  act(() => {
    fireEvent.contextMenu(target, { clientX: x, clientY: y });
  });
  return waitFor(() => screen.getByRole('menu', { name: 'Acciones de la tarea' }));
}

function labels(menu: HTMLElement): string[] {
  return [...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.querySelector('.wx-value')?.textContent?.trim() ?? el.textContent?.trim() ?? '');
}

async function choose(name: string): Promise<void> {
  const item = await waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) => el.textContent?.includes(name));
    expect(found).toBeTruthy();
    return found!;
  });
  act(() => {
    fireEvent.click(item);
  });
  await settle();
}

describe('qué ofrece el menú', () => {
  it('tarea dentro de una fase; fase; hito; vacío; solo lectura', async () => {
    const { store } = await standard();
    const state = store.getState().state;
    const ids = (entries: ReturnType<typeof taskMenuItems>) => entries.flatMap((e) => ('id' in e ? [e.id] : []));

    expect(ids(taskMenuItems(state, { taskId: 'B' }, false))).toEqual(['open', 'add-below', 'outdent', 'to-milestone', 'to-summary', 'delete']);
    expect(ids(taskMenuItems(state, { taskId: 'F' }, false))).toEqual(['open', 'add-below', 'add-inside', 'delete']);
    // C está debajo de la fase F: se puede meter en ella.
    expect(taskMenuItems(state, { taskId: 'C' }, false)).toContainEqual(expect.objectContaining({ id: 'indent', label: 'Meter en «Fase»' }));
    expect(ids(taskMenuItems(state, { taskId: 'M' }, false))).toEqual(['open', 'add-below', 'to-task', 'delete']);
    expect(ids(taskMenuItems(state, { taskId: null }, false))).toEqual(['new-task', 'new-summary', 'new-milestone']);
    expect(ids(taskMenuItems(state, { taskId: 'B' }, true))).toEqual(['open']);
    expect(taskMenuItems(state, { taskId: null }, true)).toEqual([]);
  });

  it('clic derecho en una barra abre el menú de esa tarea (y la selecciona)', async () => {
    const onSelectTask = vi.fn();
    await standard({ onSelectTask });
    const menu = await openMenu('B');
    expect(onSelectTask).toHaveBeenLastCalledWith('B');
    expect(labels(menu)).toEqual(['Abrir detalle', 'Nueva tarea debajo', 'Quitar de la fase', 'Convertir en hito', 'Convertir en fase', 'Eliminar']);
  });
});

describe('cada acción despacha lo correcto', () => {
  it('Abrir detalle → onOpenTask', async () => {
    const onOpenTask = vi.fn();
    const { transport } = await standard({ onOpenTask });
    await openMenu('C');
    await choose('Abrir detalle');
    expect(onOpenTask).toHaveBeenCalledWith('C');
    expect(transport.commits).toHaveLength(0);
  });

  it('Nueva tarea debajo: misma fase, justo debajo, desde el día después del fin; se selecciona y se abre', async () => {
    const onSelectTask = vi.fn();
    const onOpenTask = vi.fn();
    const { store, g } = await standard({ onSelectTask, onOpenTask });
    await openMenu('A');
    await choose('Nueva tarea debajo');

    const created = [...store.getState().state.tasks.values()].find((t) => t.text === 'Nueva tarea')!;
    expect(created).toMatchObject({ parent: 'F', type: 'task', start: '2026-09-04' });
    const siblings = [...store.getState().state.tasks.values()].filter((t) => t.parent === 'F').sort((a, b) => a.sort - b.sort);
    expect(siblings.map((t) => t.id)).toEqual(['A', created.id, 'B']);
    expect(onSelectTask).toHaveBeenLastCalledWith(created.id);
    expect(onOpenTask).toHaveBeenLastCalledWith(created.id);
    expectInSync(g.api, store);
  });

  it('Nueva tarea dentro de una fase: al final, desde el inicio de la fase', async () => {
    const { store, g } = await standard();
    await openMenu('F');
    await choose('Nueva tarea dentro');
    const created = [...store.getState().state.tasks.values()].find((t) => t.text === 'Nueva tarea')!;
    expect(created).toMatchObject({ parent: 'F', start: '2026-09-01' });
    expect(created.sort).toBeGreaterThan(store.getState().state.tasks.get('B')!.sort);
    expectInSync(g.api, store);
  });

  it('Meter en la fase de arriba y Quitar de la fase', async () => {
    const { store, g } = await standard();
    await openMenu('C');
    await choose('Meter en «Fase»');
    expect(store.getState().state.tasks.get('C')?.parent).toBe('F');
    expectInSync(g.api, store);

    await openMenu('A');
    await choose('Quitar de la fase');
    const a = store.getState().state.tasks.get('A')!;
    expect(a.parent).toBeNull();
    // Queda justo debajo de la fase.
    const roots = [...store.getState().state.tasks.values()].filter((t) => t.parent === null).sort((x, y) => x.sort - y.sort);
    expect(roots.map((t) => t.id).slice(0, 2)).toEqual(['F', 'A']);
    expectInSync(g.api, store);
  });

  it('Convertir en hito y en tarea (las fechas las ajusta /core)', async () => {
    const { store, g } = await standard();
    await openMenu('D');
    await choose('Convertir en hito');
    expect(store.getState().state.tasks.get('D')).toMatchObject({ type: 'milestone', start: '2026-09-14', end: '2026-09-14' });
    await openMenu('D');
    await choose('Convertir en tarea');
    expect(store.getState().state.tasks.get('D')).toMatchObject({ type: 'task', start: '2026-09-14', end: '2026-09-15' });
    expectInSync(g.api, store);
  });

  it('Eliminar una tarea sin hijas: directo; una fase con tareas: pide confirmación', async () => {
    const { store, g } = await standard();
    await openMenu('D');
    await choose('Eliminar');
    expect(store.getState().state.tasks.get('D')?.deleted).toBe(true);

    await openMenu('F');
    await choose('Eliminar');
    const dialog = await waitFor(() => screen.getByRole('dialog'));
    expect(dialog.textContent).toContain('¿Eliminar «Fase» y sus 2 tareas?');
    expect(store.getState().state.tasks.get('F')?.deleted).toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
      await Promise.resolve();
    });
    await settle();
    expect(['F', 'A', 'B'].map((id) => store.getState().state.tasks.get(id)?.deleted)).toEqual([true, true, true]);
    expectInSync(g.api, store);
  });

  it('con onDeleteTask, Eliminar se delega a la pantalla', async () => {
    const onDeleteTask = vi.fn();
    const { store } = await standard({ onDeleteTask });
    await openMenu('F');
    await choose('Eliminar');
    expect(onDeleteTask).toHaveBeenCalledWith('F');
    expect(store.getState().state.tasks.get('F')?.deleted).toBe(false);
  });

  it('en el vacío del timeline: Nueva fase en la raíz, al final', async () => {
    const { store, g } = await standard();
    await openMenu(null);
    await choose('Nueva fase');
    const created = [...store.getState().state.tasks.values()].find((t) => t.text === 'Nueva fase')!;
    expect(created).toMatchObject({ type: 'summary', parent: null });
    expect(created.sort).toBeGreaterThan(store.getState().state.tasks.get('D')!.sort);
    expectInSync(g.api, store);
  });
});
