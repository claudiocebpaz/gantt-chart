// Datos fijos del entorno e2e (compose.test.yml + seed). Los usa el global-setup y los specs.

export const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8090';
export const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://mailpit:8025';

export const SUPERUSER = {
  email: process.env.PB_SUPERUSER_EMAIL ?? 'superuser@test.local',
  password: process.env.PB_SUPERUSER_PASSWORD ?? 'test-superuser-password',
};

export const SEED_PROJECT = 'Lanzamiento sitio web';
export const FOREIGN_PROJECT = 'Proyecto ajeno e2e';

export const USERS = {
  admin: { email: 'admin@example.com', password: 'admin-e2e-1234', name: 'Laura Gómez' },
  mateo: { email: 'mateo.rojas@example.com', password: 'member-e2e-1234', name: 'Mateo Rojas' },
  /** Dueña del proyecto ajeno: no comparte ningún proyecto con Mateo. */
  outsider: { email: 'ajena.e2e@example.com', password: 'ajena-e2e-1234', name: 'Ana Ajena' },
} as const;

export type UserKey = keyof typeof USERS;

/** Estado de sesión guardado por el global-setup (un login por usuario). */
export const authFile = (user: UserKey): string => `test-results/auth/${user}.json`;
