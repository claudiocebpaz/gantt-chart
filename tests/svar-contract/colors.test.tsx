// Colores de las barras (docs/ui-ux.md §7.2 y §7.6): por tipo o por responsable, contra SVAR 2.8.1. El modo va por
// contexto (no cambia el template), así que alternarlo no re-inicializa SVAR. Incluye la leyenda.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Task } from '@core/domain';
import type { UserSummary } from '@core/sync';
import { GanttOwnerLegend } from '@/gantt';
import { barColor, OWNER_COLOR_COUNT, ownerColors } from '@/gantt/colors';
import { AppProviders, PERSON_COLORS } from '@/ui';
import { bar, type Harness, milestone, mountGantt, openProject, row, settle, standardProject, USER } from './harness';

const ANA: UserSummary = { id: USER, name: 'Usuaria', avatarUrl: null, avatarLargeUrl: null };
const BETO: UserSummary = { id: 'u2', name: 'Beto Ruiz', avatarUrl: null, avatarLargeUrl: null };

/**
 * El proyecto estándar con dos miembros: A es de Usuaria, B y el hito M de Beto, C sin asignar (al 60%) y D de
 * alguien que ya no es miembro. La fase F también es de Beto (no cuenta en la leyenda).
 */
async function project(): Promise<Harness> {
  const owners: Record<string, string | null> = { A: USER, B: BETO.id, M: BETO.id, D: 'ex-miembro', F: BETO.id };
  const { tasks, links } = standardProject();
  const h = await openProject(
    tasks.map((t) => ({ ...t, assignee: owners[t.id] ?? null, progress: t.id === 'C' ? 60 : t.progress })),
    links,
  );
  act(() => h.store.setState({ members: [ANA, BETO] }));
  return h;
}

function gb(id: string): HTMLElement {
  const el = bar(id).querySelector<HTMLElement>('.gantt-bar');
  if (!el) throw new Error(`Sin template en ${id}`);
  return el;
}

function background(id: string, part: string): string {
  return getComputedStyle(bar(id).querySelector(part)!).backgroundColor;
}

/** Fondo de las iniciales del avatar dentro de un elemento. */
function initials(el: Element): string {
  return getComputedStyle(el.querySelector('.wx-avatar-item')!).backgroundColor;
}

/** "#2563d9" → "rgb(37, 99, 217)", como lo devuelve getComputedStyle. */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

const [FIRST, SECOND] = PERSON_COLORS.map(rgb);

describe('colores por responsable: reglas', () => {
  it('cada miembro tiene un color por orden, sin repetir hasta pasar la paleta', () => {
    const members = Array.from({ length: OWNER_COLOR_COUNT + 2 }, (_, i) => ({ id: `u${i}` }));
    const colors = ownerColors(members);
    expect(OWNER_COLOR_COUNT).toBe(10);
    expect(new Set(members.slice(0, OWNER_COLOR_COUNT).map((m) => colors.get(m.id))).size).toBe(OWNER_COLOR_COUNT);
    expect(colors.get('u0')).toBe(PERSON_COLORS[0]);
    expect(colors.get('u1')).toBe(PERSON_COLORS[1]);
    expect(colors.get(`u${OWNER_COLOR_COUNT}`)).toBe(PERSON_COLORS[0]);
    // Memoizado por identidad de los miembros (el template lo llama en cada render).
    expect(ownerColors(members)).toBe(colors);
    expect(ownerColors([...members])).not.toBe(colors);
  });

  it('por tipo nada; por responsable el color de la persona, "sin asignar" o fase neutra', () => {
    const colors = ownerColors([{ id: 'ana' }, { id: 'beto' }]);
    expect(barColor('type', { type: 'task', assignee: 'ana' }, colors)).toEqual({ className: '' });
    expect(barColor('owner', { type: 'task', assignee: 'beto' }, colors)).toEqual({
      className: ' gantt-bar--owner',
      color: PERSON_COLORS[1],
    });
    expect(barColor('owner', { type: 'milestone', assignee: 'ana' }, colors).color).toBe(PERSON_COLORS[0]);
    const unassigned = { className: ' gantt-bar--owner gantt-bar--unassigned' };
    expect(barColor('owner', { type: 'task', assignee: null }, colors)).toEqual(unassigned);
    expect(barColor('owner', { type: 'task', assignee: 'ex' }, colors)).toEqual(unassigned);
    expect(barColor('owner', { type: 'summary', assignee: 'ana' }, colors)).toEqual({ className: ' gantt-bar--neutral' });
  });
});

