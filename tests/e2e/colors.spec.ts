import { expect, type Locator, test } from '@playwright/test';
import { authFile } from './helpers/env';
import { openProject, openTaskDrawer } from './helpers/project';

/** Cuántas tareas dice la leyenda para una persona ("Mateo Rojas: 3 tareas" → 3). */
async function legendCount(item: Locator): Promise<number> {
  const title = (await item.getAttribute('data-summary')) ?? '';
  const match = /: (\d+) tareas?$/.exec(title);
  if (!match) throw new Error(`Entrada de leyenda inesperada: "${title}"`);
  return Number(match[1]);
}

test.describe('admin', () => {
  test.use({ storageState: authFile('admin') });

  test('colorear por responsable: la leyenda cuenta las tareas de cada persona, suma al asignar y queda en la URL', async ({
    page,
  }) => {
    const name = `Colores e2e ${Date.now()}`;
    await openProject(page);

    const colors = page.getByRole('group', { name: 'Colores de las barras' });
    await expect(colors.getByRole('button', { name: 'Tipo' })).toHaveAttribute('aria-pressed', 'true');
    await colors.getByRole('button', { name: 'Responsable' }).click();
    await expect(page).toHaveURL(/[?&]color=owner/);

    const legend = page.getByRole('list', { name: 'Tareas por persona' });
    await expect(legend).toBeVisible();
    const mateo = legend.getByRole('listitem').filter({ hasText: 'Mateo Rojas' });
    const before = await legendCount(mateo);

    // Una tarea nueva para Mateo suma uno en su entrada.
    await page.getByRole('toolbar', { name: 'Acciones del proyecto' }).getByRole('button', { name: 'Nueva tarea' }).click();
    const drawer = page.getByRole('dialog', { name: 'Detalle de la tarea' });
    await drawer.getByLabel('Nombre').fill(name);
    await drawer.getByLabel('Responsable').click();
    await page.locator('.app-user-option', { hasText: 'Mateo Rojas' }).click();
    await drawer.getByRole('button', { name: 'Guardar' }).click();
    await expect(drawer).toBeHidden();
    await expect.poll(() => legendCount(mateo)).toBe(before + 1);

    // El modo queda en la URL: al recargar sigue coloreado por responsable.
    await page.reload();
    await expect(legend).toBeVisible();
    await expect(page.getByRole('group', { name: 'Colores de las barras' }).getByRole('button', { name: 'Responsable' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Limpieza: eliminarla deja la cuenta como estaba.
    const detail = await openTaskDrawer(page, name);
    await detail.getByRole('button', { name: 'Eliminar' }).click();
    await expect(detail).toBeHidden();
    await expect.poll(() => legendCount(mateo)).toBe(before);
  });
});
