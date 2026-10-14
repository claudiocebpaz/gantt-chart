import { type Change, detectConflicts, type Task, toLinkData, toTaskData } from '@core/domain';
import { type CommitBatch, SyncEngine, type Write } from '@core/sync';
import { newId } from '@/pb/ids';
import { PbTransport } from '@/pb/transport';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryStore, Notifications } from '../core/sync/fakes';
import {
  type ChangesetRecord,
  type Fixture,
  expectStatus,
  newClient,
  pbDate,
  taskBody,
  type TaskRecord,
  createFixture,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';
import { batchFor, domainCtx, emptyEvents, RecordingTransport, stateOf, waitFor } from './helpers/sync';

// PbTransport contra un PocketBase real: carga, batch atómico con versiones, errores tipados,
// realtime (incluido el eco propio y la reconexión) y fechas date-only sin corrimientos.
describe('PbTransport', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;
  let member: PbTransport;
  let admin: PbTransport;
  let deleted: TaskRecord;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
    member = new PbTransport(fx.member.client);
    admin = new PbTransport(fx.admin.client);
    deleted = await fx.superuser
      .collection('tasks')
      .create<TaskRecord>({ ...taskBody({ project: fx.project.id, text: 'Borrada', sort: 9 }), deleted: true });
  });

  afterAll(async () => {
    await pb?.stop();
  });

  const memberId = () => fx.member.record.id;
  const adminId = () => fx.admin.record.id;

  describe('loadProject', () => {
    it('trae el proyecto, los miembros, las tareas y links (con los borrados) y el historial', async () => {
      const snapshot = await member.loadProject(fx.project.id);

      expect(snapshot.project).toEqual({
        id: fx.project.id,
        name: 'Proyecto',
        description: '',
        owner: adminId(),
        archived: false,
      });
      expect(snapshot.members).toEqual([{ id: memberId(), name: 'Miembro', avatarUrl: null, avatarLargeUrl: null }]);

      expect(snapshot.tasks.map((t) => t.id).sort()).toEqual(
        [fx.tasks.phase.id, fx.tasks.a.id, fx.tasks.b.id, fx.tasks.milestone.id, deleted.id].sort(),
      );
      expect(snapshot.tasks.find((t) => t.id === fx.tasks.a.id)).toEqual({
        id: fx.tasks.a.id,
        project: fx.project.id,
        text: 'A',
        start: '2026-03-02',
        end: '2026-03-03',
        progress: 0,
        type: 'task',
        parent: fx.tasks.phase.id,
        assignee: memberId(),
        sort: 1,
        version: 0,
        deleted: false,
      });
      const phase = snapshot.tasks.find((t) => t.id === fx.tasks.phase.id);
      expect(phase).toMatchObject({ type: 'summary', parent: null, assignee: null, end: '2026-03-06' });
      expect(snapshot.tasks.find((t) => t.id === deleted.id)?.deleted).toBe(true);

      expect(snapshot.links).toEqual([
        {
          id: fx.link.id,
          project: fx.project.id,
          source: fx.tasks.a.id,
          target: fx.tasks.b.id,
          type: 'e2s',
          version: 0,
          deleted: false,
        },
      ]);
      expect(snapshot.history).toHaveLength(1);
      expect(snapshot.history[0]).toMatchObject({
        id: fx.changeset.id,
        project: fx.project.id,
        user: memberId(),
        summary: 'Creó el proyecto de prueba',
        reverts: null,
        author: { id: memberId(), name: 'Miembro', avatarUrl: null },
      });
      expect(snapshot.history[0]?.created).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('un no miembro no puede cargar el proyecto', async () => {
      await expectStatus(new PbTransport(fx.nonMember.client).loadProject(fx.project.id), 404);
    });
  });

  describe('commit', () => {
    it('manda escrituras y changeset en un batch: versiones +1 y changeset creado con su autor', async () => {
      const snapshot = await member.loadProject(fx.project.id);
      const before = new Map(snapshot.tasks.map((t) => [t.id, t.version]));
      const batch = batchFor(stateOf(snapshot), { type: 'move-task', id: fx.tasks.a.id, days: 1 }, domainCtx(memberId()));
      expect(batch.writes.length).toBeGreaterThan(1); // A empuja a B y recalcula la fase

      const result = await member.commit(batch);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.changeset).toMatchObject({
        id: batch.changeset.id,
        summary: batch.changeset.summary,
        changes: batch.changeset.changes,
        reverts: null,
        author: { id: memberId(), name: 'Miembro' },
      });
      expect(result.changeset.created).not.toBe('');

      for (const w of batch.writes) {
        if (w.op !== 'update') throw new Error('se esperaban updates');
        const record = await fx.superuser.collection('tasks').getOne<TaskRecord>(w.id);
        expect(record.version).toBe((before.get(w.id) ?? -1) + 1);
      }
      const stored = await fx.superuser.collection('changesets').getOne<ChangesetRecord>(batch.changeset.id);
      expect(stored).toMatchObject({ user: memberId(), project: fx.project.id, changes: batch.changeset.changes });

      // Lo que queda en el servidor es exactamente el estado optimista.
      const after = await member.loadProject(fx.project.id);
      for (const t of batch.next.tasks.values()) {
        expect(after.tasks.find((x) => x.id === t.id)).toEqual(t);
      }
    });

    it('crea tareas y links con ids del cliente y borra lógicamente, en un batch cada acción', async () => {
      const ctx = domainCtx(memberId());
      let state = stateOf(await member.loadProject(fx.project.id));
      const createFirst = batchFor(state, { type: 'create-task', task: { project: fx.project.id, text: 'Nueva', start: '2026-03-09' } }, ctx);
      expect((await member.commit(createFirst)).ok).toBe(true);
      state = createFirst.next;
      const first = createFirst.writes[0];
      if (first?.op !== 'create') throw new Error('se esperaba un create');

      const linked = batchFor(state, { type: 'create-link', source: fx.tasks.milestone.id, target: first.record.id }, ctx);
      expect((await member.commit(linked)).ok).toBe(true);
      state = linked.next;

      const removed = batchFor(state, { type: 'delete-task', id: first.record.id }, ctx);
      expect(removed.writes.map((w) => [w.entity, w.op])).toEqual([
        ['task', 'update'],
        ['link', 'update'],
      ]);
      expect((await member.commit(removed)).ok).toBe(true);

      const after = await member.loadProject(fx.project.id);
      expect(after.tasks.find((t) => t.id === first.record.id)).toMatchObject({ deleted: true, version: 1 });
      expect(after.links.find((l) => l.target === first.record.id)).toMatchObject({ deleted: true, version: 1 });
    });

    it('conflicto de versión: error tipado con el índice de la escritura vieja y nada escrito', async () => {
      const memberSnapshot = await member.loadProject(fx.project.id);
      const adminSnapshot = await admin.loadProject(fx.project.id);

      // El miembro mueve A con lo que leyó: la cascada toca varias tareas (A, B y la fase).
      const memberBatch = batchFor(
        stateOf(memberSnapshot),
        { type: 'move-task', id: fx.tasks.a.id, days: 2 },
        domainCtx(memberId()),
      );
      const staleIndex = memberBatch.writes.length - 1;
      const stale = memberBatch.writes[staleIndex];
      if (staleIndex < 1 || stale?.op !== 'update') throw new Error('se esperaban varios updates');

      // Antes de que el miembro mande su batch, el admin (otro cliente) cambia la última de esas tareas.
      const adminBatch = batchFor(
        stateOf(adminSnapshot),
        { type: 'update-task', id: stale.id, fields: { text: 'Del admin' } },
        domainCtx(adminId()),
      );
      expect((await admin.commit(adminBatch)).ok).toBe(true);

      const result = await member.commit(memberBatch);
      expect(result).toEqual({
        ok: false,
        error: { code: 'version-conflict', status: 404, index: staleIndex, message: expect.any(String) as string },
      });
      // Atómico: ni el changeset ni ninguna de las otras escrituras quedaron guardadas (la vieja
      // tiene la versión que escribió el admin).
      await expectStatus(fx.superuser.collection('changesets').getOne(memberBatch.changeset.id), 404);
      for (const w of memberBatch.writes) {
        if (w.op !== 'update') continue;
        const record = await fx.superuser.collection('tasks').getOne<TaskRecord>(w.id);
        expect(record.version).toBe(w.id === stale.id ? stale.version : w.version - 1);
      }

      // fetch trae lo del admin.
      const [fresh] = await member.fetch('task', [stale.id]);
      expect(fresh).toMatchObject({ text: 'Del admin', version: stale.version });
    });

    it('validation: un link duplicado (índice único) y una tarea en un proyecto ajeno', async () => {
      const snapshot = await member.loadProject(fx.project.id);
      const duplicate: Write = {
        entity: 'link',
        op: 'create',
        record: {
          id: newId(),
          project: fx.project.id,
          source: fx.tasks.a.id,
          target: fx.tasks.b.id,
          type: 'e2s',
          version: 0,
          deleted: false,
        },
      };
      const changeset = batchFor(stateOf(snapshot), { type: 'update-task', id: fx.tasks.milestone.id, fields: { progress: 1 } }, domainCtx(memberId())).changeset;
      const result = await member.commit({ writes: [duplicate], changeset });
      expect(result).toMatchObject({ ok: false, error: { code: 'validation', status: 400, index: 0 } });

      const foreign = batchFor(
        stateOf(snapshot),
        { type: 'create-task', task: { project: fx.project.id, text: 'Intrusa', start: '2026-03-02' } },
        domainCtx(fx.nonMember.record.id),
      );
      const intruder = await new PbTransport(fx.nonMember.client).commit(foreign);
      expect(intruder).toMatchObject({ ok: false, error: { code: 'validation', status: 400, index: 0 } });
    });

    it('network: sin servidor', async () => {
      const offline = new PbTransport(newClient('http://127.0.0.1:9'));
      const snapshot = await member.loadProject(fx.project.id);
      const batch = batchFor(stateOf(snapshot), { type: 'update-task', id: fx.tasks.milestone.id, fields: { progress: 2 } }, domainCtx(memberId()));
      const result = await offline.commit(batch);
      expect(result).toMatchObject({ ok: false, error: { code: 'network' } });
    });
  });

  describe('fetch, getChangeset y loadChangesets', () => {
    it('fetch trae por id en tandas, sin repetir y omitiendo lo que no existe', async () => {
      const ctx = domainCtx(memberId());
      let state = stateOf(await member.loadProject(fx.project.id));
      const writes: Write[] = [];
      const changes: CommitBatch['changeset']['changes'] = [];
      let changeset: CommitBatch['changeset'] | null = null;
      for (let i = 0; i < 45; i++) {
        const batch = batchFor(state, { type: 'create-task', task: { project: fx.project.id, text: `Masiva ${i}`, start: '2026-05-04' } }, ctx);
        writes.push(...batch.writes);
        changes.push(...batch.changeset.changes);
        changeset ??= batch.changeset;
        state = batch.next;
      }
      if (!changeset) throw new Error('sin changeset');
      expect((await member.commit({ writes, changeset: { ...changeset, changes } })).ok).toBe(true);

      const ids = writes.map((w) => (w.op === 'create' ? w.record.id : w.id));
      const fetched = await member.fetch('task', [...ids, ids[0] ?? '', 'noexiste000000a']);
      expect(fetched.map((t) => t.id).sort()).toEqual([...ids].sort());
      expect(fetched.every((t) => t.start === '2026-05-04' && t.version === 0)).toBe(true);

      const links = await member.fetch('link', [fx.link.id]);
      expect(links).toHaveLength(1);
      expect(await new PbTransport(fx.nonMember.client).fetch('task', ids.slice(0, 3))).toEqual([]);
    });

    it('getChangeset por id (null si no existe o no se ve) y loadChangesets con filtro por usuario', async () => {
      expect(await member.getChangeset(fx.changeset.id)).toMatchObject({ id: fx.changeset.id, author: { name: 'Miembro' } });
      expect(await member.getChangeset('noexiste000000a')).toBeNull();
      expect(await new PbTransport(fx.nonMember.client).getChangeset(fx.changeset.id)).toBeNull();

      // Al menos un changeset del admin, para el filtro.
      const snapshot = await admin.loadProject(fx.project.id);
      const own = batchFor(stateOf(snapshot), { type: 'update-task', id: fx.tasks.milestone.id, fields: { progress: 5 } }, domainCtx(adminId()));
      expect((await admin.commit(own)).ok).toBe(true);

      const all = await member.loadChangesets(fx.project.id);
      expect(all.items.length).toBeGreaterThan(1);
      expect(all.items[0]?.id).toBe(own.changeset.id);
      expect(all.items.at(-1)?.id).toBe(fx.changeset.id); // del más nuevo al más viejo
      const byAdmin = await member.loadChangesets(fx.project.id, { user: adminId() });
      expect(byAdmin.items.length).toBeGreaterThan(0);
      expect(byAdmin.items.every((c) => c.user === adminId() && c.author?.name === 'Admin')).toBe(true);
      const paged = await member.loadChangesets(fx.project.id, { perPage: 1, page: 2 });
      expect(paged).toMatchObject({ page: 2, perPage: 1, hasMore: true });
      expect(paged.items).toHaveLength(1);
    });

    it('un changeset viejo o externo llega con el contrato del dominio y no da conflictos falsos', async () => {
      const state = stateOf(await member.loadProject(fx.project.id));
      const phase = state.tasks.get(fx.tasks.phase.id)!; // sin fase ni responsable
      const a = state.tasks.get(fx.tasks.a.id)!;
      const link = state.links.get(fx.link.id)!;
      // Como lo escribiría un script con el formato de PocketBase: fechas completas, '' y version.
      const asPb = (t: Task) => ({
        ...t,
        start: pbDate(t.start),
        end: pbDate(t.end),
        parent: t.parent ?? '',
        assignee: t.assignee ?? '',
      });
      const external = await fx.superuser.collection('changesets').create<ChangesetRecord>({
        project: fx.project.id,
        user: adminId(),
        summary: 'Importado',
        changes: [
          { entity: 'task', id: phase.id, op: 'update', before: { ...asPb(phase), text: 'Antes' }, after: asPb(phase) },
          { entity: 'task', id: a.id, op: 'update', before: { ...asPb(a), assignee: '' }, after: asPb(a) },
          { entity: 'link', id: link.id, op: 'create', before: null, after: link },
        ],
      });

      // Sin normalizar, el dominio ve conflictos que no existen (lo que pasaba con el seed).
      const raw = external.changes as unknown as Change[];
      expect(detectConflicts({ ...external, changes: raw }, state).length).toBeGreaterThan(0);

      for (const entry of [
        await member.getChangeset(external.id),
        (await member.loadChangesets(fx.project.id)).items.find((c) => c.id === external.id),
      ]) {
        expect(entry!.changes).toEqual([
          {
            entity: 'task',
            id: phase.id,
            op: 'update',
            before: { ...toTaskData(phase), text: 'Antes' },
            after: toTaskData(phase),
          },
          { entity: 'task', id: a.id, op: 'update', before: { ...toTaskData(a), assignee: null }, after: toTaskData(a) },
          { entity: 'link', id: link.id, op: 'create', before: null, after: toLinkData(link) },
        ]);
        expect(detectConflicts(entry!, state)).toEqual([]);
      }

      // Un snapshot parcial queda parcial: solo se normalizan las claves que trae.
      expect((await member.getChangeset(fx.changeset.id))!.changes[0]!.after).toEqual({ text: 'A' });
    });
  });

  describe('fechas date-only', () => {
    it.each([
      ['inicio del horario de verano (2026-09-06 no tiene 00:00 en Santiago)', '2026-09-06', '2026-09-07'],
      ['fin del horario de verano', '2026-04-04', '2026-04-06'],
      ['29 de febrero', '2028-02-29', '2028-03-01'],
      ['fin de año', '2026-12-31', '2027-01-01'],
    ])('ida y vuelta sin corrimientos: %s', async (_case, start, end) => {
      expect(process.env.TZ).toBe('America/Santiago');
      const ctx = domainCtx(memberId());
      const state = stateOf(await member.loadProject(fx.project.id));
      const created = batchFor(state, { type: 'create-task', task: { project: fx.project.id, text: `Fecha ${start}`, start, end } }, ctx);
      expect((await member.commit(created)).ok).toBe(true);
      const write = created.writes[0];
      if (write?.op !== 'create') throw new Error('se esperaba un create');

      const raw = await fx.superuser.collection('tasks').getOne<TaskRecord>(write.record.id);
      expect([raw.start, raw.end]).toEqual([pbDate(start), pbDate(end)]);
      const [loaded] = await member.fetch('task', [write.record.id]);
      expect([loaded?.start, loaded?.end]).toEqual([start, end]);

      // Y en un update parcial.
      const moved = batchFor(created.next, { type: 'move-task', id: write.record.id, days: -1 }, ctx);
      expect((await member.commit(moved)).ok).toBe(true);
      const [after] = await member.fetch('task', [write.record.id]);
      expect(after).toEqual(moved.next.tasks.get(write.record.id));
    });
  });

  describe('realtime', () => {
    it('un cliente recibe los cambios de otro, con fechas y autor, solo de su proyecto', async () => {
      const events = emptyEvents();
      const unsubscribe = await member.subscribe(fx.project.id, {
        task: (e) => events.tasks.push(e),
        link: (e) => events.links.push(e),
        changeset: (e) => events.changesets.push(e),
      });

      const snapshot = await admin.loadProject(fx.project.id);
      const batch = batchFor(stateOf(snapshot), { type: 'update-task', id: fx.tasks.b.id, fields: { progress: 40 } }, domainCtx(adminId()));
      expect((await admin.commit(batch)).ok).toBe(true);
      const expected = batch.next.tasks.get(fx.tasks.b.id) as Task;

      await waitFor(
        () => events.changesets.some((e) => e.record.id === batch.changeset.id) && events.tasks.some((e) => e.record.version === expected.version && e.record.id === expected.id),
        10_000,
        'los eventos del admin',
      );
      expect(events.tasks.find((e) => e.record.id === expected.id && e.record.version === expected.version)).toEqual({
        action: 'update',
        record: expected,
      });
      expect(events.changesets.find((e) => e.record.id === batch.changeset.id)).toMatchObject({
        action: 'create',
        record: { summary: batch.changeset.summary, author: { id: adminId(), name: 'Admin' } },
      });

      // Un cambio en otro proyecto no llega.
      const other = await admin.loadProject(fx.otherProject.id);
      const otherBatch = batchFor(stateOf(other), { type: 'update-task', id: fx.otherTask.id, fields: { progress: 10 } }, domainCtx(adminId()));
      expect((await admin.commit(otherBatch)).ok).toBe(true);

      // Después de desuscribirse no llega nada más.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await unsubscribe();
      const count = events.tasks.length + events.changesets.length;
      const again = batchFor(batch.next, { type: 'update-task', id: fx.tasks.b.id, fields: { progress: 41 } }, domainCtx(adminId()));
      expect((await admin.commit(again)).ok).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(events.tasks.length + events.changesets.length).toBe(count);
      expect(events.tasks.every((e) => e.record.project === fx.project.id)).toBe(true);
    });

    it('con el SyncEngine: el eco propio llega y se ignora; lo del otro se aplica', async () => {
      const transport = new RecordingTransport(fx.member.client);
      const store = new MemoryStore();
      const notes = new Notifications();
      const engine = new SyncEngine({
        projectId: fx.project.id,
        transport,
        store,
        ctx: domainCtx(memberId()),
        notify: notes.notify,
      });
      await engine.start();

      const result = engine.dispatch({ type: 'update-task', id: fx.tasks.milestone.id, fields: { text: 'Eco propio' } });
      if (!result.ok) throw new Error(result.error.message);
      expect((await result.committed).status).toBe('committed');
      await waitFor(
        () =>
          transport.events.changesets.some((e) => e.record.id === result.changeset.id) &&
          transport.events.tasks.some((e) => e.record.id === fx.tasks.milestone.id && e.record.text === 'Eco propio'),
        10_000,
        'el eco propio',
      );
      expect(store.changes.filter((c) => c.origin === 'remote')).toEqual([]);
      expect(store.history.filter((c) => c.id === result.changeset.id)).toHaveLength(1);
      expect(store.task(fx.tasks.milestone.id)).toEqual(result.updated.tasks[0]);

      // Un cambio del admin sí se aplica.
      const adminBatch = batchFor(store.state, { type: 'update-task', id: fx.tasks.milestone.id, fields: { text: 'Del admin' } }, domainCtx(adminId()));
      expect((await admin.commit(adminBatch)).ok).toBe(true);
      await waitFor(() => store.task(fx.tasks.milestone.id).text === 'Del admin', 10_000, 'el cambio del admin');
      expect(store.changes.at(-1)?.origin).toBe('remote');
      await waitFor(() => store.history.some((c) => c.id === adminBatch.changeset.id), 10_000, 'el changeset del admin');
      expect(notes.items).toEqual([]);

      await engine.dispose();
    });

    it('al reiniciar el servidor, el SDK reconecta y el engine se resincroniza', async () => {
      const transport = new RecordingTransport(fx.member.client);
      const store = new MemoryStore();
      const engine = new SyncEngine({
        projectId: fx.project.id,
        transport,
        store,
        ctx: domainCtx(memberId()),
        notify: new Notifications().notify,
      });
      await engine.start();

      pb = await pb.restart();
      await waitFor(() => transport.events.reconnects > 0, 30_000, 'la reconexión');

      // Un cambio hecho después de la reconexión llega por realtime.
      const snapshot = await admin.loadProject(fx.project.id);
      const batch = batchFor(stateOf(snapshot), { type: 'update-task', id: fx.tasks.a.id, fields: { text: 'Tras reconectar' } }, domainCtx(adminId()));
      expect((await admin.commit(batch)).ok).toBe(true);
      await waitFor(() => store.task(fx.tasks.a.id).text === 'Tras reconectar', 10_000, 'el evento tras reconectar');
      expect(toTaskData(store.task(fx.tasks.a.id))).toEqual(toTaskData(batch.next.tasks.get(fx.tasks.a.id) as Task));
      await engine.dispose();
    });
  });
});
