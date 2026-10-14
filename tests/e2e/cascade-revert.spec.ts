import { expect, test } from '@playwright/test';
import { authFile } from './helpers/env';
import { addDaysToInput, openProject, openTaskDrawer, rowDates, shiftGridDate, taskRow } from './helpers/project';

test.use({ storageState: authFile('admin') });

// Cadena del seed: Wireframes -> Diseño visual -> (Maqueta, Formulario) -> ... Cada sucesora arranca justo después
// de su predecesora, así que correr Wireframes 2 días corre todo lo que depende de él 2 días.
const MOVED = 'Wireframes';
const SUCCESSORS = ['Diseño visual', 'Maqueta HTML y CSS', 'Integración del CMS', 'Pruebas y correcciones'];
const DAYS = 2;

test('mover una tarea con sucesoras corre la cascada, y revertir desde el Historial deja las fechas originales', async ({ page }) => {
  await openProject(page);

  const original = new Map<string, [string, string]>();
  for (const name of [MOVED, ...SUCCESSORS]) original.set(name, await rowDates(taskRow(page, name)));

  // 1. Mover Wireframes editando su inicio en el drawer (el fin se corre igual: conserva la duración).
  const drawer = await openTaskDrawer(page, MOVED);
  const start = drawer.getByLabel('Inicio');
  const newStart = addDaysToInput(await start.inputValue(), DAYS);
  await start.fill(newStart);
  await start.press('Enter');
  await expect(start).toHaveValue(newStart);
  await drawer.getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: /Se movieron \d+ tareas? que dependían/ })).toBeVisible();

  // 2. Cascada: la tarea y todas sus sucesoras se corrieron los mismos días (se verifica en la Lista).
  await page.getByRole('button', { name: 'Lista' }).click();
  for (const name of [MOVED, ...SUCCESSORS]) {
    const [origStart, origEnd] = original.get(name)!;
    await expect(async () => {
      expect(await rowDates(taskRow(page, name))).toEqual([shiftGridDate(origStart, DAYS), shiftGridDate(origEnd, DAYS)]);
    }, `${name} se corrió ${DAYS} días`).toPass();
  }

  // 3. Historial: revertir ese cambio, confirmando.
  await page.getByRole('link', { name: 'Historial' }).click();
  await expect(page.getByRole('heading', { name: 'Historial', level: 1 })).toBeVisible();
  const entry = page
    .getByRole('listitem')
    .filter({ hasText: `movió «${MOVED}» +${DAYS} días` })
    .filter({ hasNotText: /Revertido|revirtió/ })
    .first();
  await entry.hover();
  await entry.getByRole('button', { name: 'Revertir' }).click();
  const confirm = page.getByRole('dialog', { name: '¿Revertir este cambio?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Revertir', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cambio revertido.' })).toBeVisible();
  await expect(confirm).toBeHidden();
  // La reversión queda arriba en el historial, y la entrada original pasa a "Revertido".
  const latest = page.getByRole('main').getByRole('listitem').first();
  await expect(latest).toContainText(`revirtió`);
  await expect(latest).toContainText(`movió «${MOVED}» +${DAYS} días`);

  // 4. Las fechas volvieron a las originales.
  await page.getByRole('link', { name: 'Lanzamiento sitio web' }).click();
  await expect(page.getByRole('heading', { name: 'Lanzamiento sitio web', level: 1 })).toBeVisible();
  for (const name of [MOVED, ...SUCCESSORS]) {
    await expect(async () => {
      expect(await rowDates(taskRow(page, name))).toEqual(original.get(name));
    }, `${name} volvió a sus fechas`).toPass();
  }
});

test('en el drawer, al cambiar el inicio el fin se corre y se ve en el campo Fin', async ({ page }) => {
  await openProject(page);
  const drawer = await openTaskDrawer(page, 'Capacitación al equipo');
  const start = drawer.getByLabel('Inicio');
  const end = drawer.getByLabel('Fin');
  const origStart = await start.inputValue();
  const origEnd = await end.inputValue();

  await start.fill(addDaysToInput(origStart, 1));
  await start.press('Enter');
  await expect(drawer.getByText(/^Duración:/)).toBeVisible();
  await expect(end).toHaveValue(addDaysToInput(origEnd, 1));

  await drawer.getByRole('button', { name: 'Cancelar' }).click();
  const discard = page.getByRole('dialog', { name: '¿Descartar los cambios?' });
  await discard.getByRole('button', { name: 'Descartar' }).click();
  await expect(drawer).toBeHidden();
});
