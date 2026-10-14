import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Clave de cifrado fija de test (exactamente 32 caracteres). */
export const TEST_ENCRYPTION_KEY = 'test-only-encryption-key-32chars';

export interface EphemeralPocketBase {
  /** URL base, p. ej. http://127.0.0.1:41234 */
  url: string;
  superuserEmail: string;
  superuserPassword: string;
  /** Directorio de datos temporal (se borra en stop()). */
  dataDir: string;
  /** Salida acumulada del proceso (útil para diagnosticar fallos). */
  logs: () => string;
  stop: () => Promise<void>;
}

export interface StartPocketBaseOptions {
  /** Variables de entorno extra o que pisan los defaults de test. */
  env?: Record<string, string>;
  superuserEmail?: string;
  superuserPassword?: string;
  /** Tiempo máximo de espera de /api/health, en ms. */
  startTimeoutMs?: number;
}

/** Pide al SO un puerto TCP libre en 127.0.0.1. */
export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (address === null || typeof address === 'string') {
        srv.close();
        reject(new Error('No se pudo obtener un puerto libre'));
        return;
      }
      const { port } = address;
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(
  url: string,
  proc: ChildProcess,
  timeoutMs: number,
  logs: () => string,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`PocketBase terminó antes de estar sano (código ${proc.exitCode}).\n${logs()}`);
    }
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // Todavía no escucha: reintentar.
    }
    await sleep(100);
  }
  throw new Error(`PocketBase no respondió /api/health en ${timeoutMs} ms.\n${logs()}`);
}

/**
 * Lanza un PocketBase efímero para una suite de integración:
 * binario de PB_BIN, datos en un directorio temporal (tmpfs en compose.test), puerto libre,
 * migraciones y hooks del repo, sin automigrate y con settings cifrados.
 * Espera /api/health, crea el superuser y devuelve cómo hablarle y cómo apagarlo.
 */
export async function startPocketBase(options: StartPocketBaseOptions = {}): Promise<EphemeralPocketBase> {
  const bin = process.env.PB_BIN ?? '/usr/local/bin/pocketbase';
  const superuserEmail = options.superuserEmail ?? 'superuser@test.local';
  const superuserPassword = options.superuserPassword ?? 'test-superuser-password';
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const dataDir = await mkdtemp(join(tmpdir(), 'gantt-pm-pb-'));

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    APP_NAME: 'Gantt PM',
    APP_URL: url,
    PB_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
    SMTP_ENABLED: 'true',
    SMTP_HOST: process.env.SMTP_HOST ?? 'mailpit',
    SMTP_PORT: process.env.SMTP_PORT ?? '1025',
    SMTP_USERNAME: '',
    SMTP_PASSWORD: '',
    SMTP_TLS: 'false',
    SMTP_AUTH_METHOD: 'PLAIN',
    MAIL_SENDER_NAME: 'Gantt PM',
    MAIL_SENDER_ADDRESS: 'no-reply@test.local',
    ...options.env,
  };

  const commonFlags = [
    `--dir=${dataDir}`,
    `--migrationsDir=${join(REPO_ROOT, 'pb_migrations')}`,
    `--hooksDir=${join(REPO_ROOT, 'pb_hooks')}`,
    '--encryptionEnv=PB_ENCRYPTION_KEY',
  ];

  let output = '';
  const logs = () => output;

  const proc = spawn(
    bin,
    ['serve', `--http=127.0.0.1:${port}`, ...commonFlags, '--automigrate=false', '--hooksWatch=false'],
    { env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  proc.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  proc.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  const exited = new Promise<void>((resolve) => {
    proc.once('exit', () => resolve());
  });

  const stop = async () => {
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill('SIGTERM');
      const killTimer = setTimeout(() => proc.kill('SIGKILL'), 5_000);
      await exited;
      clearTimeout(killTimer);
    }
    await rm(dataDir, { recursive: true, force: true });
  };

  try {
    await waitForHealth(url, proc, options.startTimeoutMs ?? 30_000, logs);
    await execFileAsync(bin, ['superuser', 'upsert', superuserEmail, superuserPassword, ...commonFlags], {
      env,
    });
  } catch (error) {
    await stop();
    throw error;
  }

  return { url, superuserEmail, superuserPassword, dataDir, logs, stop };
}
