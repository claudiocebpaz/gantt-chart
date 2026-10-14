// Contrato de la Lista (`ListView`) sobre SVAR Grid 2.7.6 en modo árbol: filas del dominio, edición inline que pasa
// por /core (update-cell → update-task), fin inclusivo, rechazos que dejan la celda como estaba, reflejo de cambios
// de otros, selección y doble clic hacia el detalle.
import { act, render, waitFor } from '@testing-library/react';
import type { IApi as GridApi } from '@svar-ui/react-grid';
import { describe, expect, it, vi } from 'vitest';
import type { Task } from '@core/domain';
import { ListView, type ListViewProps } from '@/gantt';
import type { ListRow } from '@/gantt/ListView';
import { toSvarDate } from '@/gantt/mapping';
import { AppProviders } from '@/ui';
import { notificationTexts, openProject, settle, standardProject, USER, type Harness } from './harness';

interface MountedList extends Harness {
  api: GridApi;
  update(props: Partial<ListViewProps>): void;
}

async function mountList(props: Partial<ListViewProps> = {}, tasks?: Task[]): Promise<MountedList> {
  const project = standardProject();
  const h = await openProject(tasks ?? project.tasks, project.links);
  const apis: (GridApi | null)[] = [];
  const view = (p: Partial<ListViewProps>) => (
    <AppProviders forceTheme="light">
      <div style={{ height: 600, width: 1200 }}>
        <ListView store={h.store} onApi={(api) => apis.push(api)} {...props} {...p} />
      </div>
    </AppProviders>
  );
  const utils = render(view({}));
  await waitFor(() => expect(apis.at(-1)).toBeTruthy());
  await settle();
  return {
    ...h,
    get api() {
      return apis.at(-1)!;
    },
    update: (p) => utils.rerender(view(p)),
  };
}

function row(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`.list-host .wx-row[data-id=":${id}"]`);
  if (!el) throw new Error(`No hay fila para ${id}`);
  return el;
}

function cell(id: string, column: string): HTMLElement {
  const el = row(id).querySelector<HTMLElement>(`[data-col-id=":${column}"]`);
  if (!el) throw new Error(`No hay celda ${column} en ${id}`);
  return el;
}

async function editCell(m: MountedList, id: string, column: string, value: unknown): Promise<void> {
  await act(async () => {
    await m.api.exec('update-cell', { id, column, value: value as string });
  });
  await settle();
}

const task = (m: MountedList, id: string) => m.store.getState().state.tasks.get(id)!;

describe('filas', () => {
  it('árbol con la jerarquía del Gantt, fin inclusivo, duración y tipo', async () => {
    await mountList();
    expect(row('F').classList).toContain('list-row--summary');
    expect(row('A').getAttribute('aria-level') ?? '').not.toBe('');
    // A: del 1 al 4 exclusivo → "1 sep" a "3 sep", 3 días.
    expect(cell('A', 'start').textContent).toBe('1 sep');
    expect(cell('A', 'end').textContent).toBe('3 sep');
    expect(cell('A', 'duration').textContent).toBe('3 d');
    expect(cell('M', 'end').textContent).toBe('11 sep');
    expect(cell('M', 'duration').textContent).toBe('—');
    expect(cell('M', 'type').textContent).toBe('Hito');
    expect(cell('B', 'predecessors').textContent).toBe('Diseño');
    expect(cell('A', 'assignee').textContent).toBe('Sin asignar');
  });
});

