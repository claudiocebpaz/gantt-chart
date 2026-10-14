// Contrato de la parte visual del Gantt (Fase 5b) contra SVAR 2.8.1: template de barra, columnas con fin inclusivo,
// escalas por zoom, fines de semana y hoy (`highlightDay`), locale en español y los métodos del handle (Hoy,
// expandir / colapsar fases).
import { act, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { addCalendarDays } from '@core/domain';
import type { GanttViewHandle } from '@/gantt';
import { GANTT_TEXTS_ES, GRID_TEXTS_ES } from '@/gantt/locale-es';
import { todayDateOnly } from '@/gantt/mapping';
import { describeBar, labelFitsInside, MIN_INSIDE_WIDTH } from '@/gantt/templates/TaskBar';
import { formatDayLabel, formatWeekRange, highlightDay, pixelsPerDay, ZOOM_LEVELS } from '@/gantt/zoom';
import { bar, milestone, mountGantt, openProject, row, settle, standardProject, summary, task, USER } from './harness';

async function standard(props: Parameters<typeof mountGantt>[1] = {}) {
  const { tasks, links } = standardProject();
  const h = await openProject(
    tasks.map((t) => (t.id === 'A' ? { ...t, assignee: USER, progress: 40 } : t)),
    links,
  );
  const g = await mountGantt(h.store, props);
  return { ...h, g };
}

function scaleTexts(): string[] {
  return [...document.querySelectorAll('.wx-scale .wx-cell')].map((c) => c.textContent?.trim() ?? '');
}

describe('template de barra (TaskBar)', () => {
  it('tarea: nombre adentro, avance y avatar del responsable; el tooltip resume la tarea', async () => {
    await standard();
    const a = bar('A');
    expect(a.querySelector('.gantt-bar--task')).not.toBeNull();
    expect(a.querySelector('.gantt-bar__inside .gantt-bar__name')?.textContent).toBe('Diseño');
    expect(a.querySelector<HTMLElement>('.gantt-bar__progress')?.style.width).toBe('40%');
    expect(a.querySelector('.gantt-bar__inside .gantt-bar__avatar')).not.toBeNull();
    expect(a.querySelector('.gantt-bar')?.getAttribute('title')).toMatch(
      /^Diseño\nTarea · 1–3 sep( 2026)? · 3 días\nResponsable: Usuaria\nAvance: 40%$/,
    );
    // La caja de SVAR queda sin relleno: el color lo pone el template.
    expect(getComputedStyle(a).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(a.querySelector('.gantt-bar__body')!).height).toBe('24px');
  });

  it('una barra corta lleva el nombre afuera, a la derecha', async () => {
    const h = await openProject([task('S', '2026-09-01', '2026-09-02', { text: 'Revisión de contenidos' })]);
    await mountGantt(h.store);
    const s = bar('S');
    expect(s.querySelector('.gantt-bar--label-out')).not.toBeNull();
    expect(s.querySelector('.gantt-bar__inside')).toBeNull();
    expect(s.querySelector('.gantt-bar__outside .gantt-bar__name')?.textContent).toBe('Revisión de contenidos');
    const outside = s.querySelector('.gantt-bar__outside')!.getBoundingClientRect();
    expect(outside.left).toBeGreaterThan(s.getBoundingClientRect().right);
  });

  it('fase: corchete con avance y el nombre afuera; hito: rombo con el nombre a la derecha', async () => {
    await standard();
    const f = bar('F');
    expect(f.querySelector('.gantt-bar--summary .gantt-bar__bracket')).not.toBeNull();
    expect(getComputedStyle(f.querySelector('.gantt-bar__bracket')!).clipPath).toContain('polygon');
    expect(f.querySelector('.gantt-bar__outside')?.textContent).toBe('Fase');
    // El avance de una fase no se arrastra.
    expect(getComputedStyle(f.querySelector('.wx-progress-marker')!).display).toBe('none');

    const m = bar('M');
    expect(m.querySelector('.gantt-bar--milestone .gantt-bar__diamond')).not.toBeNull();
    expect(m.querySelector('.gantt-bar__outside')?.textContent).toBe('Entrega');
    expect(getComputedStyle(m.querySelector(':scope > .wx-content')!).display).toBe('none');
  });

  it('la barra seleccionada lleva el anillo de selección', async () => {
    await standard({ selectedTaskId: 'C' });
    // SVAR no marca la barra seleccionada (solo la fila): el template lo hace con la selección de su estado.
    await waitFor(() => expect(bar('C').querySelector('.gantt-bar--selected')).not.toBeNull());
    expect(bar('D').querySelector('.gantt-bar--selected')).toBeNull();
    expect(getComputedStyle(bar('C').querySelector('.gantt-bar__body')!).boxShadow).not.toBe('none');
    expect(getComputedStyle(bar('D').querySelector('.gantt-bar__body')!).boxShadow).toBe('none');
  });

  it('regla de "entra adentro": ancho mínimo y medida del nombre', () => {
    expect(labelFitsInside('Diseño', MIN_INSIDE_WIDTH - 1, false)).toBe(false);
    expect(labelFitsInside('Diseño', 120, true)).toBe(true);
    expect(labelFitsInside('Un nombre de tarea bastante largo', 120, false)).toBe(false);
    expect(describeBar({ id: 'm', text: 'Entrega', type: 'milestone', start: '2026-09-11', end: '2026-09-11', progress: 0, assignee: null, parent: null }, null, '2026-01-01')).toBe(
      'Entrega\nHito · 11 sep\nResponsable: sin asignar',
    );
  });
});

describe('columnas de la grilla', () => {
  it('Nombre, Responsable (ícono), Inicio y Fin inclusivo', async () => {
    await standard();
    const headers = [...document.querySelectorAll('.wx-table-container .wx-header .wx-cell')].map((c) => c.textContent?.trim());
    expect(headers).toEqual(['Nombre', '', 'Inicio', 'Fin']);
    expect(document.querySelector('.wx-table-container .wx-header [aria-label="Responsable"]')).not.toBeNull();

    // A: 1 al 4 exclusivo → "1 sep" a "3 sep".
    const a = row('A');
    expect(a.textContent).toContain('1 sep');
    expect(a.textContent).toContain('3 sep');
    expect(a.textContent).not.toContain('4 sep');
    expect(a.querySelector('[title="3 de septiembre de 2026"]')).not.toBeNull();
    expect(a.querySelector('.gantt-cell-avatar [aria-label="Usuaria"]')).not.toBeNull();
    // Un hito: inicio y fin el mismo día.
    expect(row('M').querySelectorAll('[title="11 de septiembre de 2026"]')).toHaveLength(2);
  });
});

describe('zoom y escalas', () => {
  it('día: mes y año arriba, día abajo; 40 px por día', async () => {
    const { g } = await standard({ zoom: 'day' });
    const texts = scaleTexts();
    expect(texts).toContain('septiembre 2026');
    expect(texts).toContain('ma 1');
    expect(texts).toContain('do 6');
    expect(g.api.getTask('A').$w).toBe(120);
  });

  it('semana: rango de la semana arriba y la inicial del día abajo; 18 px por día', async () => {
    const { g } = await standard({ zoom: 'week' });
    const texts = scaleTexts();
    expect(texts.some((t) => /^7–13 sep( 2026)?$/.test(t))).toBe(true);
    expect(texts).toContain('L');
    expect(texts).toContain('D');
    expect(g.api.getTask('A').$w).toBe(54);
  });

  it('mes: año arriba y mes abajo', async () => {
    await standard({ zoom: 'month' });
    const texts = scaleTexts();
    expect(texts).toContain('2026');
    expect(texts).toContain('sep');
  });

  it('formatos', () => {
    expect(formatWeekRange('2026-09-28', '2026-10-05', '2026-01-01')).toBe('28 sep – 4 oct');
    expect(formatWeekRange('2027-01-04', '2027-01-11', '2026-10-14')).toBe('4–10 ene 2027');
    expect(formatWeekRange('2026-12-28', '2027-01-04', '2026-10-14')).toBe('28 dic – 3 ene');
    expect(formatDayLabel('2026-10-14', '2026-10-14')).toBe('Hoy');
    expect(formatDayLabel('2026-10-12', '2026-10-14')).toBe('lu 12');
    expect(pixelsPerDay(ZOOM_LEVELS.day)).toBe(40);
    expect(pixelsPerDay(ZOOM_LEVELS.week)).toBe(18);
    expect(pixelsPerDay(ZOOM_LEVELS.month)).toBeCloseTo(120 / 30.44);
  });

  it('fines de semana sombreados con la clase de SVAR, en la escala y en el fondo', async () => {
    await standard({ zoom: 'day' });
    expect(highlightDay('2026-09-05')).toBe('wx-weekend');
    expect(highlightDay('2026-09-07')).toBe('');
    await waitFor(() => expect(document.querySelectorAll('.wx-area .wx-weekend').length).toBeGreaterThan(0));
    const weekendScale = [...document.querySelectorAll('.wx-scale .wx-cell.wx-weekend')].map((c) => c.textContent?.trim());
    expect(weekendScale).toContain('sá 5');
    expect(weekendScale).toContain('do 6');
  });

  it('hoy: línea en el fondo y "Hoy" en la escala (día y semana)', async () => {
    const today = todayDateOnly();
    const h = await openProject([task('T', addCalendarDays(today, -3), addCalendarDays(today, 4), { text: 'Ahora' })]);
    const g = await mountGantt(h.store, { zoom: 'day' });
    await waitFor(() => expect(document.querySelector('.wx-area .gantt-today')).not.toBeNull());
    const line = document.querySelector('.wx-area .gantt-today')!;
    expect(getComputedStyle(line, '::after').width).toBe('2px');
    expect(document.querySelector('.wx-scale .gantt-today')?.textContent).toBe('Hoy');

    // La línea cae en el día de hoy: tres días después del inicio de la barra.
    const barLeft = g.api.getTask('T').$x as number;
    expect(Number.parseFloat((line as HTMLElement).style.left)).toBe(barLeft + 3 * 40);

    g.update({ zoom: 'week' });
    await settle();
    await waitFor(() => expect(document.querySelector('.wx-area .gantt-today')).not.toBeNull());
    expect(document.querySelector('.wx-scale .gantt-scale-current')).not.toBeNull();
  });
});

describe('handle: Hoy, expandir y colapsar', () => {
  it('scrollToToday centra hoy en el timeline', async () => {
    const today = todayDateOnly();
    const h = await openProject([
      task('P', addCalendarDays(today, -120), addCalendarDays(today, -110)),
      task('Q', addCalendarDays(today, 110), addCalendarDays(today, 120)),
    ]);
    const handle = createRef<GanttViewHandle>();
    const g = await mountGantt(h.store, { ref: handle, zoom: 'day' });
    act(() => handle.current?.scrollToToday());
    await settle();
    const chart = document.querySelector<HTMLElement>('.wx-chart')!;
    // Hoy está 120 días después del inicio de P (40 px por día); su centro, en el centro del timeline (±1 día).
    const todayCenter = (g.api.getTask('P').$x as number) + 120 * 40 + 20;
    const center = g.api.getState().scrollLeft + chart.clientWidth / 2;
    expect(g.api.getState().scrollLeft).toBeGreaterThan(0);
    expect(Math.abs(todayCenter - center)).toBeLessThanOrEqual(40);
  });

  it('collapseAll cierra todas las fases y expandAll las abre', async () => {
    const h = await openProject([
      summary('F1', '2026-09-01', '2026-09-10', { sort: 0 }),
      summary('F2', '2026-09-03', '2026-09-10', { parent: 'F1', sort: 0 }),
      task('X', '2026-09-03', '2026-09-10', { parent: 'F2', sort: 0 }),
      milestone('M', '2026-09-12', { sort: 1 }),
    ]);
    const handle = createRef<GanttViewHandle>();
    const g = await mountGantt(h.store, { ref: handle });
    act(() => handle.current?.collapseAll());
    await settle();
    expect(g.api.getTask('F1').open).toBe(false);
    expect(g.api.getTask('F2').open).toBe(false);
    expect(document.querySelector('.wx-bar[data-id=":X"]')).toBeNull();

    act(() => handle.current?.expandAll());
    await settle();
    expect(g.api.getTask('F1').open).toBe(true);
    expect(g.api.getTask('F2').open).toBe(true);
    expect(document.querySelector('.wx-bar[data-id=":X"]')).not.toBeNull();
    expect(h.transport.commits).toHaveLength(0);
  });
});

describe('locale en español', () => {
  // Las claves de los paquetes de locale instalados (dependencias de react-gantt y react-grid).
  const installed = import.meta.glob<{ default: Record<string, Record<string, string>> }>(
    [
      '/node_modules/.pnpm/@svar-ui+gantt-locales@*/node_modules/@svar-ui/gantt-locales/locales/en.js',
      '/node_modules/.pnpm/@svar-ui+grid-locales@*/node_modules/@svar-ui/grid-locales/locales/en.js',
    ],
    { eager: true },
  );

  it('traduce todas las claves de gantt y grid de los paquetes instalados', () => {
    const groups = Object.values(installed).map((m) => m.default);
    expect(groups).toHaveLength(2);
    const gantt = groups.find((g) => 'gantt' in g)!.gantt!;
    const grid = groups.find((g) => 'grid' in g)!.grid!;
    expect(Object.keys(gantt).filter((k) => !(k in GANTT_TEXTS_ES))).toEqual([]);
    expect(Object.keys(grid).filter((k) => !(k in GRID_TEXTS_ES))).toEqual([]);
    // Ninguna quedó en inglés.
    const same = (en: Record<string, string>, es: Record<string, string>) => Object.keys(en).filter((k) => en[k] === es[k] && k !== 'General' && k !== 'Manual');
    expect(same(gantt, GANTT_TEXTS_ES)).toEqual([]);
    expect(same(grid, GRID_TEXTS_ES)).toEqual([]);
  });

  it('el Gantt no muestra textos en inglés', async () => {
    await standard();
    const english = /\b(Task name|Start date|Add task|Duration|New task|Summary task|Milestone|Week|January|September|Mon|Sun)\b/;
    expect(document.querySelector('.gantt-host')?.textContent ?? '').not.toMatch(english);
  });
});
