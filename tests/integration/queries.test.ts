import { errorMessage, fieldErrors } from '@/pb/errors';
import { listChangesets } from '@/pb/history';
import { ID_PATTERN, newId, randomSecret } from '@/pb/ids';
import { listMyTasks } from '@/pb/myTasks';
import {
  addProjectMember,
  createProject,
  getProject,
  listProjects,
  removeProjectMember,
  setProjectArchived,
  setProjectMembers,
  updateProject,
} from '@/pb/projects';
import { PbTransport } from '@/pb/transport';
import { inviteUser, listActiveUsers, listUsers, sendInvitation, setUserDisabled, setUserRole } from '@/pb/users';
import { ClientResponseError } from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Fixture,
  createFixture,
  login,
  newClient,
  type ProjectRecord,
  taskBody,
  type TaskRecord,
} from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';
import { batchFor, domainCtx, stateOf } from './helpers/sync';

// Queries y mutaciones de las pantallas de la Fase 6 (src/pb), contra un PocketBase real.
// Si MAILPIT_URL no está, el alta de usuario verifica solo la creación (sin leer el mail).
const MAILPIT_URL = process.env.MAILPIT_URL;

async function waitForMail(to: string): Promise<{ Subject: string }> {
  const base = (MAILPIT_URL ?? '').replace(/\/$/, '');
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    const first = messages[0];
    if (first) return (await (await fetch(`${base}/api/v1/message/${first.ID}`)).json()) as { Subject: string };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No llegó el mail para ${to}`);
}

async function rejection(promise: Promise<unknown>): Promise<ClientResponseError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ClientResponseError);
    return error as ClientResponseError;
  }
  throw new Error('Se esperaba un error');
}

describe('queries de pantallas', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;
  let archived: ProjectRecord;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
    archived = await fx.superuser.collection('projects').create<ProjectRecord>({
      name: 'Archivado',
      owner: fx.admin.record.id,
      members: [fx.member.record.id],
      archived: true,
    });
  });

  afterAll(async () => {
    await pb?.stop();
  });

  describe('ids', () => {
    it('newId genera 15 caracteres [a-z0-9] que PocketBase acepta; randomSecret es largo y variado', () => {
      const ids = new Set(Array.from({ length: 500 }, () => newId()));
      expect(ids.size).toBe(500);
      for (const id of ids) expect(id).toMatch(ID_PATTERN);
      expect(randomSecret()).toHaveLength(32);
      expect(randomSecret(12)).toHaveLength(12);
      expect(randomSecret()).not.toBe(randomSecret());
    });
  });

  describe('proyectos', () => {
    it('cada uno ve los suyos (sin archivados por defecto), con los miembros', async () => {
      const mine = await listProjects(fx.member.client);
      expect(mine.map((p) => p.name)).toEqual(['Proyecto']);
      expect(mine[0]).toMatchObject({
        id: fx.project.id,
        description: '',
        owner: fx.admin.record.id,
        archived: false,
        members: [{ id: fx.member.record.id, name: 'Miembro', avatarUrl: null, avatarLargeUrl: null }],
      });
      expect(mine[0]?.created).toMatch(/^\d{4}-\d{2}-\d{2} /);

      const withArchived = await listProjects(fx.member.client, { includeArchived: true });
      expect(withArchived.map((p) => p.name)).toEqual(['Archivado', 'Proyecto']);
      expect((await listProjects(fx.admin.client)).map((p) => p.name)).toEqual(['Otro proyecto', 'Proyecto']);
      expect((await listProjects(fx.nonMember.client)).map((p) => p.name)).toEqual(['Otro proyecto']);
    });

    it('el admin crea, edita, archiva y gestiona miembros', async () => {
      const created = await createProject(fx.admin.client, {
        name: 'Nuevo',
        description: 'Desc',
        owner: fx.admin.record.id,
        members: [fx.member.record.id],
      });
      expect(created).toMatchObject({ name: 'Nuevo', description: 'Desc', archived: false, members: [{ id: fx.member.record.id }] });

      expect(await updateProject(fx.admin.client, created.id, { name: 'Renombrado' })).toMatchObject({ name: 'Renombrado', description: 'Desc' });
      const added = await addProjectMember(fx.admin.client, created.id, fx.nonMember.record.id);
      expect(added.members.map((m) => m.id)).toEqual([fx.member.record.id, fx.nonMember.record.id]);
      const removed = await removeProjectMember(fx.admin.client, created.id, fx.member.record.id);
      expect(removed.members.map((m) => m.id)).toEqual([fx.nonMember.record.id]);
      expect((await setProjectMembers(fx.admin.client, created.id, [])).members).toEqual([]);
      expect((await setProjectArchived(fx.admin.client, created.id, true)).archived).toBe(true);
      expect((await setProjectArchived(fx.admin.client, created.id, false)).archived).toBe(false);
      expect((await getProject(fx.admin.client, created.id)).name).toBe('Renombrado');
    });

    it('un miembro no puede crear ni editar: el error se traduce', async () => {
      const error = await rejection(createProject(fx.member.client, { name: 'X', owner: fx.member.record.id }));
      expect(error.status).toBe(400);
      const notFound = await rejection(updateProject(fx.member.client, fx.project.id, { name: 'X' }));
      expect(errorMessage(notFound)).toBe('No lo encontramos, o no tenés acceso.');
    });
  });

  describe('usuarios (admin)', () => {
    it('lista con email, rol y estado; los activos para elegir', async () => {
      const users = await listUsers(fx.admin.client);
      expect(users.find((u) => u.id === fx.member.record.id)).toMatchObject({
        name: 'Miembro',
        email: fx.member.email,
        role: 'member',
        disabled: false,
        avatarUrl: null,
      });
      // Un miembro ve los usuarios pero no los emails ajenos.
      const seenByMember = await listUsers(fx.member.client);
      expect(seenByMember.find((u) => u.id === fx.admin.record.id)?.email).toBe('');
      expect((await listActiveUsers(fx.member.client)).length).toBe(users.filter((u) => !u.disabled).length);
    });

    it('alta con invitación: crea el usuario como member con contraseña aleatoria y dispara el reset', async () => {
      const email = `invitada-${Math.random().toString(36).slice(2, 8)}@test.local`;
      const result = await inviteUser(fx.admin.client, { email, name: '  Ana Invitada ' });
      expect(result).toMatchObject({
        invitationSent: true,
        user: { email, name: 'Ana Invitada', role: 'member', disabled: false },
      });
      // Nadie conoce la contraseña: no hay forma de entrar sin el mail.
      await expect(login(pb.url, email, 'cualquier-cosa-123')).rejects.toBeInstanceOf(ClientResponseError);
      if (MAILPIT_URL) {
        const mail = await waitForMail(email);
        expect(mail.Subject).toBe('Gantt PM: elegí tu contraseña');
      }

      // Duplicado: el error de campo se traduce.
      const duplicate = await rejection(inviteUser(fx.admin.client, { email, name: 'Otra' }));
      expect(fieldErrors(duplicate)).toEqual({ email: 'El email ya está en uso.' });
      expect(errorMessage(duplicate)).toBe('El email ya está en uso.');

      // Un member no puede dar de alta.
      const forbidden = await rejection(inviteUser(fx.member.client, { email: `x-${email}`, name: 'X' }));
      expect(forbidden.status).toBe(400);
      // Reenviar la invitación no falla (PocketBase responde 204 siempre).
      await expect(sendInvitation(newClient(pb.url), email)).resolves.toBeUndefined();
    });

    it('si el reset falla, el usuario queda creado e invitationSent es false', async () => {
      const client = newClient(pb.url);
      await client.collection('_superusers').authWithPassword(pb.superuserEmail, pb.superuserPassword);
      // Un cliente cuyo requestPasswordReset falla (simula un 429 del rate limit).
      client.collection('users').requestPasswordReset = () =>
        Promise.reject(new ClientResponseError({ status: 429, response: { status: 429, message: 'Too Many Requests.' } }));
      const email = `sinmail-${Math.random().toString(36).slice(2, 8)}@test.local`;
      const result = await inviteUser(client, { email, name: 'Sin mail', role: 'admin' });
      expect(result).toMatchObject({ invitationSent: false, user: { email, role: 'admin' } });
    });

    it('cambia el rol y desactiva / reactiva', async () => {
      const target = fx.nonMember.record.id;
      expect((await setUserRole(fx.admin.client, target, 'admin')).role).toBe('admin');
      expect((await setUserRole(fx.admin.client, target, 'member')).role).toBe('member');
      expect((await setUserDisabled(fx.admin.client, target, true)).disabled).toBe(true);
      expect((await listActiveUsers(fx.admin.client)).some((u) => u.id === target)).toBe(false);
      expect((await setUserDisabled(fx.admin.client, target, false)).disabled).toBe(false);
      const error = await rejection(setUserRole(fx.member.client, fx.member.record.id, 'admin'));
      expect(error.status).toBe(404);
    });
  });

  describe('mis tareas', () => {
    it('las asignadas al usuario, sin borradas ni archivadas, con el proyecto y filtros', async () => {
      const su = fx.superuser.collection('tasks');
      const me = fx.member.record.id;
      const done = await su.create<TaskRecord>(
        taskBody({ project: fx.project.id, text: 'Terminada', assignee: me, progress: 100, start: '2026-03-01 00:00:00.000Z' }),
      );
      await su.create<TaskRecord>({ ...taskBody({ project: fx.project.id, text: 'Borrada', assignee: me }), deleted: true });
      await su.create<TaskRecord>(taskBody({ project: archived.id, text: 'De archivado', assignee: me }));
      await su.create<TaskRecord>(taskBody({ project: fx.project.id, text: 'De otro', assignee: fx.admin.record.id }));

      const open = await listMyTasks(fx.member.client, me);
      expect(open.map((m) => m.task.text)).toEqual(['A']);
      expect(open[0]).toEqual({
        task: expect.objectContaining({ id: fx.tasks.a.id, start: '2026-03-02', assignee: me, parent: fx.tasks.phase.id }) as unknown,
        project: { id: fx.project.id, name: 'Proyecto' },
        phase: { id: fx.tasks.phase.id, name: 'Fase' },
      });

      const doneOnly = await listMyTasks(fx.member.client, me, { status: 'done' });
      expect(doneOnly.map((m) => m.task.id)).toEqual([done.id]);
      const all = await listMyTasks(fx.member.client, me, { status: 'all' });
      expect(all.map((m) => m.task.text)).toEqual(['Terminada', 'A']); // por inicio
      expect(all.map((m) => m.phase)).toEqual([null, { id: fx.tasks.phase.id, name: 'Fase' }]); // 'Terminada' está en la raíz
      expect(await listMyTasks(fx.member.client, me, { status: 'all', project: fx.otherProject.id })).toEqual([]);
      expect((await listMyTasks(fx.member.client, me, { project: fx.project.id })).length).toBe(1);
    });

    it('la fase de cada tarea: su nombre si está activa, null en la raíz o si la fase está borrada', async () => {
      const su = fx.superuser.collection('tasks');
      const me = fx.member.record.id;
      const phase = await su.create<TaskRecord>(taskBody({ project: fx.project.id, text: 'Diseño', type: 'summary', sort: 20 }));
      const gone = await su.create<TaskRecord>({
        ...taskBody({ project: fx.project.id, text: 'Fase borrada', type: 'summary', sort: 21 }),
        deleted: true,
      });
      const inPhase = await su.create<TaskRecord>(
        taskBody({ project: fx.project.id, text: 'Bocetos', parent: phase.id, assignee: me, start: '2026-04-01 00:00:00.000Z', end: '2026-04-03 00:00:00.000Z' }),
      );
      const orphan = await su.create<TaskRecord>(
        taskBody({ project: fx.project.id, text: 'Huérfana', parent: gone.id, assignee: me, start: '2026-04-02 00:00:00.000Z', end: '2026-04-03 00:00:00.000Z' }),
      );
      // Una fase asignada a mí, en la raíz.
      const ownPhase = await su.create<TaskRecord>(
        taskBody({ project: fx.project.id, text: 'Mi fase', type: 'summary', assignee: me, start: '2026-04-03 00:00:00.000Z', end: '2026-04-04 00:00:00.000Z' }),
      );

      const byId = new Map((await listMyTasks(fx.member.client, me, { status: 'all' })).map((m) => [m.task.id, m]));
      expect(byId.get(inPhase.id)?.phase).toEqual({ id: phase.id, name: 'Diseño' });
      expect(byId.get(orphan.id)).toMatchObject({ task: { parent: gone.id }, phase: null });
      expect(byId.get(ownPhase.id)?.phase).toBeNull();
      // Un admin (no miembro) ve lo mismo por su rol.
      const asAdmin = await listMyTasks(fx.admin.client, me, { status: 'all' });
      expect(asAdmin.find((m) => m.task.id === inPhase.id)?.phase).toEqual({ id: phase.id, name: 'Diseño' });
    });
  });

  describe('historial', () => {
    it('changesets con autor, del más nuevo al más viejo, con filtro por usuario y paginado', async () => {
      const transport = new PbTransport(fx.admin.client);
      let state = stateOf(await transport.loadProject(fx.project.id));
      for (const text of ['Uno', 'Dos', 'Tres']) {
        const batch = batchFor(state, { type: 'update-task', id: fx.tasks.milestone.id, fields: { text } }, domainCtx(fx.admin.record.id));
        expect((await transport.commit(batch)).ok).toBe(true);
        state = batch.next;
      }

      const first = await listChangesets(fx.member.client, fx.project.id, { perPage: 2 });
      expect(first).toMatchObject({ page: 1, perPage: 2, totalItems: 4, hasMore: true });
      expect(first.items.map((c) => c.summary)).toEqual(['Renombró «Dos» a «Tres»', 'Renombró «Uno» a «Dos»']);
      expect(first.items[0]?.author).toEqual({ id: fx.admin.record.id, name: 'Admin', avatarUrl: null, avatarLargeUrl: null });
      const second = await listChangesets(fx.member.client, fx.project.id, { perPage: 2, page: 2 });
      expect(second).toMatchObject({ page: 2, hasMore: false });
      expect(second.items.at(-1)?.id).toBe(fx.changeset.id);

      const byMember = await listChangesets(fx.member.client, fx.project.id, { user: fx.member.record.id });
      expect(byMember.items.map((c) => c.id)).toEqual([fx.changeset.id]);
      expect((await listChangesets(fx.nonMember.client, fx.project.id)).items).toEqual([]);
    });
  });
});
