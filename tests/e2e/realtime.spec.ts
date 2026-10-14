import { expect, test, type Page } from '@playwright/test';
import { authFile } from './helpers/env';
import { openProject, openTaskDrawer, taskRow } from './helpers/project';

const TASK = 'Formulario de contacto';

async function rename(page: Page, from: string, to: string): Promise<void> {
  const drawer = await openTaskDrawer(page, from);
  await drawer.getByLabel('Nombre').fill(to);
  await drawer.getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer).toBeHidden();
}

test('un cambio de un usuario lo ve el otro sin recargar (dos contextos)', async ({ browser }) => {
  const adminCtx = await browser.newContext({ storageState: authFile('admin') });
  const mateoCtx = await browser.newContext({ storageState: authFile('mateo') });
  try {
    const admin = await adminCtx.newPage();
    const mateo = await mateoCtx.newPage();
    await Promise.all([openProject(admin), openProject(mateo)]);

    // Admin renombra; Mateo lo ve sin tocar su página.
    const renamed = `Formulario RT ${Date.now()}`;
    await rename(admin, TASK, renamed);
    await expect(taskRow(mateo, renamed)).toBeVisible({ timeout: 15_000 });
    await expect(taskRow(mateo, TASK)).toHaveCount(0);

    // Mateo lo devuelve a como estaba; ahora el que mira sin recargar es el admin (y el proyecto queda como antes).
    await rename(mateo, renamed, TASK);
    await expect(taskRow(admin, TASK)).toBeVisible({ timeout: 15_000 });
    await expect(taskRow(admin, renamed)).toHaveCount(0);
  } finally {
    await adminCtx.close();
    await mateoCtx.close();
  }
});