describe('edición inline: update-cell → /core', () => {
  it('nombre', async () => {
    const m = await mountList();
    await editCell(m, 'D', 'text', 'Soporte post lanzamiento');
    expect(task(m, 'D').text).toBe('Soporte post lanzamiento');
    expect(cell('D', 'text').textContent).toContain('Soporte post lanzamiento');
    expect(m.transport.commits).toHaveLength(1);
  });

  it('inicio: mueve la tarea conservando la duración (y la cascada la decide /core)', async () => {
    const m = await mountList();
    await editCell(m, 'B', 'start', toSvarDate('2026-09-07'));
    expect(task(m, 'B')).toMatchObject({ start: '2026-09-07', end: '2026-09-11' });
    // C dependía de B: /core la empujó.
    expect(task(m, 'C')).toMatchObject({ start: '2026-09-11', end: '2026-09-13' });
    expect(cell('C', 'start').textContent).toBe('11 sep');
  });

  it('fin: el día que elige el usuario es el último (inclusivo → exclusivo)', async () => {
    const m = await mountList();
    await editCell(m, 'D', 'end', toSvarDate('2026-09-17'));
    expect(task(m, 'D')).toMatchObject({ start: '2026-09-14', end: '2026-09-18' });
    expect(cell('D', 'end').textContent).toBe('17 sep');
    expect(cell('D', 'duration').textContent).toBe('4 d');
  });

  it('responsable y avance', async () => {
    const m = await mountList();
    await editCell(m, 'D', 'assignee', USER);
    expect(task(m, 'D').assignee).toBe(USER);
    expect(cell('D', 'assignee').querySelector('.list-person__name')?.textContent).toBe('Usuaria');
    await editCell(m, 'D', 'assignee', '');
    expect(task(m, 'D').assignee).toBeNull();

    await editCell(m, 'D', 'progress', '55');
    expect(task(m, 'D').progress).toBe(55);
    expect(cell('D', 'progress').textContent).toContain('55%');
  });

  it('un rechazo de /core avisa y la celda queda como estaba', async () => {
    const m = await mountList();
    await editCell(m, 'D', 'end', toSvarDate('2026-09-10'));
    expect(task(m, 'D')).toMatchObject({ start: '2026-09-14', end: '2026-09-16' });
    expect(cell('D', 'end').textContent).toBe('15 sep');
    expect(notificationTexts()).toContain('La fecha de fin tiene que ser posterior a la de inicio.');

    await editCell(m, 'D', 'progress', 'mucho');
    expect(task(m, 'D').progress).toBe(0);
    expect(cell('D', 'progress').textContent).toContain('0%');
    expect(notificationTexts()).toContain('El avance tiene que estar entre 0 y 100.');

    await editCell(m, 'D', 'text', '   ');
    expect(task(m, 'D').text).toBe('Soporte');
    expect(m.transport.commits).toHaveLength(0);
  });

  it('sin cambios no guarda nada', async () => {
    const m = await mountList();
    await editCell(m, 'D', 'text', 'Soporte');
    await editCell(m, 'D', 'end', toSvarDate('2026-09-15'));
    expect(m.transport.commits).toHaveLength(0);
    expect(notificationTexts()).toEqual([]);
  });

  it('elegir en el calendario o en la lista de personas guarda en el momento', async () => {
    const m = await mountList();
    await act(async () => {
      await m.api.exec('open-editor', { id: 'D', column: 'end' });
    });
    expect(m.api.getState().editor).toMatchObject({ id: 'D', column: 'end' });
    await act(async () => {
      await m.api.exec('editor', { value: toSvarDate('2026-09-18') });
    });
    await settle();
    expect(task(m, 'D').end).toBe('2026-09-19');
    expect(m.api.getState().editor).toBeFalsy();
  });

  it('no se editan: el fin de un hito o de una fase con tareas, ni el avance de una fase; en solo lectura, nada', async () => {
    const onOpenTask = vi.fn();
    const m = await mountList({ onOpenTask });
    for (const [id, column] of [
      ['M', 'end'],
      ['F', 'end'],
      ['F', 'progress'],
      ['A', 'type'],
    ] as const) {
      await act(async () => {
        await m.api.exec('open-editor', { id, column });
      });
      expect(m.api.getState().editor).toBeFalsy();
    }
    // Doble clic en una celda que no se edita abre el detalle.
    expect(onOpenTask.mock.calls.map((c) => c[0])).toEqual(['M', 'F', 'F', 'A']);

    m.update({ onOpenTask, readonly: true });
    await settle();
    await act(async () => {
      await m.api.exec('open-editor', { id: 'D', column: 'text' });
    });
    expect(m.api.getState().editor).toBeFalsy();
    await editCell(m, 'D', 'text', 'No');
    expect(task(m, 'D').text).toBe('Soporte');
  });
});

describe('reflejo y selección', () => {
  it('un cambio de otro usuario (remote) se ve en la fila, sin guardar nada', async () => {
    const m = await mountList();
    const remote = { ...task(m, 'C'), text: 'Pruebas finales', start: '2026-09-09', end: '2026-09-12', version: 2 };
    act(() => {
      m.server.write(remote);
      m.transport.emitTask('update', remote);
    });
    await settle();
    expect(cell('C', 'text').textContent).toContain('Pruebas finales');
    expect(cell('C', 'end').textContent).toBe('11 sep');
    expect(m.transport.commits).toHaveLength(0);
  });

  it('un cambio despachado afuera (toolbar, drawer) se ve, y una fase cerrada sigue cerrada', async () => {
    const m = await mountList();
    await act(async () => {
      await m.api.exec('close-row', { id: 'F' });
    });
    expect(document.querySelector('.list-host .wx-row[data-id=":A"]')).toBeNull();
    act(() => {
      m.store.getState().dispatch({ type: 'update-task', id: 'D', fields: { text: 'Desde el drawer' } });
    });
    await settle();
    expect(cell('D', 'text').textContent).toContain('Desde el drawer');
    expect(document.querySelector('.list-host .wx-row[data-id=":A"]')).toBeNull();
    expect((m.api.getRow('F') as ListRow).open).toBe(false);
  });

  it('seleccionar una fila avisa a la pantalla; la selección de afuera se aplica', async () => {
    const onSelectTask = vi.fn();
    const m = await mountList({ onSelectTask, selectedTaskId: 'C' });
    expect(m.api.getState().selectedRows).toEqual(['C']);
    expect(onSelectTask).not.toHaveBeenCalled();

    await act(async () => {
      await m.api.exec('select-row', { id: 'D' });
    });
    expect(onSelectTask).toHaveBeenLastCalledWith('D');

    m.update({ onSelectTask, selectedTaskId: 'B' });
    await settle();
    expect(m.api.getState().selectedRows).toEqual(['B']);
  });
});
