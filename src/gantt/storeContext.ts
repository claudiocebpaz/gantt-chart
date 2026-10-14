// El store del proyecto que usan el Gantt y la Lista (el singleton `useProject` o uno de test), para que templates
// y celdas lean, por ejemplo, los miembros.
import type { UserSummary } from '@core/sync';
import { createContext, useContext } from 'react';
import { selectMembersById, useProject } from '@/store/project';

/** El store del proyecto (el singleton `useProject` o uno creado con `createProjectStore`). */
export type ProjectStore = typeof useProject;

export const GanttStoreContext = createContext<ProjectStore>(useProject);

/** El store que usa el Gantt (para templates y celdas que necesiten, por ejemplo, los miembros). */
export function useGanttStore(): ProjectStore {
  return useContext(GanttStoreContext);
}

/** La tarea seleccionada en el Gantt (o `null`), para que el template dibuje la selección. */
export const GanttSelectionContext = createContext<string | null>(null);

export function useIsSelected(id: string): boolean {
  return useContext(GanttSelectionContext) === id;
}

/** Un miembro del proyecto por id (o `null`). */
export function useMember(id: string | null): UserSummary | null {
  const members = useGanttStore()(selectMembersById);
  return id === null ? null : (members.get(id) ?? null);
}
