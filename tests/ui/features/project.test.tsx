import { addCalendarDays, type Calendar, type DateOnly, dayOfWeek, type Link, type Task } from '@core/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ClientResponseError } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { useProject } from '@/store/project';
import { ANA, HistoryServer, type HistorySetup, JUAN, PROJECT, renderApp, setupHistory, task } from './history-fixtures';

// Pantalla del proyecto y TaskDrawer (docs/ui-ux.md §6.6 y §6.6.1) sobre el árbol de rutas real y el store real
// (createProjectStore + SyncEngine) con un servidor en memoria. El Gantt y la Lista son los de SVAR, montados en
// Chromium. Las fechas cruzan el cambio de horario de Santiago (6 de septiembre de 2026, sin medianoche).

const PATH = `/projects/${PROJECT}`;

function phase(id: string, text: string, start: string, end: string, extra: Partial<Task> = {}): Task {
  return task(id, text, start, end, { type: 'summary', ...extra });
}

function link(source: string, target: string): Link {
  return { id: `${source}-${target}`, project: PROJECT, source, target, type: 'e2s', version: 1, deleted: false };
}

/**
 * fF Diseño (1–8 sep) ⊃ tA Wireframes (1–3 sep) → tB Maqueta (4–7 sep); tC Pruebas (8–9 sep) en la raíz.
 * Fin exclusivo (dominio): tA 01→04, tB 04→08, tC 08→10.
 */
function standard(): HistoryServer {
  return new HistoryServer(
    [
      phase('fF', 'Diseño', '2026-09-01', '2026-09-08', { sort: 0 }),
      task('tA', 'Wireframes', '2026-09-01', '2026-09-04', { parent: 'fF', sort: 0 }),
      task('tB', 'Maqueta', '2026-09-04', '2026-09-08', { parent: 'fF', sort: 1 }),
      task('tC', 'Pruebas', '2026-09-08', '2026-09-10', { sort: 1 }),
    ],
    [link('tA', 'tB')],
  );
}

/** Calendario de prueba de lunes a viernes (como uno de v2): el fin exclusivo es el día civil siguiente al último hábil. */
const isWorkday = (d: DateOnly) => dayOfWeek(d) !== 0 && dayOfWeek(d) !== 6;
const snap = (d: DateOnly): DateOnly => (isWorkday(d) ? d : snap(addCalendarDays(d, 1)));
const weekdays: Calendar = {
  addDays(date, days) {
    let d = date;
    for (let left = Math.abs(days); left > 0; ) {
      d = addCalendarDays(d, Math.sign(days));
      if (isWorkday(d)) left -= 1;
    }
    return d;
  },
  diffDays(end, start) {
    if (end < start) return -weekdays.diffDays(start, end);
    let n = 0;
    for (let d = start; d < end; d = addCalendarDays(d, 1)) if (isWorkday(d)) n += 1;
    return n;
  },
  snapStart: snap,
  nextStart: snap,
  endFor(start, duration) {
    if (duration === 0) return start;
    let d = snap(start);
    for (let left = duration - 1; left > 0; left -= 1) d = snap(addCalendarDays(d, 1));
    return addCalendarDays(d, 1);
  },
};

let setup: HistorySetup | null = null;

function start(server: HistoryServer, path = PATH, options: Parameters<typeof setupHistory>[1] = {}) {
  setup = setupHistory(server, options);
  return { ...renderApp(path), server, transport: setup.transport };
}

function search(history: { location: { search: string } }): URLSearchParams {
  return new URLSearchParams(history.location.search);
}

function storeTask(id: string): Task {
  const t = useProject.getState().state.tasks.get(id);
  if (!t) throw new Error(`No existe ${id}`);
  return t;
}

/** Espera a que la vista muestre la tarea. */
async function shown(text: string): Promise<void> {
  await waitFor(() => expect(document.querySelector('.project-body')?.textContent).toContain(text));
}

