// Historial de cambios de un proyecto (changesets), con el autor expandido.
import type { ChangesetEntry, ChangesetQuery, Page } from '@core/sync';
import type PocketBase from 'pocketbase';
import { ClientResponseError } from 'pocketbase';
import { type ChangesetRecord, toChangesetEntry } from './records';

export const HISTORY_PAGE_SIZE = 30;

/**
 * Changesets del proyecto, del más nuevo al más viejo, con el autor (nombre y avatar).
 * Filtro opcional por usuario y paginado por número de página (desde 1).
 */
export async function listChangesets(
  pb: PocketBase,
  projectId: string,
  query: ChangesetQuery = {},
): Promise<Page<ChangesetEntry>> {
  const page = query.page ?? 1;
  const perPage = query.perPage ?? HISTORY_PAGE_SIZE;
  const filter = query.user
    ? pb.filter('project = {:project} && user = {:user}', { project: projectId, user: query.user })
    : pb.filter('project = {:project}', { project: projectId });
  const result = await pb.collection('changesets').getList<ChangesetRecord>(page, perPage, {
    filter,
    sort: '-created,-id',
    expand: 'user',
    requestKey: null,
  });
  return {
    items: result.items.map((r) => toChangesetEntry(pb, r)),
    page: result.page,
    perPage: result.perPage,
    totalItems: result.totalItems,
    hasMore: result.page < result.totalPages,
  };
}

/** Un changeset por id, con el autor. `null` si no existe o no se puede ver. */
export async function getChangeset(pb: PocketBase, id: string): Promise<ChangesetEntry | null> {
  try {
    const record = await pb.collection('changesets').getOne<ChangesetRecord>(id, { expand: 'user', requestKey: null });
    return toChangesetEntry(pb, record);
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 404) return null;
    throw error;
  }
}
