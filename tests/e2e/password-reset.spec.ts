import { expect, test } from '@playwright/test';
import { login } from './helpers/login';
import { createUser, superuserClient } from './helpers/pb';
import { extractResetLink, waitForMail } from './helpers/mailpit';

// Usuario propio de este spec, único por corrida: cambiar su contraseña no afecta a los otros specs y PocketBase no
// manda otro mail de reset a la misma cuenta dentro de los 2 minutos.
const user = { email: `reset.${Date.now()}@example.com`, password: 'reset-inicial-1234', name: 'Rosa Reset' };
const NEW_PASSWORD = 'reset-nueva-5678';

test('olvidé mi contraseña: mail en Mailpit, link, contraseña nueva y login con ella', async ({ page }) => {
  await createUser(await superuserClient(), user);

  await page.goto('/login');
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperá tu contraseña' })).toBeVisible();

  await page.getByLabel('Email').fill(user.email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('heading', { name: 'Revisá tu correo' })).toBeVisible();

  const mail = await waitForMail(user.email, 'elegí tu contraseña');
  await page.goto(extractResetLink(mail));
  await expect(page.getByRole('heading', { name: 'Elegí una contraseña nueva' })).toBeVisible();

  await page.getByLabel(/^Contraseña nueva/).fill(NEW_PASSWORD);
  await page.getByLabel(/^Repetí la contraseña/).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();

  await expect(page).toHaveURL(/\/login\?reset=ok/);
  await expect(page.getByText('Listo, ya podés ingresar con tu nueva contraseña.')).toBeVisible();

  // La contraseña vieja ya no sirve; la nueva sí.
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel(/^Contraseña/).fill(user.password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('El email o la contraseña no son correctos.')).toBeVisible();

  await login(page, user.email, NEW_PASSWORD);
  await expect(page.getByRole('heading', { name: 'Proyectos', level: 1 })).toBeVisible();
});
