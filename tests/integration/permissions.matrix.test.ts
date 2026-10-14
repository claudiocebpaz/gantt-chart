/**
 * Matriz de permisos, escrita a partir de la ESPECIFICACIÓN (docs/plan-v1.md "Contratos
 * compartidos" + docs/decisiones.md "Fase 2a"), no de las rules. La versión legible está en
 * docs/permisos.md: las dos tienen que decir lo mismo.
 *
 * Forma de una celda: actor × colección × operación.
 *   - 'ok'            la operación pasa.
 *   - 404 / 400 / 403 la rule rechaza con ese código (view/update/delete → 404; create → 400;
 *                     rule null → 403).
 *   - { sees, hides } list: responde 200 y la lista contiene `sees` y no contiene `hides`.
 *   - 'empty'         list: responde 200 con la lista vacía.
 *
 * Actores: admin (role admin, no miembro de nada), member (miembro de `project`), nonMember
 * (miembro solo de `otherProject`), anon, y dos deshabilitados con token vigente
 * (disabledAdmin, disabledMember: miembro de `project`). Un deshabilitado no puede nada.
 */
import type PocketBase from 'pocketbase';
import { ClientResponseError } from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Actor,
  type ChangesetRecord,
  type Fixture,
  type LinkRecord,
  type ProjectRecord,
  type TaskRecord,
  batchFailure,
  createFixture,
  createUser,
  expectStatus,
  login,
  newClient,
  taskBody,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

type ActorKey = 'admin' | 'member' | 'nonMember' | 'anon' | 'disabledAdmin' | 'disabledMember';
const ACTORS: ActorKey[] = ['admin', 'member', 'nonMember', 'anon', 'disabledAdmin', 'disabledMember'];

type Expectation =
  | 'ok'
  | 'empty'
  | 400
  | 403
  | 404
  | { sees: (fx: Fixture) => string[]; hides: (fx: Fixture) => string[] };

interface Ctx {
  fx: Fixture;
  pb: EphemeralPocketBase;
  client: PocketBase;
  /** null para el anónimo. */
  actor: Actor | null;
}

interface Op {
  name: 'list' | 'view' | 'create' | 'update' | 'delete';
  /** list devuelve los ids visibles; las demás operaciones, lo que sea. */
  run: (ctx: Ctx) => Promise<unknown>;
  expected: Record<ActorKey, Expectation>;
}

interface CollectionSpec {
  name: string;
  ops: Op[];
}

const unique = () => Math.random().toString(36).slice(2, 10);

/** Los dos deshabilitados reciben lo mismo; esto evita repetirlo en cada celda. */
function disabled(e: Expectation): Pick<Record<ActorKey, Expectation>, 'disabledAdmin' | 'disabledMember'> {
  return { disabledAdmin: e, disabledMember: e };
}

const ids = (items: { id: string }[]) => items.map((r) => r.id);

// ---------------------------------------------------------------------------
// Definición de la matriz
// ---------------------------------------------------------------------------