describe('colores por responsable en el Gantt', () => {
  it('por tipo (por defecto) las barras usan los colores de siempre', async () => {
    const h = await project();
    await mountGantt(h.store);
    expect(document.querySelector('.gantt-bar--owner, .gantt-bar--neutral')).toBeNull();
    expect(background('A', '.gantt-bar__body')).toBe('rgb(66, 99, 235)'); // --app-gantt-task
    expect(background('F', '.gantt-bar__bracket')).toBe('rgb(103, 65, 217)'); // --app-gantt-summary
    expect(background('M', '.gantt-bar__diamond')).toBe('rgb(232, 89, 12)'); // --app-gantt-milestone
  });

  it('por responsable: cada persona su color, sin responsable vacía y la fase neutra', async () => {
    const h = await project();
    await mountGantt(h.store, { colorBy: 'owner' });

    expect(gb('C').classList).toContain('gantt-bar--unassigned');
    expect(gb('D').classList).toContain('gantt-bar--unassigned');
    expect(gb('F').classList).toContain('gantt-bar--neutral');

    expect(background('A', '.gantt-bar__body')).toBe(FIRST);
    expect(background('B', '.gantt-bar__body')).toBe(SECOND);
    expect(background('M', '.gantt-bar__diamond')).toBe(SECOND);
    // Las iniciales del avatar, en el color de la persona (en la barra y en la columna Responsable).
    expect(initials(bar('A'))).toBe(FIRST);
    expect(initials(row('B'))).toBe(SECOND);
    expect(background('C', '.gantt-bar__body')).toBe('rgb(227, 231, 237)'); // --app-gantt-owner-none
    expect(getComputedStyle(bar('C').querySelector('.gantt-bar__body')!).outlineStyle).toBe('dashed');
    // El punteado también se ve sobre el avance (un borde encima, no solo el outline que el avance tapa).
    const border = getComputedStyle(bar('C').querySelector('.gantt-bar__body')!, '::before');
    expect(border.borderTopStyle).toBe('dashed');
    expect(Number(border.zIndex)).toBeGreaterThan(0);
    // El hito lleva el avatar de su responsable junto al nombre, en su color.
    expect(initials(bar('M').querySelector('.gantt-bar__outside')!)).toBe(SECOND);
    // La fase es neutra, pero el avatar de su responsable en la grilla va en el color de la persona.
    expect(initials(row('F'))).toBe(SECOND);
    expect(background('F', '.gantt-bar__bracket')).toBe('rgb(107, 116, 134)'); // --app-gantt-phase-neutral
    // El avance es el mismo color, más oscuro.
    expect(background('A', '.gantt-bar__progress')).not.toBe(background('A', '.gantt-bar__body'));
    // La caja de SVAR sigue sin relleno: el color lo pone el template.
    expect(getComputedStyle(bar('A')).backgroundColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('alternar el modo re-dibuja las barras sin re-inicializar SVAR', async () => {
    const h = await project();
    const g = await mountGantt(h.store);
    const first = g.api;

    act(() => g.update({ colorBy: 'owner' }));
    await waitFor(() => expect(background('B', '.gantt-bar__body')).toBe(SECOND));
    act(() => g.update({ colorBy: 'type' }));
    await waitFor(() => expect(background('B', '.gantt-bar__body')).toBe('rgb(66, 99, 235)'));
    expect(gb('B').classList).not.toContain('gantt-bar--owner');

    expect(g.api).toBe(first);
    expect(g.apis.filter(Boolean)).toHaveLength(1);
  });

  it('reasignar una tarea le cambia el color', async () => {
    const h = await project();
    await mountGantt(h.store, { colorBy: 'owner' });
    act(() => {
      h.store.getState().dispatch({ type: 'update-task', id: 'C', fields: { assignee: BETO.id } });
    });
    await settle();
    await waitFor(() => expect(background('C', '.gantt-bar__body')).toBe(SECOND));
    expect(gb('C').classList).not.toContain('gantt-bar--unassigned');
  });
});

describe('leyenda (GanttOwnerLegend)', () => {
  function mountLegend(h: Harness) {
    return render(
      <AppProviders forceTheme="light">
        <GanttOwnerLegend store={h.store} />
      </AppProviders>,
    );
  }

  /** Lo que se lee de cada entrada (sin las iniciales del avatar, que es decorativo). */
  function entries(): string[] {
    const list = screen.getByRole('list', { name: 'Tareas por persona' });
    return within(list)
      .getAllByRole('listitem')
      .map((li) => `${li.querySelector('.gantt-legend__name')?.textContent}${li.querySelector('.gantt-legend__count')?.textContent}`);
  }

  it('cada miembro con su color y su cantidad de tareas (e hitos); la fase no cuenta', async () => {
    const h = await project();
    mountLegend(h);
    // Usuaria: A. Beto: B y el hito M. Sin asignar: C y D (de un ex miembro).
    expect(entries()).toEqual(['Usuaria: 1 tarea', 'Beto Ruiz: 2 tareas', 'Sin asignar: 2 tareas']);
    const items = screen.getAllByRole('listitem');
    const swatch = (li: Element) => getComputedStyle(li.querySelector('.gantt-legend__swatch')!).backgroundColor;
    expect(swatch(items[0]!)).toBe(FIRST);
    expect(swatch(items[1]!)).toBe(SECOND);
    expect(initials(items[1]!)).toBe(SECOND);
    expect(items[2]!.classList).toContain('gantt-legend__item--unassigned');
    expect(swatch(items[2]!)).toBe('rgb(227, 231, 237)');
  });

  it('se actualiza con el store; sin tareas sin responsable no muestra esa entrada', async () => {
    const tasks: Task[] = [milestone('M', '2026-09-11', { text: 'Entrega', assignee: USER })];
    const h = await openProject(tasks);
    act(() => h.store.setState({ members: [ANA, BETO] }));
    mountLegend(h);
    // Un miembro sin tareas sigue en la leyenda, atenuado.
    expect(entries()).toEqual(['Usuaria: 1 tarea', 'Beto Ruiz: 0 tareas']);
    expect(screen.getAllByRole('listitem')[1]!.classList).toContain('gantt-legend__item--empty');

    act(() => {
      h.store.getState().dispatch({ type: 'update-task', id: 'M', fields: { assignee: BETO.id } });
    });
    await waitFor(() => expect(entries()).toEqual(['Usuaria: 0 tareas', 'Beto Ruiz: 1 tarea']));
  });
});
