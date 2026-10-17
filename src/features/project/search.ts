import { z } from 'zod';

export const PROJECT_VIEWS = ['gantt', 'list'] as const;
export const PROJECT_ZOOMS = ['day', 'week', 'month'] as const;
export const PROJECT_COLORS = ['type', 'owner'] as const;

export const projectSearchSchema = z.object({
  view: z.enum(PROJECT_VIEWS).default('gantt').catch('gantt'),
  zoom: z.enum(PROJECT_ZOOMS).default('week').catch('week'),
  /** Color de las barras del Gantt: por tipo de tarea o por responsable. */
  color: z.enum(PROJECT_COLORS).default('type').catch('type'),
  /** Tarea seleccionada (por ejemplo al llegar desde Mis tareas). */
  task: z.string().min(1).optional().catch(undefined),
});

export type ProjectSearch = z.output<typeof projectSearchSchema>;
export type ProjectView = ProjectSearch['view'];
export type ProjectZoom = ProjectSearch['zoom'];
export type ProjectColor = ProjectSearch['color'];
