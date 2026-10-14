import type { ChangesetEntry, Page } from '@core/sync';
import { screen, waitFor, within } from '@testing-library/react';
import { ClientResponseError } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import {
  ANA,
  type HistorySetup,
  JUAN,
  PROJECT,
  renderApp,
  Scenario,
  setupHistory,
  task,
} from './history-fixtures';

// Historial (docs/ui-ux.md §6.8) sobre el store real: SyncEngine + revert/detectConflicts del dominio, con un
// servidor en memoria. Sin PocketBase.

const PATH = `/projects/${PROJECT}/history`;

/**
 * Wireframes (12–14 oct) → Maqueta (15–18 oct); Contenidos (20–22 oct). Historial:
 * 1. Juan movió Wireframes +2 días (empuja Maqueta);
 * 2. Ana cambió el avance de Contenidos;
 * 3. Juan le asignó Maqueta a Ana.
 */
function baseScenario() {
  const scenario = new Scenario(
    [
      task('A', 'Wireframes', '2026-10-12', '2026-10-15'),
      task('B', 'Maqueta', '2026-10-15', '2026-10-19'),
      task('C', 'Contenidos', '2026-10-20', '2026-10-23'),
    ],
    [{ id: 'A>B', project: PROJECT, source: 'A', target: 'B', type: 'e2s', version: 1, deleted: false }],
  );
  const move = scenario.act(JUAN, { type: 'move-task', id: 'A', days: 2 });
  const progress = scenario.act(ANA, { type: 'update-task', id: 'C', fields: { progress: 50 } });
  const assign = scenario.act(JUAN, { type: 'update-task', id: 'B', fields: { assignee: ANA.id } });
  return { scenario, move, progress, assign };
}

/** El `<li>` de la entrada cuyo resumen coincide. */
async function entryFor(summary: RegExp): Promise<HTMLElement> {
  const text = await screen.findByText(summary);
  const item = text.closest('li');
  if (!item) throw new Error(`Sin entrada para ${String(summary)}`);
  return item;
}

let setup: HistorySetup | null = null;

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(async () => {
  await setup?.teardown();
  setup = null;
});

describe('Historial: lista', () => {
  it('muestra autor, resumen, link al proyecto y el detalle con fechas inclusivas', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const move = await entryFor(/movió «Wireframes» \+2 días/);
    expect(within(move).getByText('Juan Gómez')).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 1, name: 'Historial' })).toBeTruthy();
    const back = screen.getByRole('link', { name: /Lanzamiento web/ });
    expect(back.getAttribute('href')).toBe(`/projects/${PROJECT}?view=gantt`);

    await userEvent.click(within(move).getByRole('button', { name: 'Ver detalle' }));
    const details = move.querySelector('.app-timeline__details') as HTMLElement;
    expect(within(details).getByText('«Wireframes»')).toBeTruthy();
    // Fin inclusivo: 12→15 exclusivo es "12–14 oct"; movida +2 días, "14–16 oct".
    expect(details.textContent).toMatch(/Fechas12–14 oct.*14–16 oct/);
    expect(details.textContent).toMatch(/«Maqueta».*Fechas15–18 oct.*17–20 oct/);

    const assign = await entryFor(/cambió el responsable de «Maqueta»/);
    await userEvent.click(within(assign).getByRole('button', { name: 'Ver detalle' }));
    expect(assign.textContent).toMatch(/ResponsableSin asignar.*Ana Pérez/);
  });

  it('una reversión se marca y enlaza al cambio original, que queda como Revertido', async () => {
    const { scenario, progress } = baseScenario();
    scenario.revert(JUAN, progress.id);
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const reversion = await entryFor(/revirtió/);
    expect(within(reversion).getByText('Reversión')).toBeTruthy();
    // La reversión repite el resumen original: se busca la entrada que empieza con él.
    const original = await entryFor(/^\s*cambió el avance de «Contenidos» a 50%/);
    expect(within(original).getByText('Revertido')).toBeTruthy();
    expect(within(original).queryByRole('button', { name: 'Revertir' })).toBeNull();

    await userEvent.click(within(reversion).getByRole('link', { name: 'un cambio de Ana Pérez' }));
    await waitFor(() => expect(original.className).toContain('app-timeline__entry--highlighted'));
    expect(document.activeElement).toBe(original);
  });

  it('filtra por persona desde la URL y el selector', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    const { history } = renderApp(PATH);

    await entryFor(/cambió el avance de «Contenidos»/);
    const select = screen.getByLabelText<HTMLSelectElement>('Persona');
    await userEvent.selectOptions(select, JUAN.id);
    await waitFor(() => expect(new URLSearchParams(history.location.search).get('user')).toBe(JUAN.id));
    await waitFor(() => expect(screen.queryByText(/cambió el avance de «Contenidos»/)).toBeNull());
    expect(screen.getByText(/movió «Wireframes»/)).toBeTruthy();
    expect(setup.queries.at(-1)?.user).toBe(JUAN.id);
  });

  it('con filtro y sin cambios de esa persona: mensaje propio y "Ver todos"', async () => {
    const scenario = new Scenario([task('A', 'Wireframes', '2026-10-12', '2026-10-15')]);
    scenario.act(JUAN, { type: 'move-task', id: 'A', days: 1 });
    setup = setupHistory(scenario.server());
    const { history } = renderApp(`${PATH}?user=${ANA.id}`);

    expect(await screen.findByRole('heading', { name: 'Ana Pérez no hizo cambios en este proyecto' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todos' }));
    await screen.findByText(/movió «Wireframes»/);
    expect(history.location.search).not.toContain('user=');
  });

  it('Cargar más trae la página siguiente', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server(), { perPage: 2 });
    renderApp(PATH);

    await entryFor(/cambió el responsable de «Maqueta»/);
    expect(screen.queryByText(/movió «Wireframes»/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    await entryFor(/movió «Wireframes»/);
    expect(setup.queries.at(-1)?.page).toBe(2);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
  });

  it('los cambios nuevos de otros llegan solos (realtime)', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    renderApp(PATH);
    await entryFor(/movió «Wireframes»/);

    const remote: ChangesetEntry = {
      id: 'remote1',
      project: PROJECT,
      user: JUAN.id,
      summary: 'Renombró «Contenidos» a «Textos»',
      changes: [],
      reverts: null,
      created: '2026-10-14 15:00:00.000Z',
      author: JUAN,
    };
    setup.transport.emitChangeset(remote);
    const entry = await entryFor(/renombró «Contenidos» a «Textos»/);
    expect(within(entry).getByText('Juan Gómez')).toBeTruthy();
  });
});

