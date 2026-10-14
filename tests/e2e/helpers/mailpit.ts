import { expect } from '@playwright/test';
import { BASE_URL, MAILPIT_URL } from './env';

// API de Mailpit v1.31: GET /api/v1/search?query=... y GET /api/v1/message/{ID}.
interface SearchResponse {
  messages: { ID: string; Subject: string; Created: string }[];
}
export interface MailMessage {
  ID: string;
  Subject: string;
  Text: string;
  HTML: string;
}

/** Borra todos los mails de la casilla. */
export async function clearMailbox(): Promise<void> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Mailpit no vació la casilla: ${res.status}`);
}

/** Espera (con polling) un mail para `to` cuyo asunto contenga `subject` y devuelve el mensaje completo. */
export async function waitForMail(to: string, subject: string): Promise<MailMessage> {
  let id = '';
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
        const body = (await res.json()) as SearchResponse;
        id = body.messages.find((m) => m.Subject.includes(subject))?.ID ?? '';
        return id;
      },
      { message: `mail "${subject}" para ${to}`, timeout: 20_000 },
    )
    .not.toBe('');
  const res = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`);
  return (await res.json()) as MailMessage;
}

/**
 * Primer link a /reset-password del mail, con el host reemplazado por E2E_BASE_URL
 * (APP_URL puede diferir del host por el que llega el navegador).
 */
export function extractResetLink(mail: MailMessage): string {
  const match = /https?:\/\/[^\s"'<>()]+\/reset-password[^\s"'<>()]*/.exec(`${mail.Text}\n${mail.HTML}`);
  if (!match) throw new Error(`El mail "${mail.Subject}" no tiene un link a /reset-password.`);
  const link = new URL(match[0].replaceAll('&amp;', '&'));
  const base = new URL(BASE_URL);
  link.protocol = base.protocol;
  link.host = base.host;
  return link.toString();
}
