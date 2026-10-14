/**
 * Actores y datos de prueba sobre un PocketBase efímero (ver ./pb.ts).
 *
 * Todo se crea con el superuser, que saltea las API rules: así el armado no depende de las
 * reglas que se están probando. Cada actor tiene su propio cliente del SDK ya autenticado con
 * email y contraseña (pasa por `authRule`), con auto-cancelación apagada para poder disparar
 * requests concurrentes.
 *
 * Uso típico (una instancia por archivo de test):
 *
 *   let pb: EphemeralPocketBase;
 *   let fx: Fixture;
 *   beforeAll(async () => {
 *     pb = await startPb();
 *     fx = await createFixture(pb);
 *   });
 *   afterAll(() => pb?.stop());
 *
 *   await fx.member.client.collection('tasks').update(fx.tasks.a.id, { text: 'x', version: 1 });
 *   await expectStatus(fx.nonMember.client.collection('tasks').getOne(fx.tasks.a.id), 404);
 *
 * `createFixture` se puede llamar varias veces sobre la misma instancia: cada llamada usa un
 * `tag` propio en los emails, así que no choca con las anteriores.
 */
import PocketBase, { ClientResponseError, type RecordModel } from 'pocketbase';
import { expect } from 'vitest';
import type { EphemeralPocketBase } from './pb';

// ---------------------------------------------------------------------------
// Tipos de registros (solo los campos del contrato; ver docs/plan-v1.md "Contratos compartidos")
// ---------------------------------------------------------------------------

export type Role = 'admin' | 'member';

export interface UserRecord extends RecordModel {
  email: string;
  name: string;
  avatar: string;
  role: Role;
  disabled: boolean;
}

export interface ProjectRecord extends RecordModel {
  name: string;
  description: string;
  owner: string;
  members: string[];
  archived: boolean;
  created: string;
  updated: string;
}

export type TaskType = 'task' | 'summary' | 'milestone';

export interface TaskRecord extends RecordModel {
  project: string;
  text: string;
  /** "YYYY-MM-DD 00:00:00.000Z" */
  start: string;
  /** Exclusivo. "YYYY-MM-DD 00:00:00.000Z" */
  end: string;
  progress: number;
  type: TaskType;
  parent: string;
  assignee: string;
  sort: number;
  version: number;
  deleted: boolean;
}

export interface LinkRecord extends RecordModel {
  project: string;
  source: string;
  target: string;
  type: 'e2s';
  version: number;
  deleted: boolean;
}