describe('Historial: revertir', () => {
  it('sin conflictos: confirma, revierte, avisa y suma la reversión arriba', async () => {
    const { scenario, progress } = baseScenario();
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/cambió el avance de «Contenidos» a 50%/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    expect(within(dialog).getByText(/Las tareas vuelven a como estaban antes de este cambio/)).toBeTruthy();
    expect(within(dialog).queryByText(/cambiaron después/)).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revertir' }));

    expect(await screen.findByText('Cambio revertido.')).toBeTruthy();
    await entryFor(/revirtió/);
    expect(setup.server.tasks.get('C')?.progress).toBe(0);
    expect(setup.transport.commits.at(-1)?.changeset.reverts).toBe(progress.id);
    await waitFor(() => expect(within(entry).getByText('Revertido')).toBeTruthy());
    expect(within(entry).queryByRole('button', { name: 'Revertir' })).toBeNull();
  });

  it('con cambios posteriores que se conservan: lo explica y deja revertir sin "igual"', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/movió «Wireframes»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    expect(within(dialog).getByText('Algunas tareas cambiaron después de este cambio')).toBeTruthy();
    expect(within(dialog).getByText(/Esos cambios se conservan/)).toBeTruthy();
    const item = within(dialog).getByText('«Maqueta»').closest('li') as HTMLElement;
    expect(item.textContent).toMatch(/cambió el responsable \(Juan Gómez, 13 oct( 2026)?\)/);
    expect(within(dialog).queryByRole('button', { name: 'Revertir igual' })).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revertir' }));

    await screen.findByText('Cambio revertido.');
    expect(setup.server.tasks.get('A')?.start).toBe('2026-10-12');
    // La reversión vuelve las fechas, pero conserva el responsable que se cambió después.
    expect(setup.server.tasks.get('B')?.assignee).toBe(ANA.id);
  });

  it('si va a pisar cambios posteriores: advierte, separa lo que se conserva y pide "Revertir igual"', async () => {
    const { scenario } = baseScenario();
    scenario.act(JUAN, { type: 'move-task', id: 'B', days: 1 });
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/movió «Wireframes»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    expect(within(dialog).getByText('Si revertís, vas a pisar estos cambios:')).toBeTruthy();
    expect(dialog.textContent).toMatch(/«Maqueta»: cambió las fechas \(Juan Gómez/);
    expect(within(dialog).getByText('Estos otros se conservan:')).toBeTruthy();
    expect(dialog.textContent).toMatch(/«Maqueta»: cambió el responsable/);
    // Destructivo: el foco empieza en Cancelar.
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Cancelar'));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Revertir igual' }));
    await screen.findByText('Cambio revertido.');
    expect(setup.server.tasks.get('B')?.start).toBe('2026-10-15');
  });

  it('revertir una creación elimina la tarea: lo que se le cambió después se pisa', async () => {
    const scenario = new Scenario([]);
    scenario.act(JUAN, { type: 'create-task', task: { project: PROJECT, text: 'Prototipo', start: '2026-10-20' } });
    const created = [...scenario.state.tasks.keys()][0]!;
    scenario.act(ANA, { type: 'update-task', id: created, fields: { progress: 30 } });
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/creó la tarea «Prototipo»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    expect(within(dialog).getByText('Si revertís, vas a pisar estos cambios:')).toBeTruthy();
    expect(dialog.textContent).toMatch(/«Prototipo»: cambió el avance \(Ana Pérez/);
    expect(within(dialog).getByRole('button', { name: 'Revertir igual' })).toBeTruthy();
  });

  it('revertir la creación de una fase avisa que borraría las hijas y vínculos que otros le agregaron', async () => {
    const scenario = new Scenario([]);
    const phase = scenario.act(ANA, {
      type: 'create-task',
      task: { project: PROJECT, text: 'Diseño', type: 'summary', start: '2026-10-20', end: '2026-10-23' },
    });
    const phaseId = phase.changes[0]!.id;
    // Misma fecha que la fase: la fase no cambia, así que el único rastro es la hija.
    scenario.act(JUAN, {
      type: 'create-task',
      task: { project: PROJECT, text: 'Bocetos', start: '2026-10-20', end: '2026-10-23', parent: phaseId },
    });
    const next = scenario.act(JUAN, { type: 'create-task', task: { project: PROJECT, text: 'Desarrollo', start: '2026-10-23' } });
    scenario.act(JUAN, { type: 'create-link', source: phaseId, target: next.changes[0]!.id });
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/creó la fase «Diseño»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    expect(within(dialog).getByText('Si revertís, vas a pisar estos cambios:')).toBeTruthy();
    expect(dialog.textContent).toMatch(/«Bocetos»: se borraría \(Juan Gómez/);
    expect(dialog.textContent).toMatch(/«Desarrollo» depende de «Diseño»: se borraría \(Juan Gómez/);
    expect(within(dialog).getByRole('button', { name: 'Revertir igual' })).toBeTruthy();
  });

  it('Cancelar no revierte nada', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/cambió el avance de «Contenidos»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(setup.transport.commits).toHaveLength(0);
  });

  it('lo que /core no deja revertir muestra el motivo en español', async () => {
    const scenario = new Scenario([
      task('F', 'Diseño', '2026-10-12', '2026-10-16', { type: 'summary' }),
      task('D', 'Bocetos', '2026-10-12', '2026-10-16', { parent: 'F' }),
    ]);
    scenario.act(JUAN, { type: 'delete-task', id: 'D' });
    scenario.act(ANA, { type: 'delete-task', id: 'F' });
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    // Juan borró la tarea; después Ana borró su fase: restaurar la tarea la dejaría en una fase borrada.
    const entry = await entryFor(/borró «Bocetos»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: 'No se puede revertir este cambio' });
    expect(within(dialog).getByText(/La fase de «Bocetos» está borrada o ya no es una fase\. Revertí primero el cambio que la eliminó\./)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(setup.transport.commits).toHaveLength(0);
  });

  it('un cambio que ya no tiene efecto se explica en vez de revertirse', async () => {
    const scenario = new Scenario([task('C', 'Contenidos', '2026-10-20', '2026-10-23')]);
    scenario.act(ANA, { type: 'update-task', id: 'C', fields: { progress: 50 } });
    scenario.act(JUAN, { type: 'update-task', id: 'C', fields: { progress: 0 } });
    setup = setupHistory(scenario.server());
    renderApp(PATH);

    const entry = await entryFor(/a 50%/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: 'No se puede revertir este cambio' });
    expect(within(dialog).getByText(/Las tareas ya están como antes de este cambio/)).toBeTruthy();
  });

  it('si el guardado falla no avisa éxito: el engine deshace y avisa', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    setup.transport.failNext = { code: 'network', message: 'sin red' };
    renderApp(PATH);

    const entry = await entryFor(/cambió el avance de «Contenidos»/);
    await userEvent.click(within(entry).getByRole('button', { name: 'Revertir' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Revertir este cambio?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revertir' }));

    await waitFor(() =>
      expect(setup?.notifications).toContainEqual({
        kind: 'error',
        text: 'No pudimos guardar el cambio por un problema de conexión. Lo deshicimos.',
      }),
    );
    expect(screen.queryByText('Cambio revertido.')).toBeNull();
    expect(setup.server.tasks.get('C')?.progress).toBe(50);
    // El botón vuelve a estar disponible.
    await waitFor(() => expect(within(entry).getByRole('button', { name: 'Revertir' }).getAttribute('aria-busy')).not.toBe('true'));
  });

  it('en un proyecto archivado se ve el historial pero no se revierte', async () => {
    const { scenario } = baseScenario();
    const server = scenario.server();
    server.project = { ...server.project, archived: true };
    setup = setupHistory(server);
    renderApp(PATH);

    await entryFor(/movió «Wireframes»/);
    expect(screen.getByText(/Este proyecto está archivado/)).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'Revertir' })).toHaveLength(0);
  });
});

