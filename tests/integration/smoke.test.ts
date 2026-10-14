import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type EphemeralPocketBase, startPocketBase } from './helpers/pb';

// Smoke de la Fase 0: un PocketBase efímero por suite responde y tiene su superuser.
// La Fase 2 extiende el helper con seed y agrega la matriz de permisos.
describe('integration (smoke)', () => {
  let pb: EphemeralPocketBase;

  beforeAll(async () => {
    pb = await startPocketBase();
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('responde /api/health', async () => {
    const res = await fetch(`${pb.url}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { code: number };
    expect(body.code).toBe(200);
  });

  it('el superuser creado por el helper puede autenticarse', async () => {
    const res = await fetch(`${pb.url}/api/collections/_superusers/auth-with-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: pb.superuserEmail, password: pb.superuserPassword }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token?: string };
    expect(body.token).toBeTypeOf('string');
  });
});
