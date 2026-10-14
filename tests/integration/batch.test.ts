import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ChangesetRecord,
  type Fixture,
  type LinkRecord,
  type TaskRecord,
  batchFailure,
  createFixture,
  expectStatus,
  taskBody,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

/** Ids de 15 caracteres [a-z0-9] generados en el cliente, como hace /core con `newId`. */
function clientId(): string {
  let id = '';
  while (id.length < 15) id += Math.random().toString(36).slice(2);
  return id.slice(0, 15);
}

// Una acción del usuario = un batch atómico con todas sus escrituras más su changeset.
describe('batch atómico', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  async function countChangesets(): Promise<number> {
    const list = await fx.superuser.collection('changesets').getList(1, 1, { filter: `project = "${fx.project.id}"` });
    return list.totalItems;
  }

  it('crea tareas, un link entre ellas y el changeset en un solo batch (ids del cliente)', async () => {
    const first = clientId();
    const second = clientId();
    const linkId = clientId();
    const batch = fx.member.client.createBatch();
    batch.collection('tasks').create(taskBody({ id: first, project: fx.project.id, text: 'Nueva 1' }));
    batch
      .collection('tasks')
      .create(taskBody({ id: second, project: fx.project.id, text: 'Nueva 2', parent: first }));
    batch.collection('links').create({
      id: linkId,
      project: fx.project.id,
      source: first,
      target: second,
      type: 'e2s',
      version: 0,
    });
    batch.collection('changesets').create({
      project: fx.project.id,
      user: fx.member.record.id,
      summary: 'Creó dos tareas enlazadas',
      changes: [
        { entity: 'task', id: first, op: 'create', before: null, after: { text: 'Nueva 1' } },
        { entity: 'task', id: second, op: 'create', before: null, after: { text: 'Nueva 2' } },
        { entity: 'link', id: linkId, op: 'create', before: null, after: { source: first, target: second } },
      ],
    });

    const results = await batch.send();
    expect(results.map((result) => result.status)).toEqual([200, 200, 200, 200]);

    const link = await fx.member.client.collection('links').getOne<LinkRecord>(linkId);
    expect(link).toMatchObject({ source: first, target: second, version: 0 });
    const child = await fx.member.client.collection('tasks').getOne<TaskRecord>(second);
    expect(child.parent).toBe(first);
  });

  it.each([
    ['al final, el changeset a nombre de otro usuario', 'changeset-ajeno'],
    ['al medio, un update con versión vieja', 'version-vieja'],
    ['al final, una tarea en un proyecto ajeno', 'proyecto-ajeno'],
    ['al principio, un delete físico', 'delete'],
  ])('si una operación falla (%s), no queda nada escrito', async (_label, kind) => {
    const a = await fx.superuser.collection('tasks').getOne<TaskRecord>(fx.tasks.a.id);
    const b = await fx.superuser.collection('tasks').getOne<TaskRecord>(fx.tasks.b.id);
    const changesetsBefore = await countChangesets();
    const newTaskId = clientId();

    const batch = fx.member.client.createBatch();
    if (kind === 'delete') batch.collection('tasks').delete(b.id);
    batch.collection('tasks').update(a.id, { text: 'A editada', version: a.version + 1 });
    if (kind === 'version-vieja') batch.collection('tasks').update(b.id, { text: 'B editada', version: b.version });
    else batch.collection('tasks').update(b.id, { text: 'B editada', version: b.version + 1 });
    batch.collection('tasks').create(taskBody({ id: newTaskId, project: fx.project.id, text: 'Nueva' }));
    batch.collection('changesets').create({
      project: fx.project.id,
      user: kind === 'changeset-ajeno' ? fx.admin.record.id : fx.member.record.id,
      summary: 'Edición que no debe quedar',
      changes: [{ entity: 'task', id: a.id, op: 'update', before: { text: a.text }, after: { text: 'A editada' } }],
    });
    if (kind === 'proyecto-ajeno') {
      batch.collection('tasks').create(taskBody({ project: fx.otherProject.id, text: 'Intrusa' }));
    }

    const error = await expectStatus(batch.send(), 400);
    const failure = batchFailure(error);
    const expected = {
      'changeset-ajeno': { index: 3, status: 400 },
      'version-vieja': { index: 1, status: 404 },
      'proyecto-ajeno': { index: 4, status: 400 },
      delete: { index: 0, status: 403 },
    }[kind];
    expect(failure).toMatchObject(expected!);

    const storedA = await fx.superuser.collection('tasks').getOne<TaskRecord>(a.id);
    const storedB = await fx.superuser.collection('tasks').getOne<TaskRecord>(b.id);
    expect(storedA).toMatchObject({ text: a.text, version: a.version });
    expect(storedB).toMatchObject({ text: b.text, version: b.version });
    await expectStatus(fx.superuser.collection('tasks').getOne(newTaskId), 404);
    expect(await countChangesets()).toBe(changesetsBefore);
  });

  // Regresión: una acción válida en el proyecto propio no puede "colar" escrituras en uno ajeno.
  it.each([
    ['un update de una tarea ajena', 'update-ajeno'],
    ['un link en el proyecto ajeno', 'link-ajeno'],
  ])('un batch que mezcla %s falla entero (400) y no escribe nada', async (_label, kind) => {
    const a = await fx.superuser.collection('tasks').getOne<TaskRecord>(fx.tasks.a.id);
    const other = await fx.superuser.collection('tasks').getOne<TaskRecord>(fx.otherTask.id);
    const extra = await fx.superuser
      .collection('tasks')
      .create<TaskRecord>(taskBody({ project: fx.otherProject.id, text: 'Ajena 2' }));
    const changesetsBefore = await countChangesets();
    const newTaskId = clientId();

    const batch = fx.member.client.createBatch();
    batch.collection('tasks').update(a.id, { text: 'A editada', version: a.version + 1 });
    batch.collection('tasks').create(taskBody({ id: newTaskId, project: fx.project.id, text: 'Nueva' }));
    if (kind === 'update-ajeno') {
      batch.collection('tasks').update(other.id, { text: 'Pisada', version: other.version + 1 });
    } else {
      batch.collection('links').create({
        project: fx.otherProject.id,
        source: other.id,
        target: extra.id,
        type: 'e2s',
        version: 0,
      });
    }
    batch.collection('changesets').create({
      project: fx.project.id,
      user: fx.member.record.id,
      summary: 'Edición que no debe quedar',
      changes: [{ entity: 'task', id: a.id, op: 'update', before: { text: a.text }, after: { text: 'A editada' } }],
    });

    const error = await expectStatus(batch.send(), 400);
    expect(batchFailure(error)).toMatchObject({ index: 2, status: kind === 'update-ajeno' ? 404 : 400 });

    expect(await fx.superuser.collection('tasks').getOne<TaskRecord>(a.id)).toMatchObject({
      text: a.text,
      version: a.version,
    });
    expect(await fx.superuser.collection('tasks').getOne<TaskRecord>(other.id)).toMatchObject({
      text: other.text,
      version: other.version,
    });
    await expectStatus(fx.superuser.collection('tasks').getOne(newTaskId), 404);
    const foreignLinks = await fx.superuser.collection('links').getList(1, 1, { filter: `source = "${other.id}"` });
    expect(foreignLinks.totalItems).toBe(0);
    expect(await countChangesets()).toBe(changesetsBefore);
  });
});