describe('Historial: estados', () => {
  it('cargando', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server(), { query: () => new Promise<Page<ChangesetEntry>>(() => {}) });
    renderApp(PATH);
    expect(await screen.findByText('Cargando historial…')).toBeTruthy();
  });

  it('vacío', async () => {
    setup = setupHistory(new Scenario([task('A', 'Wireframes', '2026-10-12', '2026-10-15')]).server());
    renderApp(PATH);
    expect(await screen.findByRole('heading', { name: 'Todavía no hay cambios' })).toBeTruthy();
  });

  it('error al cargar, con Reintentar', async () => {
    const { scenario } = baseScenario();
    const server = scenario.server();
    let calls = 0;
    setup = setupHistory(server, {
      query: (projectId) => {
        calls += 1;
        if (calls === 1) return Promise.reject(new Error('caído'));
        const items = server.changesets.filter((c) => c.project === projectId);
        return Promise.resolve({ items, page: 1, perPage: 30, totalItems: items.length, hasMore: false });
      },
    });
    renderApp(PATH);

    expect(await screen.findByRole('heading', { name: 'No pudimos cargar el historial' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await entryFor(/movió «Wireframes»/);
  });

  it.each([404, 403])('proyecto inexistente o sin acceso (%i): lo dice y lleva a proyectos', async (status) => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    setup.transport.loadProject = () => Promise.reject(new ClientResponseError({ status, response: { status } }));
    renderApp(PATH);

    expect(await screen.findByRole('heading', { level: 1, name: 'Este proyecto no existe o no tenés acceso' })).toBeTruthy();
    expect(screen.getByText('Si creés que deberías verlo, hablá con un administrador.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ir a proyectos' }).getAttribute('href')).toBe('/projects');
    // Reintentar no cambiaría nada.
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });

  it('sin conexión: lo dice y Reintentar vuelve a abrir el proyecto', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    const load = setup.transport.loadProject.bind(setup.transport);
    let calls = 0;
    setup.transport.loadProject = (projectId) => {
      calls += 1;
      return calls === 1 ? Promise.reject(new ClientResponseError({ status: 0, isAbort: false })) : load(projectId);
    };
    renderApp(PATH);

    expect(await screen.findByRole('heading', { level: 1, name: 'Sin conexión' })).toBeTruthy();
    expect(screen.getByText('No pudimos conectarnos con el servidor. Revisá tu conexión.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ir a proyectos' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await entryFor(/movió «Wireframes»/);
    expect(calls).toBe(2);
  });

  it('cualquier otro error al abrir: la causa, Ir a proyectos y Reintentar', async () => {
    const { scenario } = baseScenario();
    setup = setupHistory(scenario.server());
    setup.transport.loadProject = () => Promise.reject(new ClientResponseError({ status: 500, response: { status: 500 } }));
    renderApp(PATH);

    expect(await screen.findByRole('heading', { level: 1, name: 'No pudimos abrir este proyecto' })).toBeTruthy();
    expect(screen.getByText('Algo salió mal. Probá de nuevo en un rato.')).toBeTruthy(); // docs/ui-ux.md §9.3
    expect(screen.getByRole('link', { name: 'Ir a proyectos' }).getAttribute('href')).toBe('/projects');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });
});
