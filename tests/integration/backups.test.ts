import type PocketBase from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Fixture, createFixture, expectStatus, superuserClient } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

describe('backups', () => {
  let pb: EphemeralPocketBase;
  let su: PocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb({ env: { BACKUPS_CRON: '15 4 * * *', BACKUPS_MAX_KEEP: '3' } });
    su = await superuserClient(pb);
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('el superuser crea un backup (zip) y queda listable y descargable', async () => {
    await su.backups.create('prueba_backup.zip');
    const list = await su.backups.getFullList();
    const entry = list.find((b) => b.key === 'prueba_backup.zip');
    expect(entry, JSON.stringify(list)).toBeDefined();
    expect(entry!.size).toBeGreaterThan(0);

    const fileToken = await su.files.getToken();
    const res = await fetch(su.backups.getDownloadURL(fileToken, 'prueba_backup.zip'));
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    // Un zip empieza con "PK".
    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('PK');
    expect(bytes.length).toBe(entry!.size);
  });

  it('el backup se puede borrar (superuser)', async () => {
    await su.backups.create('descartable.zip');
    await su.backups.delete('descartable.zip');
    expect((await su.backups.getFullList()).some((b) => b.key === 'descartable.zip')).toBe(false);
  });

  it('solo el superuser maneja backups: admin, member y anónimo reciben 401/403', async () => {
    const statusOf = (p: Promise<unknown>) =>
      p.then(
        () => 0,
        (e: { status: number }) => e.status,
      );
    for (const client of [fx.admin.client, fx.member.client, fx.anon]) {
      expect([401, 403]).toContain(await statusOf(client.backups.create('intruso.zip')));
      expect([401, 403]).toContain(await statusOf(client.backups.getFullList()));
    }
    await expectStatus(fx.admin.client.backups.delete('prueba_backup.zip'), 403);
  });

  it('BACKUPS_CRON y BACKUPS_MAX_KEEP quedan aplicados en los settings', async () => {
    const settings = (await su.settings.getAll()) as unknown as { backups: { cron: string; cronMaxKeep: number } };
    expect(settings.backups).toMatchObject({ cron: '15 4 * * *', cronMaxKeep: 3 });
  });
});
