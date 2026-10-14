import type PocketBase from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { superuserClient } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

interface SettingsShape {
  meta: { appName: string; appURL: string; senderName: string; senderAddress: string; hideControls: boolean };
  smtp: { enabled: boolean; host: string; port: number; username: string; tls: boolean; authMethod: string };
  batch: { enabled: boolean; maxRequests: number; timeout: number };
  backups: { cron: string; cronMaxKeep: number };
  rateLimits: { enabled: boolean; rules: { label: string; audience: string; maxRequests: number; duration: number }[] };
  trustedProxy: { headers: string[] };
}

// Migración de settings (primer arranque) + hook settings_from_env.pb.js (cada arranque).
// La matriz completa de variables la cubre la Fase 2b; acá, el circuito básico y el restart.
describe('settings desde el entorno', () => {
  let pb: EphemeralPocketBase;
  let su: PocketBase;

  const getSettings = async () => (await su.settings.getAll()) as unknown as SettingsShape;

  beforeAll(async () => {
    pb = await startPb({
      env: {
        APP_NAME: 'Gantt Test',
        SMTP_HOST: 'smtp.test.local',
        SMTP_PORT: '2525',
        RATE_LIMIT_AUTH_MAX: '7',
        RATE_LIMIT_RESET_DURATION: '120',
        TRUSTED_PROXY_HEADERS: 'X-Forwarded-For, X-Real-IP',
        BACKUPS_CRON: '30 2 * * *',
        BATCH_MAX_REQUESTS: '150',
      },
    });
    su = await superuserClient(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('la migración aplica el entorno y los valores fijos', async () => {
    const settings = await getSettings();
    expect(settings.meta).toMatchObject({ appName: 'Gantt Test', appURL: pb.url, hideControls: true });
    expect(settings.smtp).toMatchObject({ enabled: true, host: 'smtp.test.local', port: 2525, tls: false });
    expect(settings.batch).toMatchObject({ enabled: true, maxRequests: 150, timeout: 10 });
    expect(settings.backups).toMatchObject({ cron: '30 2 * * *', cronMaxKeep: 7 });
    expect(settings.trustedProxy.headers).toEqual(['X-Forwarded-For', 'X-Real-IP']);
    expect(settings.rateLimits.enabled).toBe(true);
    expect(settings.rateLimits.rules).toEqual([
      { label: '*:auth', audience: '', maxRequests: 7, duration: 60 },
      { label: '*:requestPasswordReset', audience: '', maxRequests: 10000, duration: 120 },
      { label: '/api/', audience: '', maxRequests: 100000, duration: 10 },
    ]);
  });

  it('al reiniciar, el hook aplica lo definido y conserva lo que no está definido', async () => {
    pb = await pb.restart({
      env: {
        APP_NAME: 'Gantt Reiniciado',
        RATE_LIMIT_AUTH_MAX: '9',
        TRUSTED_PROXY_HEADERS: '',
        // Sin definir: se conserva lo guardado (30 2 * * * y 150).
        BACKUPS_CRON: null,
        BATCH_MAX_REQUESTS: null,
      },
    });
    su = await superuserClient(pb);

    const settings = await getSettings();
    expect(settings.meta.appName).toBe('Gantt Reiniciado');
    expect(settings.trustedProxy.headers).toEqual([]);
    expect(settings.backups.cron).toBe('30 2 * * *');
    expect(settings.batch.maxRequests).toBe(150);
    expect(settings.rateLimits.rules[0]).toEqual({ label: '*:auth', audience: '', maxRequests: 9, duration: 60 });
  });

  it('users: plantilla de reset en español hacia /reset-password y auth solo con email y contraseña', async () => {
    const users = await su.collections.getOne('users');
    const auth = users as unknown as {
      passwordAuth: { enabled: boolean; identityFields: string[] };
      otp: { enabled: boolean };
      mfa: { enabled: boolean };
      oauth2: { enabled: boolean };
      authAlert: { enabled: boolean };
      authRule: string;
      resetPasswordTemplate: { subject: string; body: string };
    };
    expect(auth.passwordAuth).toMatchObject({ enabled: true, identityFields: ['email'] });
    expect(auth.otp.enabled).toBe(false);
    expect(auth.mfa.enabled).toBe(false);
    expect(auth.oauth2.enabled).toBe(false);
    expect(auth.authAlert.enabled).toBe(false);
    expect(auth.authRule).toBe('disabled = false');
    expect(auth.resetPasswordTemplate.subject).toContain('{APP_NAME}');
    expect(auth.resetPasswordTemplate.body).toContain('{APP_URL}/reset-password?token={TOKEN}');
  });
});
