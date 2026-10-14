import { ClientResponseError } from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, expectStatus, login, newClient, superuserClient } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

// Reset de contraseña de punta a punta: el mail sale por SMTP a Mailpit, se lee por su API
// (v1.31: GET /api/v1/search?query=... y GET /api/v1/message/{ID}), se extrae el token del link
// y se confirma. En Docker: MAILPIT_URL=http://mailpit:8025 y SMTP_HOST=mailpit (compose.test).
// En el host: MAILPIT_URL=http://127.0.0.1:18025, SMTP_HOST=127.0.0.1 y SMTP_PORT=11025.
const MAILPIT_URL = process.env.MAILPIT_URL;

if (!MAILPIT_URL) {
  console.warn(
    '[password-reset] SALTEADO: falta MAILPIT_URL (p. ej. http://mailpit:8025). ' +
      'Estos tests necesitan un Mailpit alcanzable y SMTP_HOST/SMTP_PORT apuntando a él.',
  );
}

interface MailpitMessage {
  ID: string;
}

const unique = () => Math.random().toString(36).slice(2, 10);

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function search(to: string): Promise<MailpitMessage[]> {
  const base = MAILPIT_URL!.replace(/\/$/, '');
  const res = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as { messages: MailpitMessage[] }).messages;
}

async function waitForMail(to: string): Promise<{ subject: string; text: string; html: string }> {
  const base = MAILPIT_URL!.replace(/\/$/, '');
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const first = (await search(to))[0];
    if (first) {
      const msg = await fetch(`${base}/api/v1/message/${first.ID}`);
      expect(msg.status).toBe(200);
      const body = (await msg.json()) as { Subject: string; Text: string; HTML: string };
      return { subject: body.Subject, text: body.Text, html: body.HTML };
    }
    await sleep(200);
  }
  throw new Error(`No llegó ningún mail para ${to} a Mailpit (${base}) en 15 s.`);
}

function jwtClaims(token: string): { exp: number } {
  const payload = token.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp: number };
}

describe.skipIf(!MAILPIT_URL)('reset de contraseña vía Mailpit', () => {
  let pb: EphemeralPocketBase;

  beforeAll(async () => {
    pb = await startPb({ env: { APP_NAME: 'Gantt PM' } });
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('pedir el reset manda un mail en español con el token; confirmarlo cambia la contraseña', async () => {
    const su = await superuserClient(pb);
    const email = `reset-${unique()}@test.local`;
    const oldPassword = 'contraseña-vieja-123';
    const newPassword = 'contraseña-nueva-456';
    await createUser(pb, su, { role: 'member', email, password: oldPassword, name: 'Ana Reset' });

    await newClient(pb.url).collection('users').requestPasswordReset(email);

    const mail = await waitForMail(email);
    expect(mail.subject).toBe('Gantt PM: elegí tu contraseña');
    expect(mail.text).toContain('Ana Reset');
    const prefix = `${pb.env.APP_URL}/reset-password?token=`;
    const start = mail.text.indexOf(prefix);
    expect(start, `El mail no trae el link a /reset-password:\n${mail.text}`).toBeGreaterThanOrEqual(0);
    const token = /^[A-Za-z0-9_.-]+/.exec(mail.text.slice(start + prefix.length))![0];
    expect(mail.html).toContain('/reset-password?token=');

    // Token de 24 h (decisión de la Fase 2a: el mismo mail sirve de invitación).
    const { exp } = jwtClaims(token);
    const remaining = exp - Date.now() / 1000;
    expect(remaining).toBeGreaterThan(24 * 60 * 60 - 120);
    expect(remaining).toBeLessThanOrEqual(24 * 60 * 60);

    await newClient(pb.url).collection('users').confirmPasswordReset(token, newPassword, newPassword);

    const fresh = await login(pb.url, email, newPassword);
    expect(fresh.authStore.isValid).toBe(true);
    const oldLogin = await login(pb.url, email, oldPassword).then(
      () => null,
      (e: unknown) => e,
    );
    expect(oldLogin).toBeInstanceOf(ClientResponseError);
    expect((oldLogin as ClientResponseError).status).toBe(400);

    // El token deja de servir una vez cambiada la contraseña.
    await expectStatus(
      newClient(pb.url).collection('users').confirmPasswordReset(token, 'otra-123456', 'otra-123456'),
      400,
    );
  });

  it('un email que no existe responde 204 y no manda ningún mail', async () => {
    const email = `nadie-${unique()}@test.local`;
    await newClient(pb.url).collection('users').requestPasswordReset(email);
    await sleep(1_000);
    expect(await search(email)).toHaveLength(0);
  });

  it('un usuario deshabilitado puede cambiar la contraseña pero sigue sin poder loguearse (403)', async () => {
    const su = await superuserClient(pb);
    const email = `off-${unique()}@test.local`;
    const user = await createUser(pb, su, { role: 'member', email });
    await su.collection('users').update(user.record.id, { disabled: true });
    await newClient(pb.url).collection('users').requestPasswordReset(email);
    const mail = await waitForMail(email);
    const token = /token=([A-Za-z0-9_.-]+)/.exec(mail.text)![1]!;
    await newClient(pb.url).collection('users').confirmPasswordReset(token, 'nueva-clave-789', 'nueva-clave-789');
    await expectStatus(login(pb.url, email, 'nueva-clave-789'), 403);
  });
});
