import { execFileSync } from 'node:child_process';
import { chromium, type FullConfig } from '@playwright/test';
import PocketBase from 'pocketbase';
import { createUser } from './helpers/pb';
import { authFile, BASE_URL, FOREIGN_PROJECT, SUPERUSER, USERS, type UserKey } from './helpers/env';
import { loginAs } from './helpers/login';
import { clearMailbox } from './helpers/mailpit';

/**
 * Carga los datos de e2e sobre la imagen de producción, que arranca vacía:
 *  1. el seed del repo (admin, Mateo, Valentina y "Lanzamiento sitio web"), con contraseñas propias de e2e;
 *  2. un proyecto ajeno (de otra persona, sin Mateo);
 *  3. un login por usuario, guardado como storageState (evita el rate limit de login).
 * Es idempotente: se puede correr dos veces contra la misma instancia.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  execFileSync('node', ['scripts/seed.ts'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PB_URL: BASE_URL,
      PB_SUPERUSER_EMAIL: SUPERUSER.email,
      PB_SUPERUSER_PASSWORD: SUPERUSER.password,
      SEED_ADMIN_EMAIL: USERS.admin.email,
      SEED_ADMIN_PASSWORD: USERS.admin.password,
      SEED_MEMBER_PASSWORD: USERS.mateo.password,
    },
  });

  const pb = new PocketBase(BASE_URL);
  pb.autoCancellation(false);
  await pb.collection('_superusers').authWithPassword(SUPERUSER.email, SUPERUSER.password);

  const outsider = await createUser(pb, USERS.outsider);

  const foreign = await pb.collection('projects').getList(1, 1, { filter: pb.filter('name = {:name}', { name: FOREIGN_PROJECT }) });
  if (foreign.items.length === 0) {
    await pb.collection('projects').create({
      name: FOREIGN_PROJECT,
      description: 'Proyecto de otra persona: Mateo no es miembro.',
      owner: outsider.id,
      members: [outsider.id],
      archived: false,
    });
  }

  // Casilla vacía: los specs buscan los mails de su propia corrida.
  await clearMailbox();

  const browser = await chromium.launch();
  try {
    for (const key of ['admin', 'mateo'] satisfies UserKey[]) {
      const context = await browser.newContext({
        baseURL: BASE_URL,
        locale: config.projects[0]?.use.locale ?? 'es-AR',
      });
      const page = await context.newPage();
      await loginAs(page, key);
      await context.storageState({ path: authFile(key) });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
