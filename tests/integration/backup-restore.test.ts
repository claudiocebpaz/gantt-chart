import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { inflateRawSync } from 'node:zlib';
import type PocketBase from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ChangesetRecord,
  type Fixture,
  type LinkRecord,
  type ProjectRecord,
  type TaskRecord,
  type UserRecord,
  createFixture,
  expectStatus,
  login,
  superuserClient,
} from './helpers/fixtures';
import { type EnvOverrides, type EphemeralPocketBase, TEST_ENCRYPTION_KEY, getFreePort, startPb } from './helpers/pb';

/**
 * Restore de backups. El primer bloque prueba el procedimiento manual de docs/operacion.md
 * ("Restaurar un backup"):
 *
 *   1. Crear el backup (POST /api/backups) y descargar el zip.
 *   2. Parar PocketBase.
 *   3. Extraer el zip en un directorio de datos vacío.
 *   4. Arrancar un PocketBase NUEVO sobre ese directorio, con las mismas variables
 *      (en particular, la misma PB_ENCRYPTION_KEY).
 *
 * El segundo bloque prueba el restore por API (POST /api/backups/{key}/restore), que PocketBase
 * marca como experimental: verifica que sobrevive al re-exec del proceso.
 *
 * El zip se extrae con un lector mínimo en Node (node:zlib) en lugar de `unzip`: la imagen del
 * runner (node:22-bookworm-slim) no trae `unzip`. La imagen de producción (alpine) sí trae el
 * `unzip` de busybox, que es el que usa la guía.
 */

// --- Lector de zip mínimo (sin dependencias) --------------------------------------------------

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

interface ZipEntry {
  name: string;
  isDirectory: boolean;
  data: Buffer;
}

/** Lee todas las entradas de un zip (método 0 = stored o 8 = deflate; sin ZIP64 ni cifrado). */
function readZip(zip: Buffer): ZipEntry[] {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i -= 1) {
    if (zip.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('El archivo no es un zip válido (falta el fin del directorio central).');
  const total = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);

  const entries: ZipEntry[] = [];
  for (let n = 0; n < total; n += 1) {
    if (zip.readUInt32LE(offset) !== CENTRAL_SIGNATURE) throw new Error('Directorio central del zip corrupto.');
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    if (zip.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw new Error(`Cabecera local corrupta: ${name}`);
    const dataStart = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    const raw = zip.subarray(dataStart, dataStart + compressedSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`Método de compresión no soportado (${method}) en ${name}`);
    entries.push({ name, isDirectory: name.endsWith('/'), data });
  }
  return entries;
}

/** Extrae el zip en `destDir` (que tiene que existir). Rechaza rutas que se salgan del destino. */
async function extractZip(zipPath: string, destDir: string): Promise<string[]> {
  const root = resolve(destDir);
  const names: string[] = [];
  for (const entry of readZip(await readFile(zipPath))) {
    const target = resolve(root, entry.name);
    if (target !== root && !target.startsWith(root + sep)) throw new Error(`Ruta insegura en el zip: ${entry.name}`);
    if (entry.isDirectory) {
      await mkdir(target, { recursive: true });
    } else {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, entry.data);
    }
    names.push(entry.name);
  }
  return names;
}

// --- Utilidades de la suite ---------------------------------------------------------------------

/** PNG de 1×1 píxel: alcanza para que el backup incluya un archivo de storage. */
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  ),
);

async function snapshot(su: PocketBase) {
  const all = <T extends { id: string }>(collection: string) =>
    su.collection(collection).getFullList<T>({ sort: 'id' });
  return {
    users: await all<UserRecord>('users'),
    projects: await all<ProjectRecord>('projects'),
    tasks: await all<TaskRecord>('tasks'),
    links: await all<LinkRecord>('links'),
    changesets: await all<ChangesetRecord>('changesets'),
  };
}

