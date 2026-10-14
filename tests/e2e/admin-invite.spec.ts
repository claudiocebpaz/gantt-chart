import { expect, test } from '@playwright/test';
import { authFile } from './helpers/env';
import { extractResetLink, waitForMail } from './helpers/mailpit';

test.use({ storageState: authFile('admin') });

test('el admin crea un usuario y la invitación llega a Mailpit con un link para elegir contraseña', async ({ page }) => {
  const email = `invitada.${Date.now()}@example.com`;
  const name = 'Irene Invitada';

  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: 'Usuarios', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo usuario' }).click();

  const modal = page.getByRole('dialog');
  await modal.getByLabel(/^Nombre/).fill(name);
  await modal.getByLabel(/^Email/).fill(email);
  await modal.getByRole('button', { name: 'Crear y enviar invitación' }).click();

  await expect(page.getByRole('status').filter({ hasText: `Invitación enviada a ${email}.` })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: email })).toBeVisible();

  const mail = await waitForMail(email, 'elegí tu contraseña');
  expect(new URL(extractResetLink(mail)).searchParams.get('token')).toBeTruthy();
});