// Con los rate limits por defecto de la migración (sin variables RATE_LIMIT_*): las sub-requests
// de un batch también consumen rate limit (contador por colección y acción, regla `/api/`).
describe('batch grande con los rate limits por defecto', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;
  let tasks: TaskRecord[];

  beforeAll(async () => {
    pb = await startPb({
      env: {
        RATE_LIMIT_API_MAX: null,
        RATE_LIMIT_API_DURATION: null,
        RATE_LIMIT_AUTH_MAX: null,
        RATE_LIMIT_AUTH_DURATION: null,
        RATE_LIMIT_RESET_MAX: null,
        RATE_LIMIT_RESET_DURATION: null,
        BATCH_MAX_REQUESTS: null,
        BATCH_TIMEOUT: null,
      },
    });
    fx = await createFixture(pb);
    // El superuser no tiene rate limit: arma 199 tareas sin consumir contadores.
    const setup = fx.superuser.createBatch();
    for (let i = 0; i < 199; i++) {
      setup.collection('tasks').create(taskBody({ project: fx.project.id, text: `T${i}`, sort: i }));
    }
    const created = await setup.send();
    tasks = created.map((result) => result.body as TaskRecord);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('usa los defaults: batch de hasta 200 y /api/ con 300 cada 10 s', async () => {
    const settings = await fx.superuser.settings.getAll();
    expect(settings.batch).toMatchObject({ enabled: true, maxRequests: 200, timeout: 10 });
    expect(settings.rateLimits).toMatchObject({
      enabled: true,
      rules: [
        { label: '*:auth', audience: '', maxRequests: 10, duration: 60 },
        { label: '*:requestPasswordReset', audience: '', maxRequests: 10, duration: 300 },
        { label: '/api/', audience: '', maxRequests: 300, duration: 10 },
      ],
    });
  });

  function cascadeBatch(count: number, version: number) {
    const batch = fx.member.client.createBatch();
    for (const task of tasks.slice(0, count - 1)) {
      batch.collection('tasks').update(task.id, { sort: task.sort + 1000, version });
    }
    batch.collection('changesets').create({
      project: fx.project.id,
      user: fx.member.record.id,
      summary: `Cascada de ${count - 1} tareas`,
      changes: tasks.slice(0, count - 1).map((task) => ({ entity: 'task', id: task.id, op: 'update', before: {}, after: {} })),
    });
    return batch;
  }

  it('un batch de 50 operaciones y otro de 200 pasan sin chocar con el rate limit', async () => {
    const fifty = await cascadeBatch(50, 1).send();
    expect(fifty).toHaveLength(50);
    expect(fifty.every((result) => result.status === 200)).toBe(true);

    // 49 + 199 updates de tasks en la misma ventana: 248 de 300.
    const full = await cascadeBatch(200, 2).send();
    expect(full).toHaveLength(200);
    expect(full.every((result) => result.status === 200)).toBe(true);
  });

  it('un batch de más de BATCH_MAX_REQUESTS operaciones se rechaza entero', async () => {
    const batch = fx.member.client.createBatch();
    for (let i = 0; i < 201; i++) {
      batch.collection('changesets').create({
        project: fx.project.id,
        user: fx.member.record.id,
        summary: `Exceso ${i}`,
        changes: [{ entity: 'task', id: 'x', op: 'update', before: {}, after: {} }],
      });
    }
    await expectStatus(batch.send(), 400);
    const list = await fx.superuser
      .collection('changesets')
      .getList<ChangesetRecord>(1, 1, { filter: 'summary ~ "Exceso"' });
    expect(list.totalItems).toBe(0);
  });
});
