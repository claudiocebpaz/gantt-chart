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

/**
 * Entorno de la app que el helper pasa por defecto a cada PocketBase efímero.
 *
 * Los rate limits son holgados a propósito: todos los clientes de un test salen de 127.0.0.1 y
 * comparten contadores. Para testear el rate limiting, pasá los valores en `env` (o `null` para
 * que la variable no exista y apliquen los DEFAULTS de la migración: 300/10 s, 10/60 s, 10/300 s).
 * SMTP_HOST y SMTP_PORT se toman del proceso si están (en compose.test apuntan a Mailpit).
 */
export const TEST_ENV_DEFAULTS: Readonly<Record<string, string>> = {
  APP_NAME: 'Gantt PM',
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
  BACKUPS_CRON: '0 3 * * *',
  BACKUPS_MAX_KEEP: '7',
  RATE_LIMIT_API_MAX: '100000',
  RATE_LIMIT_API_DURATION: '10',
  RATE_LIMIT_AUTH_MAX: '10000',
  RATE_LIMIT_AUTH_DURATION: '60',
  RATE_LIMIT_RESET_MAX: '10000',
  RATE_LIMIT_RESET_DURATION: '60',
  TRUSTED_PROXY_HEADERS: '',
  BATCH_MAX_REQUESTS: '200',
  BATCH_TIMEOUT: '10',
};

/**
 * Variables que pisan a TEST_ENV_DEFAULTS. `null` (o `undefined`) borra la variable del entorno
 * del proceso: sirve para probar "variable no definida" (la migración usa sus defaults y el hook
 * conserva lo guardado).
 */
export type EnvOverrides = Readonly<Record<string, string | null | undefined>>;

export interface EphemeralPocketBase {
  /** URL base, p. ej. http://127.0.0.1:41234 */
  url: string;
  port: number;
  superuserEmail: string;
  superuserPassword: string;
  /** Directorio de datos temporal (se borra en stop(), salvo con keepData). */
  dataDir: string;
  /** Variables de la app con las que corre este proceso (defaults de test + overrides). */
  env: Readonly<Record<string, string>>;
  /** Salida acumulada del proceso (útil para diagnosticar fallos). */
  logs: () => string;
  /** Apaga el proceso. Por defecto borra el directorio de datos. */
  stop: (options?: { keepData?: boolean }) => Promise<void>;
  /**
   * Apaga y vuelve a arrancar sobre los mismos datos y el mismo puerto (corren de nuevo el hook
   * de settings y las migraciones pendientes). `env` se suma a los overrides anteriores.
   * Devuelve la instancia nueva: la anterior queda apagada.
   */
  restart: (options?: { env?: EnvOverrides }) => Promise<EphemeralPocketBase>;
}

export interface StartPbOptions {
  /** Variables que pisan (o con null, quitan) las de TEST_ENV_DEFAULTS. APP_URL por defecto es `url`. */
  env?: EnvOverrides;
  /** Reusar un directorio de datos existente en lugar de uno temporal nuevo. */
  dataDir?: string;
  /** Puerto fijo; por defecto, uno libre. */
  port?: number;
  superuserEmail?: string;
  superuserPassword?: string;
  /** Tiempo máximo de espera de /api/health, en ms. */
  startTimeoutMs?: number;
}

/** @deprecated Usar StartPbOptions. */
export type StartPocketBaseOptions = StartPbOptions;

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

function buildEnv(url: string, overrides: EnvOverrides): { processEnv: NodeJS.ProcessEnv; appEnv: Record<string, string> } {
  const appEnv: Record<string, string> = { ...TEST_ENV_DEFAULTS, APP_URL: url };
  const processEnv: NodeJS.ProcessEnv = { ...process.env, ...appEnv };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === null || value === undefined) {
      delete appEnv[key];
      delete processEnv[key];
    } else {
      appEnv[key] = value;
      processEnv[key] = value;
    }
  }
  return { processEnv, appEnv };
}

/**
 * Lanza un PocketBase efímero para una suite de integración:
 * binario de PB_BIN, datos en un directorio temporal (tmpfs en compose.test), puerto libre,
 * migraciones y hooks del repo, sin automigrate y con settings cifrados.
 * Crea el superuser (antes de `serve`, ver abajo), espera /api/health y devuelve cómo hablarle,
 * reiniciarlo y apagarlo.
 *
 * Arranca vacío (solo schema y settings): para actores y datos, ver `createFixture` en
 * ./fixtures.ts.
 */
export async function startPb(options: StartPbOptions = {}): Promise<EphemeralPocketBase> {
  const bin = process.env.PB_BIN ?? '/usr/local/bin/pocketbase';
  const superuserEmail = options.superuserEmail ?? 'superuser@test.local';
  const superuserPassword = options.superuserPassword ?? 'test-superuser-password';
  const port = options.port ?? (await getFreePort());
  const url = `http://127.0.0.1:${port}`;
  const dataDir = options.dataDir ?? (await mkdtemp(join(tmpdir(), 'gantt-pm-pb-')));
  const overrides = options.env ?? {};
  const { processEnv, appEnv } = buildEnv(url, overrides);

  const commonFlags = [
    `--dir=${dataDir}`,
    `--migrationsDir=${join(REPO_ROOT, 'pb_migrations')}`,
    `--hooksDir=${join(REPO_ROOT, 'pb_hooks')}`,
    '--encryptionEnv=PB_ENCRYPTION_KEY',
  ];

  // El superuser se crea ANTES de `serve`, y el orden importa: si `serve` arranca sin ningún
  // superuser, PocketBase (apis/installer.go) abre el link del instalador en el navegador del
  // host (en macOS, una pestaña por suite). `superuser upsert` funciona sobre un pb_data vacío
  // porque aplica antes las migraciones de sistema; las de la app las corre después `serve`.
  // También corre en cada restart (es idempotente), así ningún arranque queda sin superuser.
  // Ojo: el upsert carga el JSVM, así que el hook de settings corre también acá.
  try {
    await execFileAsync(bin, ['superuser', 'upsert', superuserEmail, superuserPassword, ...commonFlags], {
      env: processEnv,
    });
  } catch (error) {
    if (options.dataDir === undefined) await rm(dataDir, { recursive: true, force: true });
    throw error;
  }

  let output = '';
  const logs = () => output;

  const proc = spawn(
    bin,
    ['serve', `--http=127.0.0.1:${port}`, ...commonFlags, '--automigrate=false', '--hooksWatch=false'],
    { env: processEnv, stdio: ['ignore', 'pipe', 'pipe'] },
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

  const stop = async (stopOptions: { keepData?: boolean } = {}) => {
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill('SIGTERM');
      const killTimer = setTimeout(() => proc.kill('SIGKILL'), 5_000);
      await exited;
      clearTimeout(killTimer);
    }
    if (!stopOptions.keepData) {
      await rm(dataDir, { recursive: true, force: true });
    }
  };

  const restart = async (restartOptions: { env?: EnvOverrides } = {}) => {
    await stop({ keepData: true });
    return startPb({
      ...options,
      port,
      dataDir,
      superuserEmail,
      superuserPassword,
      env: { ...overrides, ...restartOptions.env },
    });
  };

  try {
    await waitForHealth(url, proc, options.startTimeoutMs ?? 30_000, logs);
  } catch (error) {
    await stop({ keepData: options.dataDir !== undefined });
    throw error;
  }

  return { url, port, superuserEmail, superuserPassword, dataDir, env: appEnv, logs, stop, restart };
}

/** Alias histórico de la Fase 0 (smoke test). */
export const startPocketBase = startPb;
