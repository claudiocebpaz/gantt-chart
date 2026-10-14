// Contrato de los métodos de la api de SVAR que usa el adapter (exec, intercept, on, detach, getState, getTask,
// locateTask), de las marcas que dejan pasar sin persistir (`__fromCore`, `eventSource`) y de los puntos de
// extensión para la Fase 5b (template de barra, columnas, escalas, fondo de días, menú contextual, scroll).
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DateOnly } from '@core/domain';
import { GanttView, type GanttBarProps, type GanttCellProps, type GanttColumn, type GanttViewHandle } from '@/gantt';
import { fromSvarDate, toSvarDate } from '@/gantt/mapping';
import { setThemePreference } from '@/ui/theme';
import { AppProviders } from '@/ui';
import { bar, expectInSync, mountGantt, openProject, settle, standardProject, svarDates } from './harness';

async function standard(props: Parameters<typeof mountGantt>[1] = {}) {
  const { tasks, links } = standardProject();
  const h = await openProject(tasks, links);
  const g = await mountGantt(h.store, props);
  return { ...h, g };
}

describe('api de SVAR', () => {
  it('exec es asíncrono: devuelve una Promise con el evento, pero el árbol cambia en el momento', async () => {
    const { g } = await standard();
    let result: unknown;
    await act(async () => {
      const promise = g.api.exec('update-task', { id: 'D', task: { text: 'Ya' }, __fromCore: true });
      expect(promise).toBeInstanceOf(Promise);
      expect(g.api.getTask('D').text).toBe('Ya');
      result = await promise;
    });
    expect(result).toMatchObject({ id: 'D' });
  });

  it('intercept: el último registrado corre primero; false (o una Promise de false) corta la cadena', async () => {
    const { g, transport } = await standard();
    const order: string[] = [];
    const after = vi.fn();
    g.api.on('update-task', after);
    g.api.intercept('update-task', () => {
      order.push('primero registrado');
      return true;
    });
    g.api.intercept('update-task', () => {
      order.push('último registrado');
      return false;
    });

    await act(async () => {
      await g.api.exec('update-task', { id: 'D', task: { text: 'No pasa' }, __fromCore: true });
    });
    expect(order).toEqual(['último registrado']);
    expect(g.api.getTask('D').text).toBe('Soporte');
    expect(after).not.toHaveBeenCalled();

    g.api.intercept('select-task', () => Promise.resolve(false));
    await act(async () => {
      await g.api.exec('select-task', { id: 'D' });
    });
    expect(g.api.getState().selected).toEqual([]);
    expect(transport.commits).toHaveLength(0);
  });

  it('on corre después de que SVAR aplicó la acción', async () => {
    const { g } = await standard();
    let seen = '';
    g.api.on('update-task', (ev) => {
      seen = String(g.api.getTask(ev.id).text);
    });

    await act(async () => {
      await g.api.exec('update-task', { id: 'D', task: { text: 'Aplicado' }, __fromCore: true });
    });

    expect(seen).toBe('Aplicado');
  });

  it('detach quita todo lo registrado con un tag; al desmontar, el adapter suelta sus handlers', async () => {
    const { g, transport } = await standard();
    const tag = Symbol('test');
    const spy = vi.fn(() => true);
    g.api.intercept('update-task', spy, { tag });
    g.api.on('update-task', spy, { tag });
    g.api.detach(tag);
    await act(async () => {
      await g.api.exec('update-task', { id: 'D', task: { text: 'X' }, __fromCore: true });
    });
    expect(spy).not.toHaveBeenCalled();

    const old = g.api;
    g.unmount();
    expect(g.apis.at(-1)).toBeNull();
    await act(async () => {
      await old.exec('update-task', { id: 'D', task: { text: 'Sin adapter' } });
    });
    expect(transport.commits).toHaveLength(0);
  });

  it('getState y getTask: árbol (byId, data), links, selección; getTask de un id desconocido es undefined', async () => {
    const { g } = await standard();
    const state = g.api.getState();
    expect(state.tasks.byId('F').data?.map((t) => t.id)).toEqual(['A', 'B']);
    expect(state.tasks.byId(0).data?.map((t) => t.id)).toEqual(['F', 'C', 'M', 'D']);
    expect(state.links.byId('A>B')).toMatchObject({ source: 'A', target: 'B', type: 'e2s' });
    expect(state.selected).toEqual([]);
    expect(g.api.getTask('A').parent).toBe('F');
    expect(g.api.getTask('nada')).toBeUndefined();
  });

  it('lo que trae __fromCore pasa directo a SVAR sin persistir', async () => {
    const { g, store, transport } = await standard();

    await act(async () => {
      await g.api.exec('update-task', {
        id: 'D',
        task: { start: toSvarDate('2026-09-20'), end: toSvarDate('2026-09-22') },
        __fromCore: true,
      });
    });
    await settle();

    expect(svarDates(g.api, 'D')).toEqual({ start: '2026-09-20', end: '2026-09-22' });
    expect(store.getState().state.tasks.get('D')?.start).toBe('2026-09-14');
    expect(transport.commits).toHaveLength(0);
  });

  it('los update-task internos de SVAR (eventSource) pasan sin persistir', async () => {
    const { g, transport } = await standard();
    const internal = vi.fn();
    g.api.on('update-task', (ev: { eventSource?: string }) => {
      if (ev.eventSource) internal(ev.eventSource);
    });

    // Al agregar una hija, SVAR deriva la fase con un update-task interno (eventSource: 'add-task').
    await act(async () => {
      await g.api.exec('add-task', {
        task: { id: 'Z', text: 'Z', start: toSvarDate('2026-09-07'), end: toSvarDate('2026-09-12'), parent: 'F' },
        target: 'F',
        mode: 'child',
        select: false,
        __fromCore: true,
      });
    });
    await settle();

    expect(internal).toHaveBeenCalledWith('add-task');
    expect(fromSvarDate(g.api.getTask('F').end as Date)).toBe('2026-09-12');
    expect(transport.commits).toHaveLength(0);
  });
});

