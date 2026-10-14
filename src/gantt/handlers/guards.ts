// Acciones de SVAR que modificarían datos por fuera de /core y que v1 no ofrece: se bloquean.
// - `copy-task` (pegar una copia): SVAR copia en su árbol sin pasar por `add-task`.
// - `update-link` (cambiar el tipo o el lag de una dependencia: v2).
// - Atajos Ctrl+C / Ctrl+X / Ctrl+V de la grilla (copiar, cortar y pegar tareas).
import type { IApi } from '@svar-ui/react-gantt';
import { isFromCore } from './context';

const BLOCKED_HOTKEYS = new Set(['ctrl+c', 'ctrl+x', 'ctrl+v']);

export function registerGuards(api: IApi, tag: symbol): void {
  api.intercept('copy-task', (ev) => isFromCore(ev), { tag });
  api.intercept('update-link', (ev) => isFromCore(ev), { tag });
  api.intercept('hotkey', (ev) => !BLOCKED_HOTKEYS.has(String(ev.key)), { tag });
}
