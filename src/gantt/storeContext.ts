// El store del proyecto que usan el Gantt y la Lista (el singleton `useProject` o uno de test), para que templates
// y celdas lean, por ejemplo, los miembros.
import type { UserSummary } from '@core/sync';
import { createContext, useContext } from 'react';
import { selectMembers, selectMembersById, useProject } from '@/store/project';
import { type BarColor, barColor, ownerColors } from './colors';
import type { GanttColorBy, GanttTaskView } from './types';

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

/**
 * Cómo se colorean las barras. Va por contexto y no como otro template: cambiar el template re-inicializa SVAR, y
 * así cambiar el modo solo re-dibuja las barras.
 */
export const GanttColorContext = createContext<GanttColorBy>('type');

/** Color de la barra de `task` según el modo actual (ver `barColor`). */
export function useBarColor(task: Pick<GanttTaskView, 'type' | 'assignee'>): BarColor {
  const colorBy = useContext(GanttColorContext);
  const colors = ownerColors(useGanttStore()(selectMembers));
  return barColor(colorBy, task, colors);
}

/** Color de una persona coloreando por responsable (también para el avatar de una fase), o `undefined`. */
export function useOwnerColor(assignee: string | null): string | undefined {
  const colorBy = useContext(GanttColorContext);
  const colors = ownerColors(useGanttStore()(selectMembers));
  return colorBy === 'owner' && assignee !== null ? colors.get(assignee) : undefined;
}

/** Un miembro del proyecto por id (o `null`). */
export function useMember(id: string | null): UserSummary | null {
  const members = useGanttStore()(selectMembersById);
  return id === null ? null : (members.get(id) ?? null);
}
