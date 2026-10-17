// API pública del sync engine. El store (src/store) y el transport (src/pb) importan solo desde acá.
export type * from './types';
export { SyncEngine, type SyncEngineDeps, type SyncEnginePhase } from './engine';
export { prepareCommit, writtenIds, type PreparedCommit } from './writes';
export { MESSAGES, commitErrorNotification } from './messages';
export {
  type UndoDirection,
  type UndoEntry,
  type UndoStack,
  UNDO_LIMIT,
  EMPTY_UNDO,
  canUndo,
  canRedo,
  peek,
  recordAction,
  settleStep,
  unsettleStep,
  dropEntries,
} from './undo';
