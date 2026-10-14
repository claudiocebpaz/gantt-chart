import { expect, type Locator, type Page } from '@playwright/test';
import { SEED_PROJECT } from './env';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Abre un proyecto desde /projects (por su tarjeta) y espera a que cargue su grilla. */
export async function openProject(page: Page, name: string = SEED_PROJECT): Promise<void> {
  await page.goto('/projects');
  await page.getByRole('link', { name: new RegExp(escapeRegExp(name)) }).first().click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByRole('row').nth(1)).toBeVisible();
}

/**
 * Fila de una tarea (no fase) en la grilla del Gantt o en la Lista. El nombre accesible de la fila arranca con el
 * nombre de la tarea; el espacio final evita confundir "Diseño" con "Diseño visual".
 */
export function taskRow(page: Page, name: string): Locator {
  return page.getByRole('row', { name: new RegExp(`^${escapeRegExp(name)} `) });
}

/** Inicio y fin (inclusivo) como los muestra la grilla, p. ej. ["5 oct", "8 oct"]. Sirve en el Gantt y en la Lista. */
export async function rowDates(row: Locator): Promise<[string, string]> {
  const cells = row.getByRole('gridcell');
  return [await cells.nth(2).innerText(), await cells.nth(3).innerText()];
}

/** Corre `days` días un texto de fecha de la grilla ("30 sep" + 2 = "2 oct"). Solo aritmética de calendario. */
export function shiftGridDate(text: string, days: number): string {
  const [day, month] = text.trim().split(' ');
  const monthIndex = MONTHS.indexOf(month ?? '');
  if (!day || monthIndex < 0) throw new Error(`Fecha de grilla inesperada: "${text}"`);
  const moved = new Date(Date.UTC(2024, monthIndex, Number(day) + days)); // 2024: bisiesto, no rompe el 29 feb
  return `${moved.getUTCDate()} ${MONTHS[moved.getUTCMonth()]}`;
}

/** "dd/mm/aaaa" -> Date UTC, y de vuelta. Los DateInput del drawer se tipean en ese formato. */
export function addDaysToInput(value: string, days: number): string {
  const [dd, mm, yyyy] = value.split('/').map(Number);
  const moved = new Date(Date.UTC(yyyy ?? 0, (mm ?? 1) - 1, (dd ?? 1) + days));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(moved.getUTCDate())}/${pad(moved.getUTCMonth() + 1)}/${moved.getUTCFullYear()}`;
}

/** Abre el drawer de una tarea con doble clic sobre su nombre en la grilla del Gantt. */
export async function openTaskDrawer(page: Page, name: string): Promise<Locator> {
  await taskRow(page, name).getByRole('gridcell').first().dblclick();
  const drawer = page.getByRole('dialog', { name: /^Detalle de/ });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByLabel('Nombre')).toHaveValue(name);
  return drawer;
}
