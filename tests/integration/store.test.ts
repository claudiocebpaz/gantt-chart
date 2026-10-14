import type { Notification, Unsubscribe } from '@core/sync';
import { MESSAGES } from '@core/sync';
import { listChangesets } from '@/pb/history';
import { newId } from '@/pb/ids';
import { listMyTasks } from '@/pb/myTasks';
import { PbTransport } from '@/pb/transport';
import { pb as appClient } from '@/pb/client';
import { createHistoryStore, useHistory } from '@/store/history';
import { createMyTasksStore, selectMyTasksByProject, useMyTasks } from '@/store/myTasks';
import { pushNotification, useNotifications } from '@/store/notifications';
import {
  createProjectStore,
  selectIsSaving,
  selectMembersById,
  selectPredecessors,
  selectTask,
  selectVisibleTasks,
  useProject,
} from '@/store/project';
import { createProjectsStore, projectsApi, useProjects } from '@/store/projects';
import { useSession } from '@/store/session';
import { createUsersStore, usersApi, useUsers } from '@/store/users';
import type PocketBase from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Fixture, createFixture, newClient, taskBody, type TaskRecord } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';
import { waitFor } from './helpers/sync';

/** Transport sin realtime: así un cambio ajeno no llega y el próximo commit choca por versión. */
class NoRealtimeTransport extends PbTransport {
  override subscribe(): Promise<Unsubscribe> {
    return Promise.reject(new Error('sin realtime'));
  }
}

function projectStoreFor(client: PocketBase, notes: Notification[], transport = new PbTransport(client)) {
  const history = createHistoryStore({ query: (projectId, query) => listChangesets(client, projectId, query) });
  const project = createProjectStore({
    transport,
    notify: (n) => notes.push(n),
    newId,
    onChangesets: (entries) => history.getState().receive(entries),
  });
  return { project, history };
}

