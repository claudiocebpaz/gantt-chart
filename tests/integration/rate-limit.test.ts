import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, expectStatus, login, newClient, superuserClient } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

// Rate limiting con límites reales chicos (AGENTS §5: activado, sobre todo en login y reset).
// El setup corre con los límites holgados del helper; después se reinicia con los chicos, así los
// contadores arrancan en cero y el setup no consume cupo.
describe('rate limiting', () => {
  let pb: EphemeralPocketBase;
  const email = `rl-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const password = 'test-password-rate-limit';

  beforeAll(async () => {
    pb = await startPb();
    const su = await superuserClient(pb);
    await createUser(pb, su, { role: 'member', email, password });
    pb = await pb.restart({
      env: {
        RATE_LIMIT_AUTH_MAX: '3',
        RATE_LIMIT_AUTH_DURATION: '60',
        RATE_LIMIT_RESET_MAX: '2',
        RATE_LIMIT_RESET_DURATION: '60',
        RATE_LIMIT_API_MAX: '8',
        RATE_LIMIT_API_DURATION: '60',
      },
    });
  });

  afterAll(async () => {
    await pb?.stop();
  });

  // Cada test usa una regla distinta, y PocketBase aplica a cada request solo la regla más
  // específica que le corresponde: los contadores no se pisan entre tests.

  it('login (*:auth): con máximo 3, el intento 4 da 429 aunque la contraseña sea correcta', async () => {
    const users = newClient(pb.url).collection('users');
    for (let i = 0; i < 3; i += 1) {
      await expectStatus(users.authWithPassword(email, 'contraseña-equivocada'), 400);
    }
    await expectStatus(users.authWithPassword(email, password), 429);
    await expectStatus(users.authWithPassword(email, password), 429);
  });

  it('requestPasswordReset (*:requestPasswordReset): con máximo 2, el pedido 3 da 429', async () => {
    // Un email inexistente igual responde 204 (PocketBase no revela si existe) y no manda mail.
    const users = newClient(pb.url).collection('users');
    await users.requestPasswordReset('nadie-1@test.local');
    await users.requestPasswordReset('nadie-2@test.local');
    await expectStatus(users.requestPasswordReset('nadie-3@test.local'), 429);
  });

  it('el límite general (/api/) también corta: con máximo 8, la request 9 da 429', async () => {
    let limited = 0;
    let okCount = 0;
    for (let i = 0; i < 12; i += 1) {
      const res = await fetch(`${pb.url}/api/health`);
      if (res.status === 429) limited += 1;
      else if (res.ok) okCount += 1;
    }
    // El sondeo de /api/health del arranque (helper) ya gastó parte del cupo de 8.
    expect(okCount).toBeGreaterThanOrEqual(1);
    expect(okCount).toBeLessThanOrEqual(8);
    expect(okCount + limited).toBe(12);
    expect(limited).toBeGreaterThanOrEqual(4);
  });

  it('el límite es por IP: ahora hasta un login correcto de otro cliente da 429', async () => {
    await expectStatus(login(pb.url, email, password), 429);
  });
});