describe('puntos de extensión (Fase 5b)', () => {
  it('taskTemplate recibe la tarea en términos del dominio y el ancho de la barra', async () => {
    const seen: GanttBarProps[] = [];
    function Bar(props: GanttBarProps) {
      seen.push(props);
      return <span className="test-bar">{props.task.text}</span>;
    }
    await standard({ taskTemplate: Bar });

    expect(bar('A').querySelector('.test-bar')?.textContent).toBe('Diseño');
    const a = seen.findLast((p) => p.task.id === 'A');
    expect(a?.task).toEqual({
      id: 'A',
      text: 'Diseño',
      type: 'task',
      start: '2026-09-01',
      end: '2026-09-04',
      progress: 0,
      assignee: null,
      parent: 'F',
    });
    expect(a?.width).toBe(120);
    expect(seen.findLast((p) => p.task.id === 'M')?.task.end).toBe('2026-09-11');
  });

  it('columnas con texto o componente propios, en términos del dominio', async () => {
    function Owner({ task }: GanttCellProps) {
      return <span className="test-owner">{task.assignee ?? 'sin responsable'}</span>;
    }
    const columns: GanttColumn[] = [
      { id: 'text', header: 'Nombre', flexgrow: 1 },
      { id: 'end', header: 'Fin', width: 90, text: (t) => `fin ${t.end}` },
      { id: 'owner', header: 'Responsable', width: 120, cell: Owner },
    ];
    await standard({ columns });

    expect(document.body.textContent).toContain('fin 2026-09-04');
    expect(document.querySelectorAll('.test-owner').length).toBeGreaterThan(0);
    expect(document.querySelector('.test-owner')?.textContent).toBe('sin responsable');
  });

  // Las escalas por defecto son las de la 5b (zoom.test.tsx las cubre en detalle): acá, que una escala con formato
  // función recibe el inicio de la celda y el de la siguiente (la semana va de lunes a domingo).
  it('escalas por zoom: la semana muestra el rango de días (lunes a domingo)', async () => {
    await standard({ zoom: 'week' });
    const cells = [...document.querySelectorAll('.wx-scale .wx-cell')].map((c) => c.textContent?.trim());
    // Con el año si el proyecto no es del año en curso.
    expect(cells.some((c) => /^31 ago – 6 sep( 2026)?$/.test(c ?? ''))).toBe(true);
    expect(cells.some((c) => /^7–13 sep( 2026)?$/.test(c ?? ''))).toBe(true);
  });

  it('highlightDay pone una clase en los días que pide', async () => {
    const highlight = (date: DateOnly) => (date === '2026-09-06' ? 'test-dia' : '');
    await standard({ highlightDay: highlight });
    await waitFor(() => expect(document.querySelector('.test-dia')).not.toBeNull());
  });

  it('onContextMenu: sobre una barra trae la tarea (y la selecciona); sobre el vacío, null', async () => {
    const onContextMenu = vi.fn();
    const onSelectTask = vi.fn();
    await standard({ onContextMenu, onSelectTask });

    const target = bar('C');
    const rect = target.getBoundingClientRect();
    act(() => {
      fireEvent.contextMenu(target, { clientX: rect.left + 5, clientY: rect.top + 5 });
    });
    await settle();
    expect(onContextMenu).toHaveBeenLastCalledWith(expect.objectContaining({ taskId: 'C', x: rect.left + 5 }));
    expect(onSelectTask).toHaveBeenLastCalledWith('C');

    const surface = document.querySelector<HTMLElement>('.gantt-surface')!;
    act(() => {
      fireEvent.contextMenu(surface, { clientX: 5, clientY: 5 });
    });
    expect(onContextMenu).toHaveBeenLastCalledWith(expect.objectContaining({ taskId: null }));
  });

  it('el handle lleva el timeline a una fecha', async () => {
    const { tasks, links } = standardProject();
    const h = await openProject(tasks, links);
    const handle = createRef<GanttViewHandle>();
    const g = await mountGantt(h.store, { ref: handle });
    expect(g.api.getState().scrollLeft).toBe(0);

    act(() => {
      handle.current?.scrollToDate('2026-09-14');
    });
    await settle();

    expect(g.api.getState().scrollLeft).toBeGreaterThan(0);
  });
});