// Los slices de src/store sobre un PocketBase real: el contrato que consumen las Fases 5 y 6.
describe('store', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;
  let deleted: TaskRecord;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
    deleted = await fx.superuser
      .collection('tasks')
      .create<TaskRecord>({ ...taskBody({ project: fx.project.id, text: 'Borrada' }), deleted: true });
  });

  afterAll(async () => {
    await pb?.stop();
  });

  describe('project + history', () => {
    it('abre, expone selectores estables, despacha, recibe lo ajeno, revierte y cierra', async () => {
      const notes: Notification[] = [];
      const { project, history } = projectStoreFor(fx.member.client, notes);
      const memberId = fx.member.record.id;

      const opening = project.getState().open(fx.project.id, memberId);
      expect(project.getState()).toMatchObject({ status: 'loading', projectId: fx.project.id, userId: memberId });
      expect(project.getState().dispatch({ type: 'move-task', id: fx.tasks.a.id, days: 1 }).ok).toBe(false);
      await opening;
      expect(project.getState()).toMatchObject({
        status: 'ready',
        error: null,
        project: { id: fx.project.id, name: 'Proyecto' },
        members: [{ id: memberId, name: 'Miembro' }],
        lastChange: { origin: 'load' },
      });
      // Abrir lo mismo otra vez no hace nada.
      const loadedState = project.getState().state;
      await project.getState().open(fx.project.id, memberId);
      expect(project.getState().state).toBe(loadedState);
      expect(project.getState().state.tasks.get(deleted.id)?.deleted).toBe(true);

      // Selectores: orden jerárquico sin borradas, referencias estables.
      const s = project.getState();
      const visible = selectVisibleTasks(s);
      expect(visible.map((t) => t.text)).toEqual(['Fase', 'A', 'B', 'Hito']);
      expect(selectVisibleTasks(project.getState())).toBe(visible);
      const preds = selectPredecessors(s, fx.tasks.b.id);
      expect(preds.map((p) => [p.link.id, p.task.id])).toEqual([[fx.link.id, fx.tasks.a.id]]);
      expect(selectPredecessors(s, fx.tasks.b.id)).toBe(preds);
      expect(selectPredecessors(s, fx.tasks.a.id)).toEqual([]);
      expect(selectMembersById(s).get(memberId)?.name).toBe('Miembro');
      expect(selectMembersById(s)).toBe(selectMembersById(project.getState()));
      expect(selectTask(s, deleted.id)?.deleted).toBe(true);

      await history.getState().load(fx.project.id);
      expect(history.getState()).toMatchObject({ status: 'ready', page: 1, hasMore: false });
      expect(history.getState().items.map((c) => c.id)).toEqual([fx.changeset.id]);

      // dispatch: resultado sincrónico, optimista en el store, guardado en segundo plano.
      const result = project.getState().dispatch({ type: 'move-task', id: fx.tasks.a.id, days: 1 });
      if (!result.ok) throw new Error(result.error.message);
      expect(project.getState().lastChange?.origin).toBe('local');
      expect(project.getState().getSnapshot().tasks.get(fx.tasks.a.id)?.start).toBe('2026-03-03');
      expect(selectIsSaving(project.getState())).toBe(true);
      expect(selectVisibleTasks(project.getState())).not.toBe(visible);
      expect((await result.committed).status).toBe('committed');
      expect(selectIsSaving(project.getState())).toBe(false);
      expect(history.getState().items[0]).toMatchObject({ id: result.changeset.id, author: { name: 'Miembro' } });

      // Lo del admin llega por realtime al store y al historial.
      const admin = projectStoreFor(fx.admin.client, []);
      await admin.project.getState().open(fx.project.id, fx.admin.record.id);
      await waitFor(() => admin.project.getState().state.tasks.get(fx.tasks.a.id)?.start === '2026-03-03');
      const remote = admin.project.getState().dispatch({ type: 'update-task', id: fx.tasks.milestone.id, fields: { text: 'Hito admin' } });
      if (!remote.ok) throw new Error(remote.error.message);
      await remote.committed;
      await waitFor(() => selectTask(project.getState(), fx.tasks.milestone.id)?.text === 'Hito admin', 10_000, 'el cambio del admin');
      expect(project.getState().lastChange?.origin).toBe('remote');
      await waitFor(() => history.getState().items.some((c) => c.id === remote.changeset.id), 10_000, 'el changeset del admin');
      await admin.project.getState().close();

      // Revertir el movimiento propio.
      expect(await project.getState().previewRevert(result.changeset.id)).toMatchObject({ ok: true, conflicts: [] });
      const reverted = await project.getState().revert(result.changeset.id);
      if (!reverted.ok) throw new Error(reverted.error.message);
      expect((await reverted.committed).status).toBe('committed');
      expect(selectTask(project.getState(), fx.tasks.a.id)?.start).toBe('2026-03-02');
      expect(history.getState().items[0]?.reverts).toBe(result.changeset.id);
      expect(notes).toEqual([]);

      // Filtro del historial por usuario: lo que llega de otro usuario no entra.
      await history.getState().setUser(fx.admin.record.id);
      expect(history.getState().items.map((c) => c.user)).toEqual([fx.admin.record.id]);

      await project.getState().close();
      expect(project.getState()).toMatchObject({ status: 'idle', projectId: null, project: null, pending: 0 });
      expect(project.getState().state.tasks.size).toBe(0);
      expect(project.getState().dispatch({ type: 'move-task', id: fx.tasks.a.id, days: 1 }).ok).toBe(false);
      expect((await project.getState().revert(result.changeset.id)).ok).toBe(false);
      expect((await project.getState().previewRevert(result.changeset.id)).ok).toBe(false);
    });

    it('conflicto: avisa, deshace y recarga; sin realtime, avisa al abrir', async () => {
      const notes: Notification[] = [];
      const { project } = projectStoreFor(fx.member.client, notes, new NoRealtimeTransport(fx.member.client));
      await project.getState().open(fx.project.id, fx.member.record.id);
      expect(notes).toEqual([{ kind: 'warning', text: MESSAGES.realtimeUnavailable }]);

      // Otro cliente (el superuser) cambia C sin que el store se entere.
      const current = await fx.superuser.collection('tasks').getOne<TaskRecord>(fx.tasks.milestone.id);
      await fx.superuser.collection('tasks').update(fx.tasks.milestone.id, { text: 'Cambio ajeno', version: current.version + 1 });

      const result = project.getState().dispatch({ type: 'update-task', id: fx.tasks.milestone.id, fields: { progress: 50 } });
      expect(selectTask(project.getState(), fx.tasks.milestone.id)?.progress).toBe(50);
      expect(await result.committed).toMatchObject({ status: 'rejected', error: { code: 'version-conflict' } });
      expect(selectTask(project.getState(), fx.tasks.milestone.id)).toMatchObject({
        text: 'Cambio ajeno',
        progress: 0,
        version: current.version + 1,
      });
      expect(notes.at(-1)).toEqual({ kind: 'warning', text: MESSAGES.conflict });
      expect(project.getState().lastChange?.origin).toBe('reload');
      await project.getState().close();
    });

    it('si no puede cargar el proyecto queda en error, y reabrir lo reintenta', async () => {
      const { project } = projectStoreFor(fx.nonMember.client, []);
      await project.getState().open(fx.project.id, fx.nonMember.record.id);
      expect(project.getState()).toMatchObject({
        status: 'error',
        error: 'No lo encontramos, o no tenés acceso.',
        errorCode: 'not-found',
      });
      await project.getState().open(fx.otherProject.id, fx.nonMember.record.id);
      expect(project.getState()).toMatchObject({ status: 'ready', project: { name: 'Otro proyecto' }, errorCode: null });
      await project.getState().close();

      // Un proyecto que no existe da lo mismo que uno ajeno (PocketBase responde 404 en los dos casos).
      await project.getState().open('noexiste000000a', fx.nonMember.record.id);
      expect(project.getState()).toMatchObject({ status: 'error', errorCode: 'not-found' });
      await project.getState().close();
      expect(project.getState().errorCode).toBeNull();
    });

    it('sin servidor, el error de carga es de red', async () => {
      const offline = newClient('http://127.0.0.1:9');
      const { project } = projectStoreFor(offline, [], new PbTransport(offline));
      await project.getState().open(fx.project.id, fx.member.record.id);
      expect(project.getState()).toMatchObject({ status: 'error', errorCode: 'network' });
      await project.getState().close();
    });

    it('abrir otro proyecto mientras carga descarta la carga anterior', async () => {
      const { project } = projectStoreFor(fx.admin.client, []);
      const first = project.getState().open(fx.project.id, fx.admin.record.id);
      const second = project.getState().open(fx.otherProject.id, fx.admin.record.id);
      await Promise.all([first, second]);
      expect(project.getState()).toMatchObject({ status: 'ready', projectId: fx.otherProject.id, project: { name: 'Otro proyecto' } });
      expect([...project.getState().state.tasks.values()].every((t) => t.project === fx.otherProject.id)).toBe(true);
      await project.getState().close();
    });
  });

  describe('projects', () => {
    it('carga, crea, edita, archiva y gestiona miembros; los errores vuelven en el resultado', async () => {
      const store = createProjectsStore(projectsApi(fx.admin.client));
      await store.getState().load();
      expect(store.getState()).toMatchObject({ status: 'ready', includeArchived: false });
      expect(store.getState().items.map((p) => p.name)).toEqual(['Otro proyecto', 'Proyecto']);

      const created = await store.getState().create({ name: 'Alfa', owner: fx.admin.record.id });
      if (!created.ok) throw new Error(created.error);
      expect(store.getState().items.map((p) => p.name)).toEqual(['Alfa', 'Otro proyecto', 'Proyecto']);
      expect((await store.getState().update(created.value.id, { description: 'Desc' })).ok).toBe(true);
      expect((await store.getState().addMember(created.value.id, fx.member.record.id)).ok).toBe(true);
      expect(store.getState().items[0]?.members.map((m) => m.id)).toEqual([fx.member.record.id]);
      expect((await store.getState().removeMember(created.value.id, fx.member.record.id)).ok).toBe(true);
      expect((await store.getState().setMembers(created.value.id, [fx.nonMember.record.id])).ok).toBe(true);

      // Archivado: sale de la lista; con includeArchived, vuelve.
      expect((await store.getState().setArchived(created.value.id, true)).ok).toBe(true);
      expect(store.getState().items.some((p) => p.id === created.value.id)).toBe(false);
      await store.getState().load({ includeArchived: true });
      expect(store.getState().items.find((p) => p.id === created.value.id)?.archived).toBe(true);

      const asMember = createProjectsStore(projectsApi(fx.member.client));
      const denied = await asMember.getState().create({ name: '', owner: fx.member.record.id });
      expect(denied).toMatchObject({ ok: false });
      if (!denied.ok) expect(denied.error).toMatch(/\S/);
      expect(asMember.getState().items).toEqual([]);
    });
  });

  describe('users', () => {
    it('carga, invita, cambia rol, desactiva y reenvía; un error de campo vuelve traducido', async () => {
      const store = createUsersStore(usersApi(fx.admin.client));
      await store.getState().load();
      expect(store.getState().items.length).toBeGreaterThanOrEqual(3);

      const email = `alta-${Math.random().toString(36).slice(2, 8)}@test.local`;
      const invited = await store.getState().invite({ email, name: 'Bea Alta' });
      if (!invited.ok) throw new Error(invited.error);
      expect(invited.value).toMatchObject({ invitationSent: true, user: { email, role: 'member' } });
      expect(store.getState().items.some((u) => u.email === email)).toBe(true);

      const again = await store.getState().invite({ email, name: 'Bea Otra' });
      expect(again).toEqual({ ok: false, error: 'El email ya está en uso.', fields: { email: 'El email ya está en uso.' } });

      const id = invited.value.user.id;
      expect((await store.getState().setRole(id, 'admin')).ok).toBe(true);
      expect(store.getState().items.find((u) => u.id === id)?.role).toBe('admin');
      expect((await store.getState().setDisabled(id, true)).ok).toBe(true);
      expect(store.getState().items.find((u) => u.id === id)?.disabled).toBe(true);
      expect(await store.getState().resendInvitation(email)).toEqual({ ok: true, value: null });

      const asMember = createUsersStore(usersApi(fx.member.client));
      expect((await asMember.getState().setRole(id, 'member')).ok).toBe(false);
    });
  });

  describe('myTasks', () => {
    it('carga con filtros y agrupa por proyecto', async () => {
      const store = createMyTasksStore((userId, query) => listMyTasks(fx.member.client, userId, query));
      await store.getState().setFilter({ status: 'all' }); // sin usuario: solo guarda el filtro
      expect(store.getState()).toMatchObject({ status: 'idle', filter: { status: 'all', project: null } });

      await store.getState().load(fx.member.record.id, { status: 'open' });
      expect(store.getState().status).toBe('ready');
      const groups = selectMyTasksByProject(store.getState());
      expect(groups.map((g) => [g.project.name, g.tasks.map((t) => t.id)])).toEqual([['Proyecto', [fx.tasks.a.id]]]);
      expect(store.getState().items[0]?.phase).toEqual({ id: fx.tasks.phase.id, name: 'Fase' });
      expect([...groups[0]!.phases]).toEqual([[fx.tasks.a.id, 'Fase']]);
      expect(selectMyTasksByProject(store.getState())).toBe(groups);

      await store.getState().setFilter({ status: 'done' });
      expect(store.getState().items).toEqual([]);
      expect(store.getState().filter).toEqual({ status: 'done', project: null });
      store.getState().reset();
      expect(store.getState()).toMatchObject({ userId: null, items: [], status: 'idle' });
    });
  });

  describe('notifications', () => {
    it('push devuelve un id; dismiss y clear', () => {
      const id = pushNotification({ kind: 'error', text: 'Uno' });
      useNotifications.getState().push({ kind: 'info', text: 'Dos' });
      expect(useNotifications.getState().items.map((n) => n.text)).toEqual(['Uno', 'Dos']);
      useNotifications.getState().dismiss(id);
      expect(useNotifications.getState().items).toEqual([expect.objectContaining({ kind: 'info', text: 'Dos' })]);
      useNotifications.getState().clear();
      expect(useNotifications.getState().items).toEqual([]);
    });
  });

  // Con los singletons de la app (los que usan las pantallas) sobre el cliente `pb` real.
  describe('al cerrar sesión', () => {
    it('logout vacía todos los stores de datos, descarta lo que estaba en vuelo y cierra el engine', async () => {
      appClient.baseURL = fx.pb.url;
      const adminId = fx.admin.record.id;
      await fx.superuser
        .collection('tasks')
        .create(taskBody({ project: fx.project.id, text: 'Del admin', assignee: adminId, sort: 30 }));

      expect((await useSession.getState().login(fx.admin.email, fx.admin.password)).ok).toBe(true);
      await useProject.getState().open(fx.project.id, adminId);
      await useHistory.getState().load(fx.project.id);
      await useMyTasks.getState().load(adminId);
      await useProjects.getState().load();
      await useUsers.getState().load();
      pushNotification({ kind: 'info', text: 'Aviso para Admin' });

      expect(useProject.getState()).toMatchObject({ status: 'ready', projectId: fx.project.id, userId: adminId });
      expect(useProject.getState().state.tasks.size).toBeGreaterThan(0);
      expect(useHistory.getState().items.length).toBeGreaterThan(0);
      expect(useMyTasks.getState().items.map((m) => m.task.text)).toEqual(['Del admin']);
      expect(useProjects.getState().items.length).toBeGreaterThan(0);
      expect(useUsers.getState().items.length).toBeGreaterThan(0);
      expect(useNotifications.getState().items).toHaveLength(1);
      await waitFor(() => appClient.realtime.isConnected, 10_000, 'el realtime del proyecto');

      // Cargas en vuelo al cerrar sesión: su respuesta llega tarde y no vuelve a llenar nada.
      const late = [useProjects.getState().load(), useMyTasks.getState().load(adminId), useUsers.getState().load()];
      useSession.getState().logout();

      // Sincrónico: apenas cierra sesión, no queda nada de la cuenta anterior.
      expect(useSession.getState()).toMatchObject({ status: 'anonymous', user: null });
      expect(useProject.getState()).toMatchObject({
        status: 'idle',
        projectId: null,
        userId: null,
        project: null,
        members: [],
        error: null,
        errorCode: null,
        lastChange: null,
        pending: 0,
      });
      expect(useProject.getState().state.tasks.size).toBe(0);
      expect(useProject.getState().state.links.size).toBe(0);
      expect(useHistory.getState()).toMatchObject({ projectId: null, user: null, items: [], status: 'idle' });
      expect(useMyTasks.getState()).toMatchObject({ userId: null, items: [], status: 'idle' });
      expect(useProjects.getState()).toMatchObject({ items: [], status: 'idle', includeArchived: false });
      expect(useUsers.getState()).toMatchObject({ items: [], status: 'idle' });
      expect(useNotifications.getState().items).toEqual([]);

      await Promise.all(late);
      expect(useProjects.getState().items).toEqual([]);
      expect(useMyTasks.getState().items).toEqual([]);
      expect(useUsers.getState().items).toEqual([]);

      // El engine se cerró: sin suscripciones, el SDK corta la conexión realtime.
      await waitFor(() => !appClient.realtime.isConnected, 10_000, 'el cierre del realtime');
      expect(useProject.getState().dispatch({ type: 'move-task', id: fx.tasks.a.id, days: 1 }).ok).toBe(false);
    });
  });
});