export interface ChangeEntry {
  entity: 'task' | 'link';
  id: string;
  op: 'create' | 'update' | 'delete';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface ChangesetRecord extends RecordModel {
  project: string;
  user: string;
  summary: string;
  changes: ChangeEntry[];
  reverts: string;
  created: string;
}

// ---------------------------------------------------------------------------
// Clientes y actores
// ---------------------------------------------------------------------------

export interface Actor {
  record: UserRecord;
  email: string;
  password: string;
  /** Cliente del SDK autenticado como este usuario. */
  client: PocketBase;
}

export interface Fixture {
  pb: EphemeralPocketBase;
  /** Cliente autenticado como superuser (saltea las API rules y el rate limit). */
  superuser: PocketBase;
  /** Cliente sin autenticar. */
  anon: PocketBase;
  /** role admin. No es miembro de ningún proyecto: ve todo por su rol. */
  admin: Actor;
  /** role member, miembro de `project`. */
  member: Actor;
  /** role member, miembro solo de `otherProject` (no de `project`). */
  nonMember: Actor;
  /** owner admin, members [member]. */
  project: ProjectRecord;
  /** owner admin, members [nonMember]. */
  otherProject: ProjectRecord;
  /** Tareas de `project`: una fase con dos hijas encadenadas y un milestone. Todas con version 0. */
  tasks: { phase: TaskRecord; a: TaskRecord; b: TaskRecord; milestone: TaskRecord };
  /** Tarea de `otherProject`. */
  otherTask: TaskRecord;
  /** Link e2s de `tasks.a` a `tasks.b`, version 0. */
  link: LinkRecord;
  /** Changeset de `project` hecho por `member`. */
  changeset: ChangesetRecord;
}

/** Cliente del SDK sin autenticar y sin auto-cancelación (permite requests concurrentes). */
export function newClient(url: string): PocketBase {
  const client = new PocketBase(url);
  client.autoCancellation(false);
  return client;
}

export async function superuserClient(pb: EphemeralPocketBase): Promise<PocketBase> {
  const client = newClient(pb.url);
  await client.collection('_superusers').authWithPassword(pb.superuserEmail, pb.superuserPassword);
  return client;
}

/** Login con email y contraseña: pasa por authRule y por el rate limit de `*:auth`. */
export async function login(url: string, email: string, password: string): Promise<PocketBase> {
  const client = newClient(url);
  await client.collection('users').authWithPassword(email, password);
  return client;
}

export interface NewUser {
  role: Role;
  name?: string;
  email?: string;
  password?: string;
  disabled?: boolean;
}

/** Crea un usuario con el superuser y lo autentica. */
export async function createUser(pb: EphemeralPocketBase, superuser: PocketBase, data: NewUser): Promise<Actor> {
  const suffix = Math.random().toString(36).slice(2, 10);
  const email = data.email ?? `${data.role}-${suffix}@test.local`;
  const password = data.password ?? `test-password-${suffix}`;
  const record = await superuser.collection('users').create<UserRecord>({
    email,
    password,
    passwordConfirm: password,
    name: data.name ?? `Usuario ${suffix}`,
    role: data.role,
    disabled: data.disabled ?? false,
  });
  const client = newClient(pb.url);
  if (!record.disabled) {
    await client.collection('users').authWithPassword(email, password);
  }
  return { record, email, password, client };
}

/** Fecha date-only en el formato en que PocketBase guarda los campos `date`. */
export function pbDate(day: string): string {
  return `${day} 00:00:00.000Z`;
}

export interface NewTask {
  /** Id generado en el cliente (15 caracteres [a-z0-9]); si falta, lo genera PocketBase. */
  id?: string;
  project: string;
  text?: string;
  start?: string;
  end?: string;
  type?: TaskType;
  parent?: string;
  assignee?: string;
  progress?: number;
  sort?: number;
}

/** Cuerpo de creación de una tarea con valores por defecto válidos (version 0). */
export function taskBody(data: NewTask): Record<string, unknown> {
  return {
    text: 'Tarea',
    start: pbDate('2026-03-02'),
    end: pbDate('2026-03-03'),
    type: 'task',
    progress: 0,
    sort: 0,
    version: 0,
    deleted: false,
    ...data,
  };
}

/**
 * Arma el escenario completo: superuser, anónimo, admin, member y nonMember autenticados,
 * dos proyectos, tareas, un link y un changeset.
 */
export async function createFixture(pb: EphemeralPocketBase): Promise<Fixture> {
  const superuser = await superuserClient(pb);
  const anon = newClient(pb.url);

  const admin = await createUser(pb, superuser, { role: 'admin', name: 'Admin' });
  const member = await createUser(pb, superuser, { role: 'member', name: 'Miembro' });
  const nonMember = await createUser(pb, superuser, { role: 'member', name: 'No miembro' });

  const projects = superuser.collection('projects');
  const project = await projects.create<ProjectRecord>({
    name: 'Proyecto',
    owner: admin.record.id,
    members: [member.record.id],
  });
  const otherProject = await projects.create<ProjectRecord>({
    name: 'Otro proyecto',
    owner: admin.record.id,
    members: [nonMember.record.id],
  });

  const tasks = superuser.collection('tasks');
  const phase = await tasks.create<TaskRecord>(
    taskBody({ project: project.id, text: 'Fase', type: 'summary', end: pbDate('2026-03-06'), sort: 0 }),
  );
  const a = await tasks.create<TaskRecord>(
    taskBody({ project: project.id, text: 'A', parent: phase.id, assignee: member.record.id, sort: 1 }),
  );
  const b = await tasks.create<TaskRecord>(
    taskBody({
      project: project.id,
      text: 'B',
      parent: phase.id,
      start: pbDate('2026-03-03'),
      end: pbDate('2026-03-06'),
      sort: 2,
    }),
  );
  const milestone = await tasks.create<TaskRecord>(
    taskBody({
      project: project.id,
      text: 'Hito',
      type: 'milestone',
      start: pbDate('2026-03-06'),
      end: pbDate('2026-03-06'),
      sort: 3,
    }),
  );
  const otherTask = await tasks.create<TaskRecord>(taskBody({ project: otherProject.id, text: 'Ajena' }));

  const link = await superuser.collection('links').create<LinkRecord>({
    project: project.id,
    source: a.id,
    target: b.id,
    type: 'e2s',
    version: 0,
    deleted: false,
  });

  const changeset = await superuser.collection('changesets').create<ChangesetRecord>({
    project: project.id,
    user: member.record.id,
    summary: 'Creó el proyecto de prueba',
    changes: [{ entity: 'task', id: a.id, op: 'create', before: null, after: { text: 'A' } }],
  });

  return {
    pb,
    superuser,
    anon,
    admin,
    member,
    nonMember,
    project,
    otherProject,
    tasks: { phase, a, b, milestone },
    otherTask,
    link,
    changeset,
  };
}

// ---------------------------------------------------------------------------
// Aserciones de errores
// ---------------------------------------------------------------------------

/**
 * Espera que la promesa falle con un ClientResponseError del status dado y lo devuelve.
 * Códigos de PocketBase cuando una rule no se cumple: list → 200 vacío; view/update/delete → 404;
 * create → 400; rule null → 403. Un batch con alguna sub-request rechazada → 400 (ver batchFailure).
 */
export async function expectStatus(promise: Promise<unknown>, status: number): Promise<ClientResponseError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ClientResponseError);
    const responseError = error as ClientResponseError;
    expect(responseError.status, JSON.stringify(responseError.response)).toBe(status);
    return responseError;
  }
  throw new Error(`Se esperaba un error ${status} y la request pasó`);
}

export interface BatchFailure {
  /** Índice de la sub-request que hizo fallar el batch. */
  index: number;
  /** Status HTTP con el que falló esa sub-request (p. ej. 404 si no cumplió la update rule). */
  status: number;
  /** Respuesta de error de la sub-request: `{ status, message, data }`. */
  response: { status: number; message: string; data: Record<string, unknown> };
}

/**
 * Interpreta el error de un batch rechazado. PocketBase 0.40.5 responde 400 con:
 *
 *   { status: 400, message: "Batch transaction failed.",
 *     data: { requests: { "<índice>": { code: "batch_request_failed", message: "Batch request failed.",
 *                                       response: { status: 404, message: "...", data: {} } } } } }
 *
 * Solo aparece la primera sub-request que falló; las demás no se ejecutan o se deshacen.
 */
export function batchFailure(error: ClientResponseError): BatchFailure {
  const requests = (error.response.data as { requests?: Record<string, unknown> } | undefined)?.requests ?? {};
  const [entry] = Object.entries(requests);
  if (!entry) {
    throw new Error(`El error no es de una sub-request de batch: ${JSON.stringify(error.response)}`);
  }
  const [index, value] = entry;
  const response = (value as { response: BatchFailure['response'] }).response;
  return { index: Number(index), status: response.status, response };
}
