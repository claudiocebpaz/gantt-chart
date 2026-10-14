import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Fixture,
  type LinkRecord,
  type TaskRecord,
  createFixture,
  expectStatus,
  taskBody,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

describe('tasks y links: borrado lógico e integridad por proyecto', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it.each(['admin', 'member'] as const)('%s no puede borrar físicamente tareas ni links (403)', async (who) => {
    const client = fx[who].client;
    await expectStatus(client.collection('tasks').delete(fx.tasks.milestone.id), 403);
    await expectStatus(client.collection('links').delete(fx.link.id), 403);
    await fx.superuser.collection('tasks').getOne(fx.tasks.milestone.id);
    await fx.superuser.collection('links').getOne(fx.link.id);
  });

  it('el borrado lógico es un update con versión (y se puede restaurar)', async () => {
    const task = await fx.superuser.collection('tasks').create<TaskRecord>(
      taskBody({ project: fx.project.id, text: 'Borrable' }),
    );
    const tasks = fx.member.client.collection('tasks');
    const deleted = await tasks.update<TaskRecord>(task.id, { deleted: true, version: 1 });
    expect(deleted).toMatchObject({ deleted: true, version: 1 });
    const restored = await tasks.update<TaskRecord>(task.id, { deleted: false, version: 2 });
    expect(restored).toMatchObject({ deleted: false, version: 2 });
  });

  it('una tarea nace con version 0 y con fase del mismo proyecto (400 si no)', async () => {
    const tasks = fx.member.client.collection('tasks');
    const ok = await tasks.create<TaskRecord>(taskBody({ project: fx.project.id, parent: fx.tasks.phase.id }));
    expect(ok.version).toBe(0);
    const withoutVersion = taskBody({ project: fx.project.id });
    delete withoutVersion.version;
    expect((await tasks.create<TaskRecord>(withoutVersion)).version).toBe(0);

    await expectStatus(tasks.create({ ...taskBody({ project: fx.project.id }), version: 3 }), 400);
    await expectStatus(tasks.create(taskBody({ project: fx.project.id, parent: fx.otherTask.id })), 400);
    await expectStatus(tasks.create(taskBody({ project: fx.otherProject.id })), 400);
  });

  it('una tarea no cambia de proyecto ni pasa a una fase de otro proyecto (404)', async () => {
    const task = await fx.superuser.collection('tasks').create<TaskRecord>(
      taskBody({ project: fx.project.id, text: 'Quieta' }),
    );
    const tasks = fx.admin.client.collection('tasks');
    await expectStatus(tasks.update(task.id, { project: fx.otherProject.id, version: 1 }), 404);
    await expectStatus(tasks.update(task.id, { parent: fx.otherTask.id, version: 1 }), 404);

    // Reenviar el mismo proyecto no es un cambio; pasar a una fase propia o a la raíz, sí se puede.
    await tasks.update(task.id, { project: fx.project.id, parent: fx.tasks.phase.id, version: 1 });
    const moved = await tasks.update<TaskRecord>(task.id, { parent: '', version: 2 });
    expect(moved).toMatchObject({ parent: '', version: 2, project: fx.project.id });
  });

  it('un link une tareas del mismo proyecto, nace con version 0 y no cambia de extremos', async () => {
    const tasks = fx.superuser.collection('tasks');
    const s = await tasks.create<TaskRecord>(taskBody({ project: fx.project.id, text: 'S' }));
    const t = await tasks.create<TaskRecord>(taskBody({ project: fx.project.id, text: 'T' }));
    const links = fx.member.client.collection('links');
    const base = { project: fx.project.id, type: 'e2s', version: 0 };

    await expectStatus(links.create({ ...base, source: s.id, target: fx.otherTask.id }), 400);
    await expectStatus(links.create({ ...base, project: fx.otherProject.id, source: s.id, target: t.id }), 400);
    await expectStatus(links.create({ ...base, source: s.id, target: t.id, version: 1 }), 400);

    const link = await links.create<LinkRecord>({ ...base, source: s.id, target: t.id });
    // Índice único source + target: no se duplica (se restaura el existente con un update).
    await expectStatus(links.create({ ...base, source: s.id, target: t.id }), 400);

    await expectStatus(links.update(link.id, { target: fx.tasks.b.id, version: 1 }), 404);
    await expectStatus(links.update(link.id, { source: fx.tasks.b.id, version: 1 }), 404);
    await expectStatus(links.update(link.id, { project: fx.otherProject.id, version: 1 }), 404);
    const deleted = await links.update<LinkRecord>(link.id, { deleted: true, version: 1 });
    expect(deleted).toMatchObject({ deleted: true, version: 1, source: s.id, target: t.id });
  });

  it('un no miembro no ve ni toca las tareas y links del proyecto', async () => {
    const client = fx.nonMember.client;
    expect((await client.collection('tasks').getList(1, 50, { filter: `project = "${fx.project.id}"` })).totalItems).toBe(0);
    expect((await client.collection('links').getList(1, 50)).totalItems).toBe(0);
    await expectStatus(client.collection('tasks').getOne(fx.tasks.a.id), 404);
    await expectStatus(client.collection('tasks').update(fx.tasks.a.id, { text: 'x', version: 1 }), 404);
    await expectStatus(client.collection('links').update(fx.link.id, { deleted: true, version: 1 }), 404);
    // Ve lo suyo.
    await client.collection('tasks').getOne(fx.otherTask.id);
  });
});
