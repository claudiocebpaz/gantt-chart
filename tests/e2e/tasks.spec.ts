import { expect, test } from '@playwright/test';
import { authFile } from './helpers/env';
import { openProject, taskRow } from './helpers/project';

test.describe('admin', () => {
  test.use({ storageState: authFile('admin') });

  test('crear una tarea con la toolbar, editarla en el drawer y eliminarla', async ({ page }) => {
    const name = `Tarea e2e ${Date.now()}`;
    await openProject(page);

    // Crear: la tarea nueva queda seleccionada y se abre el drawer con el nombre seleccionado.
    await page.getByRole('toolbar', { name: 'Acciones del proyecto' }).getByRole('button', { name: 'Nueva tarea' }).click();
    const drawer = page.getByRole('dialog', { name: 'Detalle de la tarea' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByLabel('Nombre')).toHaveValue('Nueva tarea');
    await expect(drawer.getByLabel('Nombre')).toBeFocused();

    // Editar: nombre, responsable y avance, en un solo Guardar.
    await drawer.getByLabel('Nombre').fill(name);
    await drawer.getByLabel('Responsable').click();
    // Las opciones del selector de SVAR no tienen rol ARIA: se buscan por la clase propia de /src/ui.
    await page.locator('.app-user-option', { hasText: 'Mateo Rojas' }).click();
    await drawer.getByRole('spinbutton', { name: 'Avance' }).fill('40');
    await drawer.getByRole('button', { name: 'Guardar' }).click();
    await expect(drawer).toBeHidden();

    await page.getByRole('button', { name: 'Lista' }).click();
    const row = taskRow(page, name);
    await expect(row).toBeVisible();
    await expect(row.getByRole('gridcell', { name: 'Mateo Rojas' })).toBeVisible();
    await expect(row.getByRole('progressbar', { name: `Avance de «${name}»` })).toBeVisible();
    await expect(row.getByText('40%')).toBeVisible();

    // Limpieza: eliminar (queda en el historial) para no ensuciar el proyecto de los otros specs.
    await row.getByRole('gridcell', { name: 'Tarea', exact: true }).dblclick();
    const detail = page.getByRole('dialog', { name: 'Detalle de la tarea' });
    await expect(detail.getByLabel('Nombre')).toHaveValue(name);
    await detail.getByRole('button', { name: 'Eliminar' }).click();
    await expect(detail).toBeHidden();
    await expect(taskRow(page, name)).toHaveCount(0);
  });
});

test.describe('member', () => {
  test.use({ storageState: authFile('mateo') });

  test('Mis tareas muestra las asignadas a Mateo y no las de otros', async ({ page }) => {
    await page.goto('/my-tasks');
    await expect(page.getByRole('heading', { name: 'Mis tareas', level: 1 })).toBeVisible();

    // Del seed, abiertas y de Mateo: Maqueta y CMS. "Formulario de contacto" es de Valentina.
    await expect(page.getByRole('link', { name: /^Maqueta HTML y CSS, en la fase Desarrollo/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Integración del CMS, en la fase Desarrollo/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Formulario de contacto/ })).toHaveCount(0);

    // La fila lleva al proyecto con la tarea seleccionada.
    await page.getByRole('link', { name: /^Maqueta HTML y CSS/ }).click();
    await expect(page).toHaveURL(/\/projects\/\w+\?.*task=\w+/);
    await expect(page.getByRole('heading', { name: 'Lanzamiento sitio web', level: 1 })).toBeVisible();
  });
});