const collections: CollectionSpec[] = [
  {
    name: 'users',
    ops: [
      {
        // list/view: cualquier autenticado no deshabilitado.
        name: 'list',
        run: async (c) => ids(await c.client.collection('users').getFullList()),
        expected: {
          admin: { sees: (fx) => [fx.member.record.id, fx.nonMember.record.id], hides: () => [] },
          member: { sees: (fx) => [fx.member.record.id, fx.nonMember.record.id], hides: () => [] },
          nonMember: { sees: (fx) => [fx.member.record.id, fx.admin.record.id], hides: () => [] },
          anon: 'empty',
          ...disabled('empty'),
        },
      },
      {
        name: 'view',
        run: (c) => c.client.collection('users').getOne(c.fx.nonMember.record.id),
        expected: { admin: 'ok', member: 'ok', nonMember: 'ok', anon: 404, ...disabled(404) },
      },
      {
        // create: solo admin.
        name: 'create',
        run: (c) => {
          const s = unique();
          return c.client.collection('users').create({
            email: `nuevo-${s}@test.local`,
            password: 'test-password-nuevo',
            passwordConfirm: 'test-password-nuevo',
            name: 'Nuevo',
            role: 'member',
          });
        },
        expected: { admin: 'ok', member: 400, nonMember: 400, anon: 400, ...disabled(400) },
      },
      {
        // update a OTRO usuario: solo admin. (A uno mismo: casos borde más abajo.)
        name: 'update',
        run: async (c) => {
          const victim = await createUser(c.pb, c.fx.superuser, { role: 'member' });
          return c.client.collection('users').update(victim.record.id, { name: 'Renombrado' });
        },
        expected: { admin: 'ok', member: 404, nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        // delete: solo admin.
        name: 'delete',
        run: async (c) => {
          const victim = await createUser(c.pb, c.fx.superuser, { role: 'member' });
          return c.client.collection('users').delete(victim.record.id);
        },
        expected: { admin: 'ok', member: 404, nonMember: 404, anon: 404, ...disabled(404) },
      },
    ],
  },
  {
    name: 'projects',
    ops: [
      {
        // list/view: admin, o miembro del proyecto.
        name: 'list',
        run: async (c) => ids(await c.client.collection('projects').getFullList()),
        expected: {
          admin: { sees: (fx) => [fx.project.id, fx.otherProject.id], hides: () => [] },
          member: { sees: (fx) => [fx.project.id], hides: (fx) => [fx.otherProject.id] },
          nonMember: { sees: (fx) => [fx.otherProject.id], hides: (fx) => [fx.project.id] },
          anon: 'empty',
          ...disabled('empty'),
        },
      },
      {
        name: 'view',
        run: (c) => c.client.collection('projects').getOne(c.fx.project.id),
        expected: { admin: 'ok', member: 'ok', nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        // create/update/delete: solo admin.
        name: 'create',
        run: (c) =>
          c.client.collection('projects').create({ name: `Proyecto ${unique()}`, owner: c.fx.admin.record.id, members: [] }),
        expected: { admin: 'ok', member: 400, nonMember: 400, anon: 400, ...disabled(400) },
      },
      {
        name: 'update',
        run: (c) => c.client.collection('projects').update(c.fx.project.id, { description: `desc ${unique()}` }),
        expected: { admin: 'ok', member: 404, nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        name: 'delete',
        run: async (c) => {
          const fresh = await c.fx.superuser
            .collection('projects')
            .create({ name: `Borrable ${unique()}`, owner: c.fx.admin.record.id, members: [] });
          return c.client.collection('projects').delete(fresh.id);
        },
        expected: { admin: 'ok', member: 404, nonMember: 404, anon: 404, ...disabled(404) },
      },
    ],
  },
  {
    name: 'tasks',
    ops: [
      {
        // list/view/create: admin, o miembro del proyecto.
        name: 'list',
        run: async (c) => ids(await c.client.collection('tasks').getFullList()),
        expected: {
          admin: { sees: (fx) => [fx.tasks.a.id, fx.otherTask.id], hides: () => [] },
          member: { sees: (fx) => [fx.tasks.a.id], hides: (fx) => [fx.otherTask.id] },
          nonMember: { sees: (fx) => [fx.otherTask.id], hides: (fx) => [fx.tasks.a.id, fx.tasks.phase.id] },
          anon: 'empty',
          ...disabled('empty'),
        },
      },
      {
        name: 'view',
        run: (c) => c.client.collection('tasks').getOne(c.fx.tasks.a.id),
        expected: { admin: 'ok', member: 'ok', nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        name: 'create',
        run: (c) => c.client.collection('tasks').create(taskBody({ project: c.fx.project.id, text: `Nueva ${unique()}` })),
        expected: { admin: 'ok', member: 'ok', nonMember: 400, anon: 400, ...disabled(400) },
      },
      {
        // update: lo mismo + version mayor. Cada celda usa una tarea fresca en version 0.
        name: 'update',
        run: async (c) => {
          const t = await c.fx.superuser.collection('tasks').create<TaskRecord>(taskBody({ project: c.fx.project.id }));
          return c.client.collection('tasks').update(t.id, { text: 'Editada', version: 1 });
        },
        expected: { admin: 'ok', member: 'ok', nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        // delete: nadie (borrado lógico). Rule null → 403 para todos, anónimo incluido.
        name: 'delete',
        run: (c) => c.client.collection('tasks').delete(c.fx.tasks.milestone.id),
        expected: { admin: 403, member: 403, nonMember: 403, anon: 403, ...disabled(403) },
      },
    ],
  },
  {
    name: 'links',
    ops: [
      {
        name: 'list',
        run: async (c) => ids(await c.client.collection('links').getFullList()),
        expected: {
          admin: { sees: (fx) => [fx.link.id], hides: () => [] },
          member: { sees: (fx) => [fx.link.id], hides: () => [] },
          nonMember: 'empty',
          anon: 'empty',
          ...disabled('empty'),
        },
      },
      {
        name: 'view',
        run: (c) => c.client.collection('links').getOne(c.fx.link.id),
        expected: { admin: 'ok', member: 'ok', nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        // create: admin o miembro, version 0 y source/target del mismo proyecto.
        name: 'create',
        run: async (c) => {
          const [s, t] = (await freshTasks(c.fx, 2)) as [TaskRecord, TaskRecord];
          return c.client
            .collection('links')
            .create({ project: c.fx.project.id, source: s.id, target: t.id, type: 'e2s', version: 0 });
        },
        expected: { admin: 'ok', member: 'ok', nonMember: 400, anon: 400, ...disabled(400) },
      },
      {
        name: 'update',
        run: async (c) => {
          const [s, t] = (await freshTasks(c.fx, 2)) as [TaskRecord, TaskRecord];
          const link = await c.fx.superuser
            .collection('links')
            .create<LinkRecord>({ project: c.fx.project.id, source: s.id, target: t.id, type: 'e2s', version: 0 });
          return c.client.collection('links').update(link.id, { deleted: true, version: 1 });
        },
        expected: { admin: 'ok', member: 'ok', nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        name: 'delete',
        run: (c) => c.client.collection('links').delete(c.fx.link.id),
        expected: { admin: 403, member: 403, nonMember: 403, anon: 403, ...disabled(403) },
      },
    ],
  },
  {
    name: 'changesets',
    ops: [
      {
        name: 'list',
        run: async (c) => ids(await c.client.collection('changesets').getFullList()),
        expected: {
          admin: { sees: (fx) => [fx.changeset.id], hides: () => [] },
          member: { sees: (fx) => [fx.changeset.id], hides: () => [] },
          nonMember: 'empty',
          anon: 'empty',
          ...disabled('empty'),
        },
      },
      {
        name: 'view',
        run: (c) => c.client.collection('changesets').getOne(c.fx.changeset.id),
        expected: { admin: 'ok', member: 'ok', nonMember: 404, anon: 404, ...disabled(404) },
      },
      {
        // create: admin o miembro, con `user` = el autenticado. El anónimo y los demás intentan
        // además con un `user` que existe, para que el rechazo sea por permisos y no por faltante.
        name: 'create',
        run: (c) =>
          c.client.collection('changesets').create({
            project: c.fx.project.id,
            user: c.actor?.record.id ?? c.fx.member.record.id,
            summary: 'Movió A',
            changes: [{ entity: 'task', id: c.fx.tasks.a.id, op: 'update', before: {}, after: {} }],
          }),
        expected: { admin: 'ok', member: 'ok', nonMember: 400, anon: 400, ...disabled(400) },
      },
      {
        // update y delete: nadie (append-only).
        name: 'update',
        run: (c) => c.client.collection('changesets').update(c.fx.changeset.id, { summary: 'reescrito' }),
        expected: { admin: 403, member: 403, nonMember: 403, anon: 403, ...disabled(403) },
      },
      {
        name: 'delete',
        run: (c) => c.client.collection('changesets').delete(c.fx.changeset.id),
        expected: { admin: 403, member: 403, nonMember: 403, anon: 403, ...disabled(403) },
      },
    ],
  },
];

async function freshTasks(fx: Fixture, count: number): Promise<TaskRecord[]> {
  const out: TaskRecord[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(await fx.superuser.collection('tasks').create<TaskRecord>(taskBody({ project: fx.project.id, text: `F${i}` })));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------

describe('matriz de permisos: actor × colección × operación', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;
  let actors: Record<ActorKey, Actor | null>;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);

    // Deshabilitados con token vigente: se crean, se autentican y recién después se desactivan.
    const disabledAdmin = await createUser(pb, fx.superuser, { role: 'admin', name: 'Admin deshabilitado' });
    const disabledMember = await createUser(pb, fx.superuser, { role: 'member', name: 'Miembro deshabilitado' });
    await fx.superuser.collection('projects').update(fx.project.id, { 'members+': disabledMember.record.id });
    await fx.superuser.collection('users').update(disabledAdmin.record.id, { disabled: true });
    await fx.superuser.collection('users').update(disabledMember.record.id, { disabled: true });

    actors = {
      admin: fx.admin,
      member: fx.member,
      nonMember: fx.nonMember,
      anon: null,
      disabledAdmin,
      disabledMember,
    };
  });

  afterAll(async () => {
    await pb?.stop();
  });

  async function check(expected: Expectation, promise: Promise<unknown>): Promise<void> {
    if (expected === 'ok') {
      await promise;
    } else if (typeof expected === 'number') {
      await expectStatus(promise, expected);
    } else if (expected === 'empty') {
      expect(await promise).toEqual([]);
    } else {
      const got = (await promise) as string[];
      expect(got).toEqual(expect.arrayContaining(expected.sees(fx)));
      for (const hidden of expected.hides(fx)) expect(got).not.toContain(hidden);
    }
  }

  for (const collection of collections) {
    describe(collection.name, () => {
      for (const op of collection.ops) {
        it.each(ACTORS)(`${op.name} como %s`, async (key) => {
          const actor = actors[key];
          const client = actor ? actor.client : newClient(pb.url);
          await check(op.expected[key], op.run({ fx, pb, client, actor }));
        });
      }
    });
  }

  it('la matriz cubre 6 actores × 5 colecciones × 5 operaciones', () => {
    expect(collections).toHaveLength(5);
    for (const c of collections) {
      expect(c.ops.map((o) => o.name)).toEqual(['list', 'view', 'create', 'update', 'delete']);
      for (const o of c.ops) expect(Object.keys(o.expected).sort()).toEqual([...ACTORS].sort());
    }
  });

  // -------------------------------------------------------------------------
  // Casos borde: users
  // -------------------------------------------------------------------------

  describe('users: casos borde', () => {
    it('un member edita su perfil pero no su propio role ni su propio disabled (404)', async () => {
      const users = fx.member.client.collection('users');
      const id = fx.member.record.id;
      await users.update(id, { name: 'Miembro editado' });
      await expectStatus(users.update(id, { role: 'admin' }), 404);
      await expectStatus(users.update(id, { disabled: true }), 404);
      await expectStatus(users.update(id, { role: 'admin', disabled: true }), 404);
      const stored = await fx.superuser.collection('users').getOne(id);
      expect(stored).toMatchObject({ role: 'member', disabled: false });
    });

    it('un nonMember tampoco puede ascenderse', async () => {
      await expectStatus(fx.nonMember.client.collection('users').update(fx.nonMember.record.id, { role: 'admin' }), 404);
    });

    it('un deshabilitado no puede ni editar su propio perfil', async () => {
      const victim = await createUser(pb, fx.superuser, { role: 'member' });
      await fx.superuser.collection('users').update(victim.record.id, { disabled: true });
      await expectStatus(victim.client.collection('users').update(victim.record.id, { name: 'x' }), 404);
    });

    it('un anónimo no edita a nadie', async () => {
      await expectStatus(newClient(pb.url).collection('users').update(fx.member.record.id, { name: 'x' }), 404);
    });

    it('el admin edita su propio perfil, el role y el disabled de otros', async () => {
      const users = fx.admin.client.collection('users');
      await users.update(fx.admin.record.id, { name: 'Admin editado' });
      const target = await createUser(pb, fx.superuser, { role: 'member' });
      await users.update(target.record.id, { role: 'admin', disabled: true });
      expect(await fx.superuser.collection('users').getOne(target.record.id)).toMatchObject({
        role: 'admin',
        disabled: true,
      });
    });

    it('el admin ve los emails de todos (manageRule); un member no ve los ajenos pero sí el suyo', async () => {
      const asAdmin = await fx.admin.client.collection('users').getOne(fx.nonMember.record.id);
      expect(asAdmin.email).toBe(fx.nonMember.email);
      const asMember = await fx.member.client.collection('users').getOne(fx.nonMember.record.id);
      expect(asMember.email).toBeUndefined();
      const own = await fx.member.client.collection('users').getOne(fx.member.record.id);
      expect(own.email).toBe(fx.member.email);
    });

    it('un deshabilitado no puede loguearse (403) ni refrescar su token (403)', async () => {
      const target = await createUser(pb, fx.superuser, { role: 'member' });
      await fx.superuser.collection('users').update(target.record.id, { disabled: true });

      const loginError = await login(pb.url, target.email, target.password).then(
        () => null,
        (e: unknown) => e,
      );
      expect(loginError).toBeInstanceOf(ClientResponseError);
      expect((loginError as ClientResponseError).status).toBe(403);

      await expectStatus(target.client.collection('users').authRefresh(), 403);
    });

    it('un usuario habilitado sí se loguea (control)', async () => {
      const target = await createUser(pb, fx.superuser, { role: 'member' });
      const client = await login(pb.url, target.email, target.password);
      expect(client.authStore.isValid).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // Casos borde: tasks
  // -------------------------------------------------------------------------

  describe('tasks: casos borde', () => {
    it('nace con version 0 (explícita u omitida); con otra versión, 400', async () => {
      const tasks = fx.member.client.collection('tasks');
      expect((await tasks.create<TaskRecord>(taskBody({ project: fx.project.id }))).version).toBe(0);
      const sinVersion = taskBody({ project: fx.project.id });
      delete sinVersion.version;
      expect((await tasks.create<TaskRecord>(sinVersion)).version).toBe(0);
      await expectStatus(tasks.create({ ...taskBody({ project: fx.project.id }), version: 1 }), 400);
    });

    it('el parent de una tarea nueva tiene que ser del mismo proyecto (400)', async () => {
      const tasks = fx.admin.client.collection('tasks');
      await tasks.create(taskBody({ project: fx.project.id, parent: fx.tasks.phase.id }));
      await expectStatus(tasks.create(taskBody({ project: fx.project.id, parent: fx.otherTask.id })), 400);
      await expectStatus(tasks.create(taskBody({ project: fx.otherProject.id, parent: fx.tasks.phase.id })), 400);
    });

    it('update exige una version mayor que la actual (igual, menor o ausente → 404)', async () => {
      const [t] = await freshTasks(fx, 1);
      const tasks = fx.member.client.collection('tasks');
      await expectStatus(tasks.update(t!.id, { text: 'x', version: 0 }), 404);
      await expectStatus(tasks.update(t!.id, { text: 'x' }), 404);
      await tasks.update(t!.id, { text: 'x', version: 1 });
      await expectStatus(tasks.update(t!.id, { text: 'y', version: 1 }), 404);
      await expectStatus(tasks.update(t!.id, { text: 'y', version: -3 }), 404);
      await tasks.update(t!.id, { text: 'z', version: 2 });
      expect((await fx.superuser.collection('tasks').getOne<TaskRecord>(t!.id)).text).toBe('z');
    });

    it('update no cambia project (404) y no cuelga la tarea de un parent de otro proyecto (404)', async () => {
      const [t] = await freshTasks(fx, 1);
      const tasks = fx.admin.client.collection('tasks');
      await expectStatus(tasks.update(t!.id, { project: fx.otherProject.id, version: 1 }), 404);
      await expectStatus(tasks.update(t!.id, { parent: fx.otherTask.id, version: 1 }), 404);
      await tasks.update(t!.id, { parent: fx.tasks.phase.id, version: 1 });
    });

    it('una tarea nueva no puede ser su propio parent (400)', async () => {
      const id = Math.random().toString(36).slice(2).padEnd(15, '0').slice(0, 15);
      await expectStatus(
        fx.member.client.collection('tasks').create(taskBody({ id, project: fx.project.id, type: 'summary', parent: id })),
        400,
      );
      await expectStatus(fx.superuser.collection('tasks').getOne(id), 404);
    });

    it('update no hace a una tarea su propio parent (404); otro parent del proyecto sí', async () => {
      const [t] = await freshTasks(fx, 1);
      const tasks = fx.member.client.collection('tasks');
      await expectStatus(tasks.update(t!.id, { parent: t!.id, version: 1 }), 404);
      await expectStatus(fx.admin.client.collection('tasks').update(t!.id, { parent: t!.id, version: 1 }), 404);
      expect((await fx.superuser.collection('tasks').getOne<TaskRecord>(t!.id)).parent).toBe('');
      // Sin `parent` en el body la guarda no interviene, y sacarlo de la fase sigue valiendo.
      await tasks.update(t!.id, { text: 'Sin parent en el body', version: 1 });
      await tasks.update(t!.id, { parent: fx.tasks.phase.id, version: 2 });
      await tasks.update(t!.id, { parent: '', version: 3 });
    });

    it('el borrado lógico es un update con version', async () => {
      const [t] = await freshTasks(fx, 1);
      const done = await fx.member.client.collection('tasks').update<TaskRecord>(t!.id, { deleted: true, version: 1 });
      expect(done.deleted).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // Casos borde: links
  // -------------------------------------------------------------------------

  describe('links: casos borde', () => {
    const base = () => ({ project: fx.project.id, type: 'e2s', version: 0 });

    it('source y target tienen que ser del mismo proyecto (400)', async () => {
      const [s, t] = await freshTasks(fx, 2);
      const links = fx.member.client.collection('links');
      await expectStatus(links.create({ ...base(), source: s!.id, target: fx.otherTask.id }), 400);
      await expectStatus(links.create({ ...base(), source: fx.otherTask.id, target: t!.id }), 400);
      await links.create({ ...base(), source: s!.id, target: t!.id });
    });

    it('un link no puede ir de una tarea a sí misma (400), ni para el admin', async () => {
      const [s] = await freshTasks(fx, 1);
      await expectStatus(fx.member.client.collection('links').create({ ...base(), source: s!.id, target: s!.id }), 400);
      await expectStatus(fx.admin.client.collection('links').create({ ...base(), source: s!.id, target: s!.id }), 400);
      const list = await fx.superuser.collection('links').getList(1, 1, { filter: `source = "${s!.id}"` });
      expect(list.totalItems).toBe(0);
    });

    it('nace con version 0 (400 si no) y no se crea en un proyecto ajeno', async () => {
      const [s, t] = await freshTasks(fx, 2);
      const links = fx.member.client.collection('links');
      await expectStatus(links.create({ ...base(), source: s!.id, target: t!.id, version: 2 }), 400);
      await expectStatus(links.create({ ...base(), project: fx.otherProject.id, source: s!.id, target: t!.id }), 400);
    });

    it('update exige version mayor y no cambia project, source ni target (404)', async () => {
      const [s, t, u] = await freshTasks(fx, 3);
      const link = await fx.superuser
        .collection('links')
        .create<LinkRecord>({ ...base(), source: s!.id, target: t!.id });
      const links = fx.admin.client.collection('links');
      await expectStatus(links.update(link.id, { deleted: true, version: 0 }), 404);
      await expectStatus(links.update(link.id, { deleted: true }), 404);
      await expectStatus(links.update(link.id, { source: u!.id, version: 1 }), 404);
      await expectStatus(links.update(link.id, { target: u!.id, version: 1 }), 404);
      await expectStatus(links.update(link.id, { project: fx.otherProject.id, version: 1 }), 404);
      const ok = await links.update<LinkRecord>(link.id, { deleted: true, version: 1 });
      expect(ok).toMatchObject({ deleted: true, source: s!.id, target: t!.id });
    });
  });

  // -------------------------------------------------------------------------
  // Casos borde: changesets
  // -------------------------------------------------------------------------

  describe('changesets: casos borde', () => {
    const body = (user: string, extra: Record<string, unknown> = {}) => ({
      project: fx.project.id,
      user,
      summary: 'Cambio',
      changes: [{ entity: 'task', id: fx.tasks.a.id, op: 'update', before: {}, after: {} }],
      ...extra,
    });

    it('el `user` tiene que ser el autenticado: ni ajeno ni vacío (400)', async () => {
      const changesets = fx.member.client.collection('changesets');
      await changesets.create(body(fx.member.record.id));
      await expectStatus(changesets.create(body(fx.admin.record.id)), 400);
      await expectStatus(changesets.create(body(fx.nonMember.record.id)), 400);
      await expectStatus(changesets.create(body('')), 400);
      // El admin tampoco puede escribir a nombre de un member.
      await expectStatus(fx.admin.client.collection('changesets').create(body(fx.member.record.id)), 400);
      await fx.admin.client.collection('changesets').create(body(fx.admin.record.id));
    });

    it('reverts tiene que ser de un changeset del mismo proyecto (400)', async () => {
      const foreign = await fx.superuser.collection('changesets').create<ChangesetRecord>({
        project: fx.otherProject.id,
        user: fx.nonMember.record.id,
        summary: 'Ajeno',
        changes: [{ entity: 'task', id: fx.otherTask.id, op: 'update', before: {}, after: {} }],
      });
      const changesets = fx.member.client.collection('changesets');
      await expectStatus(changesets.create(body(fx.member.record.id, { reverts: foreign.id })), 400);
      await expectStatus(
        fx.admin.client.collection('changesets').create(body(fx.admin.record.id, { reverts: foreign.id })),
        400,
      );
      const ok = await changesets.create<ChangesetRecord>(
        body(fx.member.record.id, { reverts: fx.changeset.id, summary: 'Revirtió' }),
      );
      expect(ok.reverts).toBe(fx.changeset.id);
    });

    it('un member no crea un changeset en un proyecto ajeno (400)', async () => {
      await expectStatus(
        fx.member.client.collection('changesets').create(body(fx.member.record.id, { project: fx.otherProject.id })),
        400,
      );
    });
  });

  // -------------------------------------------------------------------------
  // Proyecto archivado: solo lectura en el servidor, también para el admin
  // -------------------------------------------------------------------------

  describe('proyecto archivado (solo lectura, admin incluido)', () => {
    type ArchivedActor = 'admin' | 'member';
    const ARCHIVED_ACTORS: ArchivedActor[] = ['admin', 'member'];

    let archived: ProjectRecord;
    let archivedTasks: TaskRecord[];
    let archivedLink: LinkRecord;
    let archivedChangeset: ChangesetRecord;

    /**
     * Tarea fresca (version 0) en el proyecto archivado, armada por el superuser. Cada celda de update
     * usa la suya: así el rechazo de una celda no depende de lo que haya hecho la anterior con `version`.
     */
    const freshArchivedTask = (text = 'Fresca') =>
      fx.superuser.collection('tasks').create<TaskRecord>(taskBody({ project: archived.id, text }));

    /** Proyecto archivado con `member` como miembro y tres tareas (armado por el superuser). */
    async function archivedProject(): Promise<{ project: ProjectRecord; tasks: TaskRecord[] }> {
      const project = await fx.superuser.collection('projects').create<ProjectRecord>({
        name: `Archivado ${unique()}`,
        owner: fx.admin.record.id,
        members: [fx.member.record.id],
        archived: true,
      });
      const tasks: TaskRecord[] = [];
      for (const text of ['X', 'Y', 'Z']) {
        tasks.push(await fx.superuser.collection('tasks').create<TaskRecord>(taskBody({ project: project.id, text })));
      }
      return { project, tasks };
    }

    beforeAll(async () => {
      ({ project: archived, tasks: archivedTasks } = await archivedProject());
      archivedLink = await fx.superuser.collection('links').create<LinkRecord>({
        project: archived.id,
        source: archivedTasks[0]!.id,
        target: archivedTasks[1]!.id,
        type: 'e2s',
        version: 0,
      });
      archivedChangeset = await fx.superuser.collection('changesets').create<ChangesetRecord>({
        project: archived.id,
        user: fx.member.record.id,
        summary: 'Antes de archivar',
        changes: [{ entity: 'task', id: archivedTasks[0]!.id, op: 'create', before: null, after: { text: 'X' } }],
      });
    });

    const cells: { name: string; run: (client: PocketBase, actor: Actor) => Promise<unknown>; expected: 'ok' | 400 | 404 }[] = [
      { name: 'projects view', run: (c) => c.collection('projects').getOne(archived.id), expected: 'ok' },
      {
        name: 'tasks list',
        run: async (c) => {
          const got = ids(await c.collection('tasks').getFullList({ filter: `project = "${archived.id}"` }));
          expect(got).toEqual(expect.arrayContaining(ids(archivedTasks)));
        },
        expected: 'ok',
      },
      { name: 'tasks view', run: (c) => c.collection('tasks').getOne(archivedTasks[0]!.id), expected: 'ok' },
      {
        name: 'tasks create',
        run: (c) => c.collection('tasks').create(taskBody({ project: archived.id, text: 'Nueva' })),
        expected: 400,
      },
      {
        name: 'tasks update',
        run: async (c) => c.collection('tasks').update((await freshArchivedTask()).id, { text: 'Editada', version: 1 }),
        expected: 404,
      },
      {
        name: 'tasks update (borrado lógico)',
        run: async (c) => c.collection('tasks').update((await freshArchivedTask()).id, { deleted: true, version: 1 }),
        expected: 404,
      },
      { name: 'links view', run: (c) => c.collection('links').getOne(archivedLink.id), expected: 'ok' },
      {
        name: 'links create',
        run: async (c) => {
          const [s, t] = [await freshArchivedTask('S'), await freshArchivedTask('T')];
          return c.collection('links').create({ project: archived.id, source: s.id, target: t.id, type: 'e2s', version: 0 });
        },
        expected: 400,
      },
      {
        name: 'links update',
        run: async (c) => {
          const [s, t] = [await freshArchivedTask('S'), await freshArchivedTask('T')];
          const link = await fx.superuser
            .collection('links')
            .create<LinkRecord>({ project: archived.id, source: s.id, target: t.id, type: 'e2s', version: 0 });
          return c.collection('links').update(link.id, { deleted: true, version: 1 });
        },
        expected: 404,
      },
      { name: 'changesets view', run: (c) => c.collection('changesets').getOne(archivedChangeset.id), expected: 'ok' },
      {
        name: 'changesets create',
        run: (c, actor) =>
          c.collection('changesets').create({
            project: archived.id,
            user: actor.record.id,
            summary: 'No debería quedar',
            changes: [{ entity: 'task', id: archivedTasks[0]!.id, op: 'update', before: {}, after: {} }],
          }),
        expected: 400,
      },
    ];

    for (const cell of cells) {
      it.each(ARCHIVED_ACTORS)(`${cell.name} como %s → ${cell.expected}`, async (key) => {
        const actor = fx[key];
        const promise = cell.run(actor.client, actor);
        if (cell.expected === 'ok') await promise;
        else await expectStatus(promise, cell.expected);
      });
    }

    it('nada de lo rechazado quedó escrito', async () => {
      const stored = await fx.superuser.collection('tasks').getFullList<TaskRecord>({ filter: `project = "${archived.id}"` });
      // Solo las del armado (3 + las frescas de las celdas de update), intactas.
      expect(stored.some((t) => t.text === 'Nueva')).toBe(false);
      expect(stored.every((t) => t.version === 0 && !t.deleted)).toBe(true);
      const links = await fx.superuser.collection('links').getFullList<LinkRecord>({ filter: `project = "${archived.id}"` });
      expect(links.every((l) => l.version === 0 && !l.deleted)).toBe(true);
      // El del armado más los que armó el superuser para las dos celdas de "links update".
      expect(links).toHaveLength(1 + ARCHIVED_ACTORS.length);
      const changesets = await fx.superuser.collection('changesets').getList(1, 1, { filter: `project = "${archived.id}"` });
      expect(changesets.totalItems).toBe(1);
    });

    it('el member no desarchiva (404); el admin desarchiva y recién ahí se edita', async () => {
      const { project, tasks } = await archivedProject();
      await expectStatus(fx.member.client.collection('projects').update(project.id, { archived: false }), 404);
      await expectStatus(fx.member.client.collection('tasks').update(tasks[0]!.id, { text: 'x', version: 1 }), 404);

      await fx.admin.client.collection('projects').update(project.id, { archived: false });
      await fx.member.client.collection('tasks').update(tasks[0]!.id, { text: 'x', version: 1 });
      await fx.admin.client.collection('tasks').update(tasks[1]!.id, { text: 'y', version: 1 });

      // Y se vuelve a archivar: otra vez de solo lectura.
      await fx.admin.client.collection('projects').update(project.id, { archived: true });
      await expectStatus(fx.member.client.collection('tasks').update(tasks[0]!.id, { text: 'z', version: 2 }), 404);
      await expectStatus(fx.admin.client.collection('tasks').update(tasks[1]!.id, { text: 'z', version: 2 }), 404);
    });

    it('un batch que toca un proyecto archivado falla entero (400) aunque el resto sea válido', async () => {
      const a = await fx.superuser.collection('tasks').getOne<TaskRecord>(fx.tasks.a.id);
      const frozen = await freshArchivedTask();
      const batch = fx.member.client.createBatch();
      batch.collection('tasks').update(a.id, { text: 'A en batch', version: a.version + 1 });
      batch.collection('tasks').update(frozen.id, { text: 'Archivada', version: 1 });
      expect(batchFailure(await expectStatus(batch.send(), 400))).toMatchObject({ index: 1, status: 404 });
      expect((await fx.superuser.collection('tasks').getOne<TaskRecord>(frozen.id)).version).toBe(0);
      expect(await fx.superuser.collection('tasks').getOne<TaskRecord>(a.id)).toMatchObject({
        text: a.text,
        version: a.version,
      });
    });
  });
});
