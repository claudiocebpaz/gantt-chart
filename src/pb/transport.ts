// Transport del sync engine sobre el SDK de PocketBase.
//
// - Todas las escrituras van por **batch**, incluso un update suelto: el PATCH directo tiene una
//   carrera de versión en PocketBase 0.40.5 (ver docs/decisiones.md, Fase 2a). El batch evalúa las
//   rules dentro de su transacción.
// - Ningún request se auto-cancela (`requestKey: null`): el singleton puede tener la
//   auto-cancelación del SDK prendida y el sync hace requests concurrentes a la misma ruta.
// - Realtime con `subscribe('*', cb, { filter })` por colección; el changeset viene con el autor
//   expandido. PocketBase manda los eventos de un batch después del commit y sin orden garantizado
//   (los despacha en goroutines): el engine los ordena por `version`.
import type { Link, Task } from '@core/domain';
import type {
  ChangesetEntry,
  ChangesetQuery,
  CommitBatch,
  CommitResult,
  EntityKind,
  EntityOf,
  Page,
  ProjectSnapshot,
  RealtimeAction,
  RealtimeHandlers,
  Transport,
  Unsubscribe,
} from '@core/sync';
import type PocketBase from 'pocketbase';
import type { UnsubscribeFunc } from 'pocketbase';
import { toCommitError } from './errors';
import { getChangeset, HISTORY_PAGE_SIZE, listChangesets } from './history';
import {
  type ChangesetRecord,
  changesetCreateBody,
  type LinkRecord,
  linkCreateBody,
  linkPatchBody,
  type ProjectRecord,
  taskCreateBody,
  type TaskRecord,
  taskPatchBody,
  toChangesetEntry,
  toLink,
  toMembers,
  toProjectInfo,
  toTask,
} from './records';

/** Registros por página al cargar listas completas. */
const FULL_LIST_BATCH = 500;
/** Ids por request en `fetch` (el filtro viaja en la URL). */
const FETCH_CHUNK = 40;

function toAction(action: string): RealtimeAction {
  return action === 'create' || action === 'delete' ? action : 'update';
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export class PbTransport implements Transport {
  private readonly pb: PocketBase;

  constructor(pb: PocketBase) {
    this.pb = pb;
  }

  async loadProject(projectId: string): Promise<ProjectSnapshot> {
    const byProject = this.pb.filter('project = {:project}', { project: projectId });
    const [project, tasks, links, history] = await Promise.all([
      this.pb.collection('projects').getOne<ProjectRecord>(projectId, { expand: 'members', requestKey: null }),
      this.pb
        .collection('tasks')
        .getFullList<TaskRecord>({ filter: byProject, sort: 'sort,id', batch: FULL_LIST_BATCH, requestKey: null }),
      this.pb
        .collection('links')
        .getFullList<LinkRecord>({ filter: byProject, sort: 'id', batch: FULL_LIST_BATCH, requestKey: null }),
      listChangesets(this.pb, projectId, { perPage: HISTORY_PAGE_SIZE }),
    ]);
    return {
      project: toProjectInfo(project),
      members: toMembers(this.pb, project),
      tasks: tasks.map(toTask),
      links: links.map(toLink),
      history: history.items,
    };
  }

  async commit({ writes, changeset }: CommitBatch): Promise<CommitResult> {
    const batch = this.pb.createBatch();
    for (const w of writes) {
      if (w.entity === 'task') {
        if (w.op === 'create') batch.collection('tasks').create(taskCreateBody(w.record));
        else batch.collection('tasks').update(w.id, { ...taskPatchBody(w.fields), version: w.version });
      } else if (w.op === 'create') {
        batch.collection('links').create(linkCreateBody(w.record));
      } else {
        batch.collection('links').update(w.id, { ...linkPatchBody(w.fields), version: w.version });
      }
    }
    // El changeset va último, con el autor expandido para el historial.
    batch.collection('changesets').create(changesetCreateBody(changeset), { expand: 'user' });

    try {
      const results = await batch.send({ requestKey: null });
      const created = results[results.length - 1]?.body as ChangesetRecord | undefined;
      if (!created) return { ok: false, error: { code: 'unknown', message: 'El batch no devolvió el changeset.' } };
      return { ok: true, changeset: toChangesetEntry(this.pb, created) };
    } catch (error) {
      return { ok: false, error: toCommitError(error, writes) };
    }
  }

  async fetch<E extends EntityKind>(entity: E, ids: readonly string[]): Promise<EntityOf[E][]> {
    const unique = [...new Set(ids)];
    const collection = entity === 'task' ? 'tasks' : 'links';
    const pages = await Promise.all(
      chunks(unique, FETCH_CHUNK).map((group) => {
        const params = Object.fromEntries(group.map((id, i) => [`id${i}`, id]));
        const filter = this.pb.filter(group.map((_, i) => `id = {:id${i}}`).join(' || '), params);
        return this.pb.collection(collection).getFullList({ filter, batch: FULL_LIST_BATCH, requestKey: null });
      }),
    );
    const records = pages.flat();
    const mapped: (Task | Link)[] =
      entity === 'task' ? records.map((r) => toTask(r as TaskRecord)) : records.map((r) => toLink(r as LinkRecord));
    return mapped as EntityOf[E][];
  }

  getChangeset(id: string): Promise<ChangesetEntry | null> {
    return getChangeset(this.pb, id);
  }

  loadChangesets(projectId: string, query?: ChangesetQuery): Promise<Page<ChangesetEntry>> {
    return listChangesets(this.pb, projectId, query);
  }

  async subscribe(projectId: string, handlers: RealtimeHandlers): Promise<Unsubscribe> {
    const filter = this.pb.filter('project = {:project}', { project: projectId });
    const subscriptions: UnsubscribeFunc[] = [];
    const unsubscribeAll = async () => {
      await Promise.allSettled(subscriptions.splice(0).map((unsubscribe) => unsubscribe()));
    };
    try {
      subscriptions.push(
        await this.pb
          .collection('tasks')
          .subscribe<TaskRecord>('*', (e) => handlers.task({ action: toAction(e.action), record: toTask(e.record) }), {
            filter,
          }),
      );
      subscriptions.push(
        await this.pb
          .collection('links')
          .subscribe<LinkRecord>('*', (e) => handlers.link({ action: toAction(e.action), record: toLink(e.record) }), {
            filter,
          }),
      );
      subscriptions.push(
        await this.pb.collection('changesets').subscribe<ChangesetRecord>(
          '*',
          (e) => handlers.changeset({ action: toAction(e.action), record: toChangesetEntry(this.pb, e.record) }),
          { filter, expand: 'user' },
        ),
      );
      // Reconexión: el SDK se reconecta solo y re-suscribe, pero los eventos del corte se pierden.
      // Cada conexión tiene un clientId nuevo; uno distinto del actual es una reconexión.
      let clientId = this.pb.realtime.clientId;
      subscriptions.push(
        await this.pb.realtime.subscribe('PB_CONNECT', (data: { clientId?: unknown }) => {
          const next = typeof data?.clientId === 'string' ? data.clientId : '';
          if (!next || next === clientId) return;
          const reconnected = clientId !== '';
          clientId = next;
          if (reconnected) handlers.reconnect?.();
        }),
      );
    } catch (error) {
      await unsubscribeAll();
      throw error;
    }
    return unsubscribeAll;
  }
}
