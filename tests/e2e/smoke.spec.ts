import { expect, test } from '@playwright/test';

// Smoke de la Fase 0 contra la imagen de producción. La Fase 7 agrega los flujos completos.

test('PocketBase responde /api/health', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { code: number };
  expect(body.code).toBe(200);
});

test('/ sirve la SPA', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Gantt PM' })).toBeVisible();
});

test('las rutas de la SPA sin archivo caen en index.html', async ({ page }) => {
  const res = await page.goto('/projects/x');
  expect(res?.status()).toBe(200);
  await expect(page.locator('#root')).toBeAttached();
});
