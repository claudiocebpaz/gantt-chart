import { z } from 'zod';

export const historySearchSchema = z.object({
  /** Filtra por persona (id de usuario). */
  user: z.string().min(1).optional().catch(undefined),
});

export type HistorySearch = z.output<typeof historySearchSchema>;
