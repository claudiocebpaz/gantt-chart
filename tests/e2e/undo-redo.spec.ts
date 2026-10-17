import { expect, test, type Page } from '@playwright/test';
import { authFile } from './helpers/env';
import { addDaysToInput, openProject, openTaskDrawer, rowDates, shiftGridDate, taskRow } from './helpers/project';

// Misma cadena del seed que cascade-revert: correr Wireframes corre todo lo que depende de él.
const MOVED = 'Wireframes';
const SUCCESSORS = ['Diseño visual', 'Maqueta HTML y CSS', 'Integración del CMS', 'Pruebas y correcciones'];
const CHAIN = [MOVED, ...SUCCESSORS];
const DAYS = 2;

function undoButton(page: Page) {
  return page.getByRole('toolbar', { name: 'Acciones del proyecto' }).getByRole('button', { name: /^Deshacer/ });
}

function redoButton(page: Page) {
  return page.getByRole('toolbar', { name: 'Acciones del proyecto' }).getByRole('button', { name: /^Rehacer/ });
}

async function datesOf(page: Page): Promise<Map<string, [string, string]>> {
  const dates = new Map<string, [string, string]>();
  for (const name of CHAIN) dates.set(name, await rowDates(taskRow(page, name)));
  return dates;
}

async function expectDates(page: Page, expected: Map<string, [string, string]>, what: string): Promise<void> {
  for (const name of CHAIN) {
    await expect(async () => {
      expect(await rowDates(taskRow(page, name))).toEqual(expected.get(name));
    }, `${name} ${what}`).toPass();
  }
}

async function moveStart(page: Page, name: string, days: number): Promise<void> {
  const drawer = await openTaskDrawer(page, name);
  const start = drawer.getByLabel('Inicio');
  const newStart = addDaysToInput(await start.inputValue(), days);
  await start.fill(newStart);
  await start.press('Enter');
  await expect(start).toHaveValue(newStart);
  await drawer.getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer).toBeHidden();
}

test.describe('deshacer y rehacer', () => {
  test.use({ storageState: authFile('admin') });

  test('deshacer vuelve atrás la cascada sin ir al Historial, y rehacer la repite', async ({ page }) => {
    await openProject(page);
    await expect(undoButton(page)).toBeDisabled();
    await expect(redoButton(page)).toBeDisabled();

    // Las fechas se leen en la Lista; deshacer y rehacer se usan desde la toolbar del Gantt.
    await page.getByRole('button', { name: 'Lista' }).click();
    const original = await datesOf(page);
    const moved = new Map([...original].map(([n, [s, e]]) => [n, [shiftGridDate(s, DAYS), shiftGridDate(e, DAYS)] as [string, string]]));
    await page.getByRole('button', { name: 'Gantt' }).click();

    await moveStart(page, MOVED, DAYS);
    // "Deshacer: Movió «Wireframes» +2 días (afectó 4 tareas)".
    await expect(undoButton(page)).toHaveAttribute('title', new RegExp(`^Deshacer: Movió «${MOVED}» \\+${DAYS} días`));

    // 1. Deshacer: todo vuelve, sin modal.
    await undoButton(page).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(redoButton(page)).toBeEnabled();
    await page.getByRole('button', { name: 'Lista' }).click();
    await expectDates(page, original, 'volvió a sus fechas');

    // 2. Rehacer (atajo): la cascada se repite.
    await page.getByRole('heading', { name: 'Lanzamiento sitio web', level: 1 }).click();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectDates(page, moved, `se corrió ${DAYS} días`);

    // 3. Deshacer de nuevo (atajo): el proyecto queda como estaba para los demás tests.
    await page.keyboard.press('ControlOrMeta+z');
    await expectDates(page, original, 'volvió a sus fechas otra vez');

    // 4. Todo quedó en el Historial como reversiones: deshacer revierte, rehacer deshace esa reversión.
    await page.getByRole('link', { name: 'Historial' }).click();
    const items = page.getByRole('main').getByRole('listitem');
    await expect(items.nth(0)).toContainText('deshizo una reversión');
    await expect(items.nth(1)).toContainText('deshizo una reversión');
    await expect(items.nth(2)).toContainText(`movió «${MOVED}» +${DAYS} días`);
    await expect(items.nth(2)).toContainText('revirtió');
  });

  test('si otra persona cambió la tarea después, pide "Deshacer igual"', async ({ browser }) => {
    const adminCtx = await browser.newContext({ storageState: authFile('admin') });
    const mateoCtx = await browser.newContext({ storageState: authFile('mateo') });
    try {
      const admin = await adminCtx.newPage();
      const mateo = await mateoCtx.newPage();
      await Promise.all([openProject(admin), openProject(mateo)]);

      const task = 'Capacitación al equipo';
      await moveStart(admin, task, 1);
      // Mateo la corre otro día después, y el admin lo ve por realtime (fechas de la grilla del Gantt).
      const afterAdmin = await rowDates(taskRow(admin, task));
      await expect(async () => expect(await rowDates(taskRow(mateo, task))).toEqual(afterAdmin)).toPass();
      await moveStart(mateo, task, 1);
      const afterMateo = await rowDates(taskRow(mateo, task));
      await expect(async () => expect(await rowDates(taskRow(admin, task))).toEqual(afterMateo)).toPass({ timeout: 15_000 });

      await undoButton(admin).click();
      const confirm = admin.getByRole('dialog', { name: '¿Deshacer este cambio?' });
      await expect(confirm).toBeVisible();
      await expect(confirm).toContainText(task);
      await confirm.getByRole('button', { name: 'Deshacer igual' }).click();
      await expect(confirm).toBeHidden();
      await expect(async () => {
        expect(await rowDates(taskRow(admin, task))).toEqual([shiftGridDate(afterAdmin[0], -1), shiftGridDate(afterAdmin[1], -1)]);
      }).toPass();

      // La tarea vuelve a como estaba antes del admin (pisando lo de Mateo), y Mateo lo ve por realtime.
      await expect(async () => expect(await rowDates(taskRow(mateo, task))).not.toEqual(afterMateo)).toPass({ timeout: 15_000 });
    } finally {
      await adminCtx.close();
      await mateoCtx.close();
    }
  });
});
