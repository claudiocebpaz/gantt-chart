import { z } from 'zod';

export const MY_TASKS_STATUSES = ['open', 'done', 'all'] as const;

export const myTasksSearchSchema = z.object({
  /** open = avance < 100, done = avance 100 (docs/decisiones.md). */
  status: z.enum(MY_TASKS_STATUSES).default('open').catch('open'),
  project: z.string().min(1).optional().catch(undefined),
});

export type MyTasksSearch = z.output<typeof myTasksSearchSchema>;
export type MyTasksStatus = MyTasksSearch['status'];
