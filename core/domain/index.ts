// API pública del dominio. El resto de la app (sync engine, store, adapter de SVAR) importa solo desde acá.
export type * from './types';
export {
  type Calendar,
  type DateParts,
  calendarDays,
  parseDateOnly,
  formatDateOnly,
  isDateOnly,
  compareDates,
  maxDate,
  minDate,
  addCalendarDays,
  diffCalendarDays,
  dayOfWeek,
  toDisplayEnd,
  fromDisplayEnd,
  durationOf,
} from './calendar';
export { type ProjectGraph, buildGraph, topologicalOrder } from './graph';
export { wouldCreateCycle } from './cycles';
export { type Span, summarySpan } from './summaries';
export { createState, applyUpdated } from './state';
export { type ChangesetMeta, buildChangeset, toTaskData, toLinkData } from './changesets';
export { propagate } from './propagate';
export { applyAction, sortBetween } from './actions';
export { revert } from './revert';
export { detectConflicts } from './conflicts';
export { type AssigneeCounts, countTasksByAssignee } from './assignments';