/** Doble clic en la fila de la grilla (el Gantt avisa `onOpenTask`) y devuelve el drawer. */
async function openDrawer(id: string): Promise<HTMLElement> {
  const cell = await waitFor(() => {
    const el = document.querySelector<HTMLElement>(`.project-body [data-row-id=":${id}"]`);
    expect(el).not.toBeNull();
    return el!;
  });
  fireEvent.dblClick(cell, { detail: 2 });
  return drawer();
}

async function drawer(): Promise<HTMLElement> {
  return waitFor(() => {
    const el = document.querySelector<HTMLElement>('.app-drawer');
    expect(el).not.toBeNull();
    return el!;
  });
}

function field<T extends HTMLElement = HTMLInputElement>(panel: HTMLElement, label: string): T {
  // "Nombre *": la etiqueta de un campo requerido lleva el asterisco.
  return within(panel).getByLabelText<T>(new RegExp(`^${label}( \\*)?$`));
}

async function typeDate(input: HTMLInputElement, value: string): Promise<void> {
  await userEvent.fill(input, value);
  await userEvent.keyboard('{Enter}');
}

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(async () => {
  await setup?.teardown();
  setup = null;
});

describe('pantalla', () => {
  it('muestra el proyecto en el Gantt: nombre, miembros, toolbar y título', async () => {
    start(standard());
    await screen.findByRole('heading', { level: 1, name: 'Lanzamiento web' });
    await shown('Wireframes');
    expect(document.title).toBe('Lanzamiento web · Gantt PM');
    expect(screen.getByRole('img', { name: /Ana Pérez y Juan Gómez/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gantt' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Semana' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Nueva tarea' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hoy' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Historial' }).getAttribute('href')).toBe(`/projects/${PROJECT}/history`);
  });

  it('cambiar de vista y de zoom escribe la URL (la vista agrega una entrada al historial)', async () => {
    const { history } = start(standard());
    await shown('Wireframes');
    await userEvent.click(screen.getByRole('button', { name: 'Mes' }));
    await waitFor(() => expect(search(history).get('zoom')).toBe('month'));
    const before = history.length;
    await userEvent.click(screen.getByRole('button', { name: 'Lista' }));
    await waitFor(() => expect(search(history).get('view')).toBe('list'));
    expect(history.length).toBe(before + 1);
    // En la Lista no hay zoom ni "Hoy".
    expect(screen.queryByRole('button', { name: 'Mes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hoy' })).toBeNull();
    await shown('Duración');
  });

  it('Colores: Responsable pinta por persona, escribe la URL y muestra la leyenda con cuántas tareas tiene cada una', async () => {
    const server = standard();
    server.tasks.set('tA', { ...server.tasks.get('tA')!, assignee: ANA.id });
    server.tasks.set('tB', { ...server.tasks.get('tB')!, assignee: JUAN.id });
    const { history } = start(server);
    await shown('Wireframes');
    const colors = screen.getByRole('group', { name: 'Colores de las barras' });
    expect(within(colors).getByRole('button', { name: 'Tipo' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('list', { name: 'Tareas por persona' })).toBeNull();

    await userEvent.click(within(colors).getByRole('button', { name: 'Responsable' }));
    await waitFor(() => expect(search(history).get('color')).toBe('owner'));
    const legend = await screen.findByRole('list', { name: 'Tareas por persona' });
    const counts = () =>
      within(legend)
        .getAllByRole('listitem')
        .map((li) => li.getAttribute('data-summary'));
    expect(counts()).toEqual(['Ana Pérez: 1 tarea', 'Juan Gómez: 1 tarea', 'Sin asignar: 1 tarea']);
    const body = (id: string) => getComputedStyle(document.querySelector(`.wx-bar[data-id=":${id}"] .gantt-bar__body`)!).backgroundColor;
    expect(body('tB')).toBe('rgb(194, 65, 12)'); // Juan, segundo miembro: PERSON_COLORS[1]

    // Reasignar actualiza barra y leyenda.
    useProject.getState().dispatch({ type: 'update-task', id: 'tC', fields: { assignee: JUAN.id } });
    await waitFor(() => expect(counts()).toEqual(['Ana Pérez: 1 tarea', 'Juan Gómez: 2 tareas']));
    await waitFor(() => expect(body('tC')).toBe('rgb(194, 65, 12)'));

    // En la Lista no hay leyenda; volver a Tipo la saca.
    await userEvent.click(screen.getByRole('button', { name: 'Lista' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Tareas por persona' })).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Gantt' }));
    await screen.findByRole('list', { name: 'Tareas por persona' });
    await userEvent.click(screen.getByRole('button', { name: 'Tipo' }));
    await waitFor(() => expect(search(history).get('color')).toBe('type'));
    expect(screen.queryByRole('list', { name: 'Tareas por persona' })).toBeNull();
  });

  it('?color=owner abre el Gantt coloreado por responsable', async () => {
    start(standard(), `${PATH}?color=owner`);
    await shown('Wireframes');
    expect(screen.getByRole('button', { name: 'Responsable' }).getAttribute('aria-pressed')).toBe('true');
    await screen.findByRole('list', { name: 'Tareas por persona' });
    expect(document.querySelector('.wx-bar[data-id=":tA"] .gantt-bar')?.classList).toContain('gantt-bar--unassigned');
  });

  it('atajos: g l pasa a la Lista, g g vuelve al Gantt, ? abre la ayuda', async () => {
    const { history } = start(standard());
    await shown('Wireframes');
    await userEvent.keyboard('gl');
    await waitFor(() => expect(search(history).get('view')).toBe('list'));
    await userEvent.keyboard('gg');
    await waitFor(() => expect(search(history).get('view')).toBe('gantt'));
    await userEvent.keyboard('?');
    expect(await screen.findByRole('dialog', { name: 'Atajos de teclado' })).toBeTruthy();
  });

  it('la tarea de la URL queda seleccionada; seleccionar otra la reemplaza', async () => {
    const { history } = start(standard(), `${PATH}?view=list&task=tB`);
    await shown('Maqueta');
    await waitFor(() => {
      const row = document.querySelector('.project-body .wx-selected');
      expect(row?.textContent).toContain('Maqueta');
    });
    const cell = document.querySelector<HTMLElement>('.project-body [data-row-id=":tC"]');
    await userEvent.click(cell!);
    await waitFor(() => expect(search(history).get('task')).toBe('tC'));
  });

  it('proyecto vacío: estado vacío con Nueva tarea y Nueva fase', async () => {
    const { history } = start(new HistoryServer([]));
    await screen.findByRole('heading', { name: 'Este proyecto no tiene tareas todavía' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva fase' }));
    const panel = await drawer();
    expect(within(panel).getByRole('heading', { name: 'Detalle de la fase' })).toBeTruthy();
    const created = [...useProject.getState().state.tasks.values()];
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ text: 'Nueva fase', type: 'summary' });
    await waitFor(() => expect(search(history).get('task')).toBe(created[0]!.id));
  });

  it('no existe o sin acceso', async () => {
    const server = standard();
    setup = setupHistory(server);
    setup.transport.loadProject = () =>
      Promise.reject(new ClientResponseError({ status: 404, response: { message: 'x', data: {} } }));
    renderApp(PATH);
    await screen.findByRole('heading', { level: 1, name: 'No encontramos este proyecto' });
    expect(screen.getByRole('link', { name: 'Ir a proyectos' }).getAttribute('href')).toBe('/projects');
  });

  it('sin conexión: Reintentar vuelve a abrir', async () => {
    const server = standard();
    setup = setupHistory(server);
    const original = setup.transport.loadProject.bind(setup.transport);
    let fail = true;
    setup.transport.loadProject = (id) =>
      fail ? Promise.reject(new ClientResponseError({ status: 0, response: {} })) : original(id);
    renderApp(PATH);
    await screen.findByRole('heading', { level: 1, name: 'Sin conexión' });
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { level: 1, name: 'Lanzamiento web' });
    await shown('Wireframes');
  });

  it('error desconocido: lo explica y ofrece reintentar', async () => {
    const server = standard();
    setup = setupHistory(server);
    setup.transport.loadProject = () =>
      Promise.reject(new ClientResponseError({ status: 500, response: { message: 'x', data: {} } }));
    renderApp(PATH);
    await screen.findByRole('heading', { level: 1, name: 'No pudimos abrir este proyecto' });
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });

  it('al salir cierra el proyecto', async () => {
    const { router } = start(standard());
    await shown('Wireframes');
    await router.navigate({ to: '/my-tasks' });
    await waitFor(() => expect(useProject.getState().projectId).toBeNull());
  });
});

describe('crear', () => {
  it('Nueva tarea va debajo de la seleccionada, en su fase, y abre el drawer con el nombre seleccionado', async () => {
    const { history } = start(standard(), `${PATH}?task=tA`);
    await shown('Wireframes');
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    const panel = await drawer();
    const name = field(panel, 'Nombre');
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(name.value).toBe('Nueva tarea');
    expect(name.selectionStart).toBe(0);
    expect(name.selectionEnd).toBe('Nueva tarea'.length);
    const id = search(history).get('task')!;
    expect(id).not.toBe('tA');
    // Debajo de Wireframes, en Diseño, desde el día después de su fin.
    expect(storeTask(id)).toMatchObject({ parent: 'fF', start: '2026-09-04', type: 'task' });
    // Tipear reemplaza el nombre.
    await userEvent.keyboard('Revisión');
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    await waitFor(() => expect(storeTask(id).text).toBe('Revisión'));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());
  });

  it('Fase e Hito crean su tipo; n crea una tarea', async () => {
    const { server } = start(standard());
    await shown('Wireframes');
    await userEvent.click(screen.getByRole('button', { name: 'Hito' }));
    let panel = await drawer();
    expect(within(panel).getByRole('heading', { name: 'Detalle del hito' })).toBeTruthy();
    expect(within(panel).getByLabelText('Fecha')).toBeTruthy();
    await userEvent.click(within(panel).getByRole('button', { name: 'Cerrar panel' }));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Fase' }));
    panel = await drawer();
    expect(within(panel).getByRole('heading', { name: 'Detalle de la fase' })).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());

    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard('n');
    panel = await drawer();
    expect(within(panel).getByRole('heading', { name: 'Detalle de la tarea' })).toBeTruthy();
    const types = [...useProject.getState().state.tasks.values()].filter((t) => t.text.startsWith('Nuev')).map((t) => t.type);
    expect(types.sort()).toEqual(['milestone', 'summary', 'task']);
    await waitFor(() => expect(server.changesets.filter((c) => c.summary.startsWith('Creó'))).toHaveLength(3));
  });
});

describe('TaskDrawer', () => {
  it('edita nombre, avance y responsable en un solo cambio', async () => {
    const { server } = start(standard());
    const panel = await openDrawer('tC');
    expect(within(panel).getByRole('heading', { name: 'Detalle de la tarea' })).toBeTruthy();
    const save = within(panel).getByRole('button', { name: /^Guardar/ });
    expect(save.hasAttribute('disabled')).toBe(true);

    await userEvent.fill(field(panel, 'Nombre'), 'Pruebas finales');
    await userEvent.fill(field(panel, 'Avance'), '50');
    await userEvent.click(field(panel, 'Responsable'));
    await userEvent.click(await screen.findByText('Juan Gómez', { selector: '.wx-popup *' }));
    await userEvent.click(save);

    await waitFor(() => expect(storeTask('tC')).toMatchObject({ text: 'Pruebas finales', progress: 50, assignee: JUAN.id }));
    await waitFor(() => expect(server.changesets).toHaveLength(1));
    expect(server.changesets[0]!.changes).toHaveLength(1);
  });

  it('fechas con fin inclusivo, cruzando el cambio de horario (America/Santiago)', async () => {
    start(standard());
    const panel = await openDrawer('tC');
    const startInput = field(panel, 'Inicio');
    const endInput = field(panel, 'Fin');
    // tC: 8–9 sep (fin exclusivo 10).
    expect(startInput.value).toBe('08/09/2026');
    expect(endInput.value).toBe('09/09/2026');
    expect(panel.textContent).toContain('Duración: 2 días');

    // Mover el inicio al 5 (víspera del día sin medianoche) conserva la duración: 5–6 sep.
    await typeDate(startInput, '05/09/2026');
    await waitFor(() => expect(endInput.value).toBe('06/09/2026'));
    // Fin el mismo día del inicio: 1 día.
    await typeDate(endInput, '05/09/2026');
    await waitFor(() => expect(panel.textContent).toContain('Duración: 1 día'));
    await typeDate(endInput, '07/09/2026');
    await waitFor(() => expect(panel.textContent).toContain('Duración: 3 días'));
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    // /core cascada: tC no tiene predecesoras, queda donde se pidió (fin exclusivo 8).
    await waitFor(() => expect(storeTask('tC')).toMatchObject({ start: '2026-09-05', end: '2026-09-08' }));
  });

  it('las fechas del drawer usan el calendario del store (preparado para días hábiles en v2)', async () => {
    start(standard(), PATH, { calendar: weekdays });
    const panel = await openDrawer('tC');
    const startInput = field(panel, 'Inicio');
    const endInput = field(panel, 'Fin');
    // tC: martes 8 – miércoles 9 sep: 2 días hábiles.
    expect(panel.textContent).toContain('Duración: 2 días');

    // Mover el inicio al viernes 4 conserva 2 días hábiles: viernes 4 y lunes 7 (en días corridos sería el 5).
    await typeDate(startInput, '04/09/2026');
    await waitFor(() => expect(endInput.value).toBe('07/09/2026'));
    expect(panel.textContent).toContain('Duración: 2 días');
  });

  it('el fin antes del inicio no se guarda', async () => {
    start(standard());
    const panel = await openDrawer('tC');
    await typeDate(field(panel, 'Fin'), '01/09/2026');
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    expect((await within(panel).findByRole('alert')).textContent).toContain('El fin no puede ser anterior al inicio.');
    expect(storeTask('tC').end).toBe('2026-09-10');
  });

  it('cambiar la fecha de una predecesora empuja a las sucesoras y avisa', async () => {
    start(standard());
    const panel = await openDrawer('tA');
    await typeDate(field(panel, 'Fin'), '05/09/2026');
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    await waitFor(() => expect(storeTask('tB')).toMatchObject({ start: '2026-09-06', end: '2026-09-10' }));
    expect(await screen.findByText('Se movió 1 tarea que dependía de esta.')).toBeTruthy();
  });

  it('una fase con tareas: fechas de solo lectura y no puede dejar de ser fase', async () => {
    start(standard());
    const panel = await openDrawer('fF');
    expect(within(panel).getByRole('heading', { name: 'Detalle de la fase' })).toBeTruthy();
    expect(field(panel, 'Inicio').disabled).toBe(true);
    expect(panel.textContent).toContain('Las fechas de una fase salen de sus tareas.');
    expect(panel.textContent).toContain('Primero sacá las tareas de esta fase.');
    expect(within(panel).getByRole('button', { name: 'Tarea' }).hasAttribute('disabled')).toBe(true);
    expect(within(panel).getByRole('button', { name: 'Hito' }).hasAttribute('disabled')).toBe(true);
    expect(field(panel, 'Avance').readOnly).toBe(true);
  });

  it('pasar a hito deja una sola fecha', async () => {
    start(standard());
    const panel = await openDrawer('tC');
    await userEvent.click(within(panel).getByRole('button', { name: 'Hito' }));
    expect(within(panel).getByLabelText('Fecha')).toBeTruthy();
    expect(within(panel).queryByLabelText('Avance')).toBeNull();
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    await waitFor(() => expect(storeTask('tC')).toMatchObject({ type: 'milestone', start: '2026-09-08', end: '2026-09-08' }));
  });

  it('cambia la fase (sin la propia ni sus descendientes)', async () => {
    start(standard());
    let panel = await openDrawer('fF');
    const own = field<HTMLSelectElement>(panel, 'Fase');
    expect([...own.options].map((o) => o.textContent?.trim())).toEqual(['Sin fase']);
    await userEvent.click(within(panel).getByRole('button', { name: 'Cerrar panel' }));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());

    panel = await openDrawer('tC');
    await userEvent.selectOptions(field<HTMLSelectElement>(panel, 'Fase'), 'fF');
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    await waitFor(() => expect(storeTask('tC').parent).toBe('fF'));
  });

  it('predecesoras: agrega, quita y rechaza un ciclo con el mensaje de /core', async () => {
    start(standard());
    let panel = await openDrawer('tC');
    const add = field<HTMLSelectElement>(panel, 'Agregar predecesora');
    await userEvent.selectOptions(add, 'tB');
    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Quitar «Maqueta» de las predecesoras' })).toBeTruthy());
    // Se aplica al momento: Pruebas empieza después de Maqueta (ya era así: no se mueve).
    const linkB = [...useProject.getState().state.links.values()].find((l) => l.source === 'tB' && l.target === 'tC');
    expect(linkB?.deleted).toBe(false);
    await userEvent.click(within(panel).getByRole('button', { name: 'Quitar «Maqueta» de las predecesoras' }));
    await waitFor(() => expect(useProject.getState().state.links.get(linkB!.id)?.deleted).toBe(true));
    expect(panel.textContent).toContain('No depende de ninguna tarea.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Cerrar panel' }));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());

    // tA → tB: agregar tB como predecesora de tA cerraría un ciclo.
    panel = await openDrawer('tA');
    await userEvent.selectOptions(field<HTMLSelectElement>(panel, 'Agregar predecesora'), 'tB');
    expect(await within(panel).findByText('«Maqueta» ya depende de «Wireframes»: el vínculo formaría un ciclo.')).toBeTruthy();
    // Con su fase tampoco.
    await userEvent.selectOptions(field<HTMLSelectElement>(panel, 'Agregar predecesora'), 'fF');
    expect(await within(panel).findByText(/no se puede vincular una tarea con su fase/)).toBeTruthy();
  });

  it('Eliminar borra la tarea, cierra el drawer y limpia la selección', async () => {
    const { history } = start(standard(), `${PATH}?task=tC`);
    const panel = await openDrawer('tC');
    await userEvent.click(within(panel).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(storeTask('tC').deleted).toBe(true));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());
    await waitFor(() => expect(search(history).get('task')).toBeNull());
  });

  it('Eliminar una fase con tareas pide confirmación', async () => {
    start(standard());
    const panel = await openDrawer('fF');
    await userEvent.click(within(panel).getByRole('button', { name: 'Eliminar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Eliminar «Diseño» y sus 2 tareas?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(storeTask('fF').deleted).toBe(true));
    expect(storeTask('tA').deleted).toBe(true);
  });

  it('cerrar con cambios pide descartar', async () => {
    start(standard());
    const panel = await openDrawer('tC');
    await userEvent.fill(field(panel, 'Nombre'), 'Otro nombre');
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancelar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Descartar los cambios?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(document.querySelector('.app-drawer')).not.toBeNull();
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: '¿Descartar los cambios?' })).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());
    expect(storeTask('tC').text).toBe('Pruebas');
  });

  it('un cambio remoto se refleja sin pisar lo que se está tipeando', async () => {
    const { transport } = start(standard());
    const panel = await openDrawer('tC');
    await userEvent.fill(field(panel, 'Nombre'), 'Mi nombre');

    // Otra persona cambia el avance y el nombre.
    const remote = { ...storeTask('tC'), progress: 40, text: 'Nombre remoto', version: 5 };
    transport.server.write(remote);
    transport.emitTask('update', remote);

    await waitFor(() => expect(field(panel, 'Avance').value).toBe('40'));
    expect(field(panel, 'Nombre').value).toBe('Mi nombre');
    const alert = await within(panel).findByText(/Otra persona cambió esta tarea/);
    expect(alert).toBeTruthy();
    expect(panel.textContent).toContain('tus cambios en nombre reemplazan los suyos');

    // "Usar sus valores" descarta lo propio en conflicto.
    await userEvent.click(within(panel).getByRole('button', { name: 'Usar sus valores' }));
    await waitFor(() => expect(field(panel, 'Nombre').value).toBe('Nombre remoto'));
    expect(within(panel).getByRole('button', { name: /^Guardar/ }).hasAttribute('disabled')).toBe(true);
  });

  it('si otra persona borra la tarea, el drawer lo avisa y queda de solo lectura', async () => {
    const { transport } = start(standard());
    const panel = await openDrawer('tC');
    const removed = { ...storeTask('tC'), deleted: true, version: 5 };
    transport.server.write(removed);
    transport.emitTask('update', removed);
    expect(await within(panel).findByText('Esta tarea se eliminó')).toBeTruthy();
    expect(field(panel, 'Nombre').disabled).toBe(true);
    expect(within(panel).queryByRole('button', { name: 'Eliminar' })).toBeNull();
    await userEvent.click(within(panel).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());
  });

  it('Ctrl + Enter guarda', async () => {
    start(standard());
    const panel = await openDrawer('tC');
    await userEvent.fill(field(panel, 'Nombre'), 'Con atajo');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(storeTask('tC').text).toBe('Con atajo'));
  });
});