async function downloadBackup(su: PocketBase, key: string, destPath: string): Promise<void> {
  const fileToken = await su.files.getToken();
  const res = await fetch(su.backups.getDownloadURL(fileToken, key));
  expect(res.status).toBe(200);
  await writeFile(destPath, new Uint8Array(await res.arrayBuffer()));
}

interface SettingsShape {
  meta: { appName: string; appURL: string; hideControls: boolean };
  backups: { cron: string; cronMaxKeep: number };
  batch: { enabled: boolean };
  rateLimits: { enabled: boolean; rules: { label: string }[] };
}

describe('restore de backup: procedimiento manual', () => {
  let origin: EphemeralPocketBase;
  let fx: Fixture;
  let before: Awaited<ReturnType<typeof snapshot>>;
  let avatarName: string;
  let zipPath: string;
  const dirsToClean: string[] = [];
  const restored: EphemeralPocketBase[] = [];

  /** Pasos 3 de la guía: un directorio de datos vacío con el zip extraído. */
  async function newDataDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'gantt-pm-restore-'));
    dirsToClean.push(dir);
    await extractZip(zipPath, dir);
    return dir;
  }

  /** Paso 4 de la guía: un PocketBase nuevo sobre ese directorio. */
  async function startRestored(dataDir: string, env: EnvOverrides = {}, port?: number): Promise<EphemeralPocketBase> {
    const pb = await startPb({ dataDir, env, ...(port === undefined ? {} : { port }) });
    restored.push(pb);
    return pb;
  }

  beforeAll(async () => {
    const workDir = await mkdtemp(join(tmpdir(), 'gantt-pm-backup-'));
    dirsToClean.push(workDir);
    zipPath = join(workDir, 'restore_test.zip');

    origin = await startPb({ env: { BACKUPS_CRON: '15 4 * * *', BACKUPS_MAX_KEEP: '3' } });
    const su = await superuserClient(origin);
    fx = await createFixture(origin);

    // Un archivo de storage (avatar) para verificar que el backup también lo lleva.
    const withAvatar = await fx.member.client
      .collection('users')
      .update<UserRecord>(fx.member.record.id, { avatar: new File([TINY_PNG], 'avatar.png', { type: 'image/png' }) });
    avatarName = withAvatar.avatar;
    expect(avatarName).toMatch(/\.png$/);

    // Pasos 1 y 2: backup por API como superuser, descarga del zip y parada del PocketBase original.
    before = await snapshot(su);
    await su.backups.create('restore_test.zip');
    await downloadBackup(su, 'restore_test.zip', zipPath);
    await origin.stop();
  });

  afterAll(async () => {
    for (const pb of restored) await pb.stop().catch(() => undefined);
    await origin?.stop().catch(() => undefined);
    for (const dir of dirsToClean) await rm(dir, { recursive: true, force: true });
  });

  it('el zip lleva data.db, auxiliary.db y los archivos de storage, y no lleva la carpeta de backups', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gantt-pm-zip-'));
    dirsToClean.push(dir);
    const names = await extractZip(zipPath, dir);
    expect(names).toContain('data.db');
    expect(names).toContain('auxiliary.db');
    expect(names.some((n) => n.startsWith('storage/') && n.endsWith(avatarName))).toBe(true);
    expect(names.some((n) => n.startsWith('backups'))).toBe(false);
    expect((await stat(join(dir, 'data.db'))).size).toBeGreaterThan(0);
  });

  it('un PocketBase nuevo sobre el zip extraído tiene todos los datos y se puede usar', async () => {
    const pb = await startRestored(await newDataDir());
    expect(pb.port).not.toBe(origin.port);
    const su = await superuserClient(pb);

    // Usuarios, proyectos, tareas con sus fechas exactas, links y changesets: registro por registro.
    const after = await snapshot(su);
    expect(after.users).toHaveLength(3);
    expect(after.projects).toHaveLength(2);
    expect(after.tasks).toHaveLength(5);
    expect(after.links).toHaveLength(1);
    expect(after.changesets).toHaveLength(1);
    expect(after).toEqual(before);
    expect(after.tasks.find((t) => t.id === fx.tasks.a.id)).toMatchObject({
      start: '2026-03-02 00:00:00.000Z',
      end: '2026-03-03 00:00:00.000Z',
    });
    expect(after.tasks.find((t) => t.id === fx.tasks.b.id)).toMatchObject({
      start: '2026-03-03 00:00:00.000Z',
      end: '2026-03-06 00:00:00.000Z',
    });

    // Las contraseñas sobreviven: cada usuario inicia sesión con las de antes.
    const member = await login(pb.url, fx.member.email, fx.member.password);
    await login(pb.url, fx.admin.email, fx.admin.password);
    const nonMember = await login(pb.url, fx.nonMember.email, fx.nonMember.password);

    // El archivo de storage también.
    const memberRecord = after.users.find((u) => u.id === fx.member.record.id)!;
    expect(memberRecord.avatar).toBe(avatarName);
    const avatarRes = await fetch(member.files.getURL(memberRecord, memberRecord.avatar));
    expect(avatarRes.status).toBe(200);
    expect(new Uint8Array(await avatarRes.arrayBuffer())).toEqual(TINY_PNG);

    // Las API rules siguen vigentes: un no miembro no ve el proyecto ajeno...
    await expectStatus(nonMember.collection('projects').getOne(fx.project.id), 404);
    // ...y la concurrencia optimista también: el update con version = leída + 1 pasa y el repetido no.
    await member.collection('tasks').update(fx.tasks.a.id, { text: 'A restaurada', version: 1 });
    await expectStatus(member.collection('tasks').update(fx.tasks.a.id, { text: 'otra vez', version: 1 }), 404);
  });

  it('las migraciones no se re-aplican y los settings se conservan; el hook re-aplica solo lo que define el entorno', async () => {
    const pb = await startRestored(await newDataDir(), {
      // Definida: manda sobre lo guardado en el backup, como en cualquier arranque.
      APP_NAME: 'Gantt Restaurado',
      // No definidas: se conserva lo del backup ('15 4 * * *' y 3), no los defaults de la migración
      // ('0 3 * * *' y 7). Si la migración de settings se re-aplicara, se verían los defaults.
      BACKUPS_CRON: null,
      BACKUPS_MAX_KEEP: null,
    });
    const su = await superuserClient(pb);
    const settings = (await su.settings.getAll()) as unknown as SettingsShape;
    // appURL es la del PocketBase nuevo (otro puerto): el hook la re-aplicó desde APP_URL.
    expect(settings.meta).toMatchObject({ appName: 'Gantt Restaurado', appURL: pb.url, hideControls: true });
    expect(settings.backups).toMatchObject({ cron: '15 4 * * *', cronMaxKeep: 3 });
    expect(settings.batch.enabled).toBe(true);
    expect(settings.rateLimits.enabled).toBe(true);
    expect(settings.rateLimits.rules.map((r) => r.label)).toEqual(['*:auth', '*:requestPasswordReset', '/api/']);

    // El schema está completo y sin duplicados.
    const collections = await su.collections.getFullList();
    const names = collections.filter((c) => !c.system).map((c) => c.name).sort();
    expect(names).toEqual(['changesets', 'links', 'projects', 'tasks', 'users']);
  });

  it('con la misma clave de cifrado el restore anda; con otra o sin clave, PocketBase no arranca y dice por qué', async () => {
    const dir = await newDataDir();

    // Clave equivocada (de 32 caracteres, pero no la del backup).
    const wrong = await startPb({ dataDir: dir, env: { PB_ENCRYPTION_KEY: 'otra-clave-de-32-caracteres-xxxx' } }).then(
      () => '',
      (e: Error) => String(e.message),
    );
    expect(wrong).not.toBe('');
    // PocketBase 0.40.5 no nombra la variable en este caso: el error es el del AES-GCM.
    expect(wrong).toContain('cipher: message authentication failed');

    // Sin clave: el error nombra la variable.
    const missing = await startPb({ dataDir: dir, env: { PB_ENCRYPTION_KEY: null } }).then(
      () => '',
      (e: Error) => String(e.message),
    );
    expect(missing).toContain('PB_ENCRYPTION_KEY');

    // Los intentos fallidos no dañan los datos: con la clave correcta sobre el mismo directorio, todo está.
    const pb = await startRestored(dir, { PB_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY });
    const su = await superuserClient(pb);
    expect(await snapshot(su)).toEqual(before);
  });

  it('rotar PB_ENCRYPTION_KEY: se borran los settings guardados y la migración de settings; con la clave nueva quedan igual', async () => {
    const newKey = 'clave-nueva-de-32-caracteres-xyz';
    expect(newKey).toHaveLength(32);
    const port = await getFreePort();
    const dir = await newDataDir();

    const oldPb = await startPb({ dataDir: dir, port });
    const settingsBefore = await superuserClient(oldPb).then((c) => c.settings.getAll());
    await oldPb.stop({ keepData: true });

    // Es el SQL de docs/operacion.md ("Rotar PB_ENCRYPTION_KEY"). PocketBase tiene que estar parado.
    const db = new DatabaseSync(join(dir, 'data.db'));
    db.exec("DELETE FROM _params WHERE id = 'settings'; DELETE FROM _migrations WHERE file = '1760400000_settings.js';");
    db.close();

    // La clave vieja ya no sirve: los settings nuevos se guardaron cifrados con la nueva.
    const pb = await startRestored(dir, { PB_ENCRYPTION_KEY: newKey }, port);
    expect(pb.port).toBe(port);
    expect(await superuserClient(pb).then((c) => c.settings.getAll())).toEqual(settingsBefore);
    await pb.stop({ keepData: true });
    const withOldKey = await startPb({ dataDir: dir, port }).then(
      () => '',
      (e: Error) => String(e.message),
    );
    expect(withOldKey).toContain('cipher: message authentication failed');
  });
});

