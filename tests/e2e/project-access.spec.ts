import { expect, test } from '@playwright/test';
import { authFile, FOREIGN_PROJECT, SEED_PROJECT } from './helpers/env';
import { projectIdByName } from './helpers/pb';

test.use({ storageState: authFile('mateo') });

test('un member no ve en /projects los proyectos de los que no es miembro', async ({ page }) => {
  await page.goto('/projects');
  await expect(page.getByRole('link', { name: new RegExp(SEED_PROJECT) }).first()).toBeVisible();
  await expect(page.getByText(FOREIGN_PROJECT)).toHaveCount(0);
});

test('abrir por URL un proyecto ajeno muestra "no existe o no tenés acceso"', async ({ page }) => {
  const foreignId = await projectIdByName(FOREIGN_PROJECT);

  await page.goto(`/projects/${foreignId}`);
  await expect(page.getByRole('heading', { name: 'No encontramos este proyecto' })).toBeVisible();
  await expect(page.getByText('Puede que no exista o que no seas miembro.')).toBeVisible();
  await expect(page.getByText(FOREIGN_PROJECT)).toHaveCount(0);

  await page.goto(`/projects/${foreignId}/history`);
  await expect(page.getByRole('heading', { name: 'Este proyecto no existe o no tenés acceso' })).toBeVisible();
});