describe('proyecto archivado', () => {
  it('solo lectura: aviso, sin altas y drawer sin edición', async () => {
    const server = standard();
    server.project = { ...server.project, archived: true };
    start(server, `${PATH}?task=tC`);
    await screen.findByText('Este proyecto está archivado. Podés verlo, pero no editarlo.');
    await shown('Wireframes');
    expect(screen.queryByRole('button', { name: 'Nueva tarea' })).toBeNull();
    expect(screen.getByText('Archivado')).toBeTruthy();
    // Enter sobre el Gantt abre el detalle de la seleccionada (la grilla de solo lectura no avisa el doble clic).
    const cell = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.project-body [data-row-id=":tC"]');
      expect(el).not.toBeNull();
      return el!;
    });
    cell.focus();
    await userEvent.keyboard('{Enter}');
    const panel = await drawer();
    expect(field(panel, 'Nombre').disabled).toBe(true);
    expect(within(panel).queryByRole('button', { name: /^Guardar/ })).toBeNull();
    expect(within(panel).queryByLabelText('Agregar predecesora')).toBeNull();
    await userEvent.keyboard('n');
    expect([...useProject.getState().state.tasks.values()]).toHaveLength(4);
  });
});

describe('deshacer y rehacer', () => {
  function toolbarButton(name: RegExp): HTMLButtonElement {
    return screen.getByRole<HTMLButtonElement>('button', { name });
  }

  async function moveWireframes(): Promise<void> {
    const panel = await openDrawer('tA');
    await typeDate(field(panel, 'Inicio'), '03/09/2026');
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    // tA 3–5 sep (fin exclusivo 6) empuja a tB, que depende de ella: 6–9 sep (fin exclusivo 10).
    await waitFor(() => expect(storeTask('tB')).toMatchObject({ start: '2026-09-06', end: '2026-09-10' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.querySelector('.app-drawer')).toBeNull());
  }

  it('sin cambios propios los botones están deshabilitados', async () => {
    start(standard());
    await shown('Wireframes');
    expect(toolbarButton(/^Deshacer$/).disabled).toBe(true);
    expect(toolbarButton(/^Rehacer$/).disabled).toBe(true);
  });

  it('deshacer vuelve atrás el cambio con su cascada y rehacer lo repite', async () => {
    const { server } = start(standard());
    await moveWireframes();
    const undo = toolbarButton(/^Deshacer: /);
    expect(undo.disabled).toBe(false);
    expect(undo.getAttribute('title')).toContain('Wireframes');

    await userEvent.click(undo);
    await waitFor(() => expect(storeTask('tA')).toMatchObject({ start: '2026-09-01', end: '2026-09-04' }));
    expect(storeTask('tB')).toMatchObject({ start: '2026-09-04', end: '2026-09-08' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(server.changesets[0]?.reverts).toBe(server.changesets[1]?.id));
    expect(toolbarButton(/^Deshacer$/).disabled).toBe(true);
    expect(document.querySelector('.project-sr-status')?.textContent).toMatch(/^Se deshizo: .*Wireframes/);

    await userEvent.click(toolbarButton(/^Rehacer: /));
    await waitFor(() => expect(storeTask('tB')).toMatchObject({ start: '2026-09-06', end: '2026-09-10' }));
    expect(storeTask('tA')).toMatchObject({ start: '2026-09-03', end: '2026-09-06' });
    // Rehacer revierte la reversión: en el Historial, "deshizo una reversión".
    await waitFor(() => expect(server.changesets[0]?.reverts).toBe(server.changesets[1]?.id));
    expect(server.changesets).toHaveLength(3);
    expect(toolbarButton(/^Rehacer$/).disabled).toBe(true);
    expect(toolbarButton(/^Deshacer: /).disabled).toBe(false);
  });

  it('Ctrl+Z deshace y Ctrl+Shift+Z rehace; dentro de un campo de texto no', async () => {
    start(standard());
    await moveWireframes();
    await userEvent.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(storeTask('tB').start).toBe('2026-09-04'));
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    await waitFor(() => expect(storeTask('tB').start).toBe('2026-09-06'));

    // En el drawer (un campo de texto), Ctrl+Z es del campo: no deshace la tarea.
    const panel = await openDrawer('tC');
    field(panel, 'Nombre').focus();
    await userEvent.keyboard('{Control>}z{/Control}');
    await new Promise((r) => setTimeout(r, 50));
    expect(storeTask('tB').start).toBe('2026-09-06');
  });

  it('una acción nueva vacía rehacer', async () => {
    start(standard());
    await moveWireframes();
    await userEvent.click(toolbarButton(/^Deshacer: /));
    await waitFor(() => expect(toolbarButton(/^Rehacer: /).disabled).toBe(false));
    await userEvent.click(screen.getByRole('button', { name: 'Hito' }));
    await drawer();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(toolbarButton(/^Rehacer$/).disabled).toBe(true));
    expect(toolbarButton(/^Deshacer: /).getAttribute('title')).toContain('hito');
  });

  it('si pisaría un cambio de otra persona pide confirmación ("Deshacer igual")', async () => {
    const { server, transport } = start(standard());
    const panel = await openDrawer('tC');
    await userEvent.fill(field(panel, 'Nombre'), 'Pruebas mías');
    await userEvent.click(within(panel).getByRole('button', { name: /^Guardar/ }));
    await waitFor(() => expect(server.changesets).toHaveLength(1));
    await userEvent.keyboard('{Escape}');

    // Juan cambia el nombre de tC después.
    const theirs = { ...server.tasks.get('tC')!, text: 'Pruebas de Juan', version: server.tasks.get('tC')!.version + 1 };
    server.write(theirs);
    transport.emitTask('update', theirs);
    await waitFor(() => expect(storeTask('tC').text).toBe('Pruebas de Juan'));

    await userEvent.click(toolbarButton(/^Deshacer: /));
    const dialog = await screen.findByRole('dialog', { name: '¿Deshacer este cambio?' });
    expect(dialog.textContent).toContain('Pruebas de Juan');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(storeTask('tC').text).toBe('Pruebas de Juan');

    await userEvent.click(toolbarButton(/^Deshacer: /));
    const again = await screen.findByRole('dialog', { name: '¿Deshacer este cambio?' });
    await userEvent.click(within(again).getByRole('button', { name: 'Deshacer igual' }));
    await waitFor(() => expect(storeTask('tC').text).toBe('Pruebas'));
  });

  it('en un proyecto archivado no hay deshacer ni rehacer', async () => {
    const server = standard();
    server.project = { ...server.project, archived: true };
    start(server);
    await shown('Wireframes');
    expect(screen.queryByRole('button', { name: /^Deshacer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Rehacer/ })).toBeNull();
  });
});