describe('montaje', () => {
  it('cambiar de tema re-monta el Gantt con el estado actual del store', async () => {
    const { g, store } = await standard();
    const first = g.api;
    // Un cambio posterior al snapshot inicial.
    store.getState().dispatch({ type: 'update-task', id: 'D', fields: { text: 'Cambiado' } });
    await settle();

    act(() => {
      setThemePreference('dark');
    });
    await waitFor(() => expect(g.apis.at(-1)).not.toBe(first));
    await settle();

    expect(document.querySelector('.gantt-host .wx-willow-dark-theme')).not.toBeNull();
    expect(g.api.getTask('D').text).toBe('Cambiado');
    expectInSync(g.api, store);
    act(() => {
      setThemePreference('system');
    });
  });

  it('en StrictMode (doble efecto) los handlers quedan registrados una vez y funcionan', async () => {
    const { tasks, links } = standardProject();
    const h = await openProject(tasks, links);
    const { StrictMode } = await import('react');
    let api: Parameters<NonNullable<Parameters<typeof GanttView>[0]['onApi']>>[0] = null;
    render(
      <StrictMode>
        <AppProviders forceTheme="light">
          <div style={{ height: 600, width: 1200 }}>
            <GanttView zoom="day" store={h.store} onApi={(a) => (api = a ?? api)} />
          </div>
        </AppProviders>
      </StrictMode>,
    );
    await waitFor(() => expect(api).not.toBeNull());
    await settle();
    const dispatch = vi.spyOn(h.store.getState(), 'dispatch');

    await act(async () => {
      await api!.exec('update-task', { id: 'D', task: { text: 'Una vez' } });
    });
    await settle();

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(h.transport.commits).toHaveLength(1);
  });

  it('no pide nada a cdn.svar.dev', async () => {
    await standard();
    expect(document.querySelector('link[href*="cdn.svar.dev"]')).toBeNull();
    const cdn = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((url) => url.includes('cdn.svar.dev'));
    expect(cdn).toEqual([]);
  });
});
