import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ChangesetRecord, type Fixture, createFixture, expectStatus } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

// El log de changesets es append-only (AGENTS §6.1): update y delete en null, y solo se crea a
// nombre propio.
describe('changesets append-only', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  function body(user: string, extra: Record<string, unknown> = {}) {
    return {
      project: fx.project.id,
      user,
      summary: 'Movió A',
      changes: [{ entity: 'task', id: fx.tasks.a.id, op: 'update', before: { start: 'x' }, after: { start: 'y' } }],
      ...extra,
    };
  }

  it.each(['admin', 'member'] as const)('%s no puede editar ni borrar un changeset (403)', async (who) => {
    const changesets = fx[who].client.collection('changesets');
    await expectStatus(changesets.update(fx.changeset.id, { summary: 'reescrito' }), 403);
    await expectStatus(changesets.delete(fx.changeset.id), 403);

    const stored = await fx.superuser.collection('changesets').getOne<ChangesetRecord>(fx.changeset.id);
    expect(stored.summary).toBe(fx.changeset.summary);
  });

  it('tampoco dentro de un batch', async () => {
    const batch = fx.member.client.createBatch();
    batch.collection('changesets').update(fx.changeset.id, { summary: 'reescrito' });
    await expectStatus(batch.send(), 400);
    const batchDelete = fx.admin.client.createBatch();
    batchDelete.collection('changesets').delete(fx.changeset.id);
    await expectStatus(batchDelete.send(), 400);
    await fx.superuser.collection('changesets').getOne(fx.changeset.id);
  });

  it.each(['admin', 'member'] as const)('%s crea a su nombre, pero no a nombre de otro (400)', async (who) => {
    const actor = fx[who];
    const other = who === 'admin' ? fx.member : fx.admin;
    const changesets = actor.client.collection('changesets');

    const own = await changesets.create<ChangesetRecord>(body(actor.record.id));
    expect(own.user).toBe(actor.record.id);

    await expectStatus(changesets.create(body(other.record.id)), 400);
    await expectStatus(changesets.create({ ...body(actor.record.id), user: undefined }), 400);
  });

  it('un no miembro no crea changesets en el proyecto', async () => {
    await expectStatus(fx.nonMember.client.collection('changesets').create(body(fx.nonMember.record.id)), 400);
  });

  it('reverts apunta a un changeset del mismo proyecto', async () => {
    const changesets = fx.member.client.collection('changesets');
    const revert = await changesets.create<ChangesetRecord>(
      body(fx.member.record.id, { summary: 'Revirtió', reverts: fx.changeset.id }),
    );
    expect(revert.reverts).toBe(fx.changeset.id);

    const foreign = await fx.superuser.collection('changesets').create<ChangesetRecord>({
      project: fx.otherProject.id,
      user: fx.nonMember.record.id,
      summary: 'Ajeno',
      changes: [{ entity: 'task', id: fx.otherTask.id, op: 'update', before: {}, after: {} }],
    });
    await expectStatus(changesets.create(body(fx.member.record.id, { reverts: foreign.id })), 400);
  });
});