describe('restore de backup: por API (POST /api/backups/{key}/restore)', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('vuelve al estado del backup y el proceso sigue sirviendo en el mismo puerto', async () => {
    const su = fx.superuser;
    const original = await snapshot(su);
    await su.backups.create('antes_de_restaurar.zip');

    // Cambios posteriores al backup: un proyecto nuevo, una tarea borrada y otra editada.
    await su.collection('projects').create({ name: 'Posterior al backup', owner: fx.admin.record.id });
    await su.collection('tasks').update(fx.tasks.a.id, { text: 'Editada después', version: 1 });
    await su.collection('tasks').delete(fx.tasks.milestone.id);
    expect((await snapshot(su)).projects).toHaveLength(3);

    await su.backups.restore('antes_de_restaurar.zip');

    // PocketBase responde 204, espera 1 s, restaura y se re-ejecuta (execve) con los mismos argumentos.
    const deadline = Date.now() + 30_000;
    let restoredSnapshot: Awaited<ReturnType<typeof snapshot>> | null = null;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const client = await superuserClient(pb);
        const current = await snapshot(client);
        if (current.projects.length === 2) {
          restoredSnapshot = current;
          break;
        }
      } catch {
        // Reiniciando: reintentar.
      }
    }
    expect(restoredSnapshot, pb.logs()).not.toBeNull();
    expect(restoredSnapshot).toEqual(original);
    // El backup en sí sigue en la lista (el restore no toca pb_data/backups).
    const client = await superuserClient(pb);
    expect((await client.backups.getFullList()).map((b) => b.key)).toContain('antes_de_restaurar.zip');
    // Y los usuarios entran con sus contraseñas.
    await login(pb.url, fx.member.email, fx.member.password);
  });
});
