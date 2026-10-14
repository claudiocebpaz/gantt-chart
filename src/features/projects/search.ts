import { z } from 'zod';

export const PROJECTS_STATUSES = ['active', 'archived'] as const;
export type ProjectsStatus = (typeof PROJECTS_STATUSES)[number];

/**
 * `/projects?status=archived`: filtro Activos / Archivados (docs/ui-ux.md §6.5). Va en la URL para que "Atrás", después
 * de abrir un proyecto archivado, vuelva a la lista de archivados. Sin `status` (o con uno inválido) son los activos,
 * así la URL de todos los días queda limpia.
 */
export const projectsSearchSchema = z.object({
  status: z.enum(PROJECTS_STATUSES).optional().catch(undefined),
});

export type ProjectsSearch = z.output<typeof projectsSearchSchema>;
