import { expect, type Page } from '@playwright/test';
import { USERS, type UserKey } from './env';

/** Login por la UI. Lo usan el global-setup (una vez por usuario) y los specs que prueban el login en sí. */
export async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Contraseña/).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

export async function loginAs(page: Page, user: UserKey): Promise<void> {
  await login(page, USERS[user].email, USERS[user].password);
}
