import { ClientResponseError } from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ChangesetRecord,
  type Fixture,
  type TaskRecord,
  batchFailure,
  createFixture,
  expectStatus,
  taskBody,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

// Concurrencia optimista (AGENTS §6.2): cada update manda `version = versión_leída + 1` y la
// update rule exige `@request.body.version > version`. Todas las escrituras de una acción van en
// un batch atómico junto con su changeset.
describe('concurrencia optimista con version', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  async function freshTask(text: string): Promise<TaskRecord> {
    return fx.superuser.collection('tasks').create<TaskRecord>(taskBody({ project: fx.project.id, text }));
  }

  it('dos updates con la misma versión base: el segundo falla con 404 y no escribe', async () => {
    const task = await freshTask('Secuencial');
    const tasks = fx.member.client.collection('tasks');

    const first = await tasks.update<TaskRecord>(task.id, { text: 'primero', version: task.version + 1 });
    expect(first.version).toBe(1);

    await expectStatus(tasks.update(task.id, { text: 'segundo', version: task.version + 1 }), 404);

    const stored = await tasks.getOne<TaskRecord>(task.id);
    expect(stored).toMatchObject({ text: 'primero', version: 1 });
  });

  it('rechaza un update sin version, con la misma versión o con una menor', async () => {
    const task = await freshTask('Sin version');
    const tasks = fx.member.client.collection('tasks');
    await tasks.update(task.id, { text: 'v1', version: 1 });
    await tasks.update(task.id, { text: 'v2', version: 2 });

    await expectStatus(tasks.update(task.id, { text: 'sin version' }), 404);
    await expectStatus(tasks.update(task.id, { text: 'igual', version: 2 }), 404);
    await expectStatus(tasks.update(task.id, { text: 'menor', version: 1 }), 404);

    // El admin tampoco saltea la versión: la regla es para todos menos el superuser.
    await expectStatus(fx.admin.client.collection('tasks').update(task.id, { text: 'admin', version: 2 }), 404);

    const stored = await tasks.getOne<TaskRecord>(task.id);
    expect(stored).toMatchObject({ text: 'v2', version: 2 });
  });

  it('links: misma regla de versión', async () => {
    const links = fx.member.client.collection('links');
    await expectStatus(links.update(fx.link.id, { deleted: true }), 404);
    await expectStatus(links.update(fx.link.id, { deleted: true, version: fx.link.version }), 404);
  });

  it('dentro de un batch, la versión vieja hace fallar el batch entero con 400', async () => {
    const task = await freshTask('Batch secuencial');
    await fx.member.client.collection('tasks').update(task.id, { text: 'v1', version: 1 });

    const batch = fx.member.client.createBatch();
    batch.collection('tasks').update(task.id, { text: 'base vieja', version: 1 });
    batch.collection('changesets').create({
      project: fx.project.id,
      user: fx.member.record.id,
      summary: 'Editó una tarea',
      changes: [{ entity: 'task', id: task.id, op: 'update', before: { text: 'v1' }, after: { text: 'base vieja' } }],
    });

    const error = await expectStatus(batch.send(), 400);
    expect(batchFailure(error)).toMatchObject({ index: 0, status: 404 });
  });

  // Cada batch corre en una transacción y PocketBase serializa las transacciones (una sola
  // conexión de escritura): la regla de versión se evalúa adentro, con el estado ya commiteado
  // por el batch anterior. Se repite varias rondas para no pasar por suerte.
  it.each([1, 2, 3, 4, 5])('N batches concurrentes con la misma versión base: pasa exactamente uno (ronda %i)', async (round) => {
    const N = 12;
    const prefix = `ronda ${round} intento `;
    const task = await freshTask(`Carrera ${round}`);
    const sibling = await freshTask(`Carrera ${round} (hermana)`);
    const actors = [fx.member, fx.admin];

    const attempts = Array.from({ length: N }, (_, i) => {
      const actor = actors[i % actors.length]!;
      const label = `${prefix}${i}`;
      const batch = actor.client.createBatch();
      batch.collection('tasks').update(task.id, { text: label, version: task.version + 1 });
      batch.collection('tasks').update(sibling.id, { text: label, version: sibling.version + 1 });
      batch.collection('changesets').create({
        project: fx.project.id,
        user: actor.record.id,
        summary: label,
        changes: [{ entity: 'task', id: task.id, op: 'update', before: { text: task.text }, after: { text: label } }],
      });
      return batch.send();
    });

    const results = await Promise.allSettled(attempts);
    const fulfilled = results.flatMap((result, i) => (result.status === 'fulfilled' ? [i] : []));
    const rejected = results.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []));

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(N - 1);
    for (const reason of rejected) {
      expect(reason).toBeInstanceOf(ClientResponseError);
      const error = reason as ClientResponseError;
      expect(error.status).toBe(400);
      expect(batchFailure(error)).toMatchObject({ index: 0, status: 404 });
    }

    const winner = `${prefix}${fulfilled[0]}`;
    const stored = await fx.superuser.collection('tasks').getOne<TaskRecord>(task.id);
    const storedSibling = await fx.superuser.collection('tasks').getOne<TaskRecord>(sibling.id);
    expect(stored).toMatchObject({ text: winner, version: 1 });
    expect(storedSibling).toMatchObject({ text: winner, version: 1 });

    const changesets = await fx.superuser
      .collection('changesets')
      .getFullList<ChangesetRecord>({ filter: fx.superuser.filter('summary ~ {:prefix}', { prefix }) });
    expect(changesets.map((changeset) => changeset.summary)).toEqual([winner]);
  });
});
