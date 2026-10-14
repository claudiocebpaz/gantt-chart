// Menú contextual de tareas (docs/ui-ux.md §7.4), compartido por el Gantt y la Lista. Lo arma `/src/ui`
// (`ContextMenu`); cada acción se traduce a una `Action` (commands.ts) y se despacha al store. Nada de negocio acá.
import type { Action, ProjectState, TaskType } from '@core/domain';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { pushNotification } from '@/store/notifications';
import { ContextMenu, type ContextMenuHandle, type MenuEntry, useConfirm } from '@/ui';
import {
  convertAction,
  descendantCount,
  hasChildren,
  indentAction,
  indentTarget,
  newTaskAction,
  outdentAction,
} from './commands';
import { createdTaskId } from './handlers/context';
import type { ProjectStore } from './storeContext';

/** Sobre qué se abrió el menú: una tarea, o el espacio vacío (`null`). */
export interface TaskMenuContext {
  taskId: string | null;
}

export type TaskMenuItemId =
  | 'open'
  | 'add-below'
  | 'add-inside'
  | 'indent'
  | 'outdent'
  | 'to-milestone'
  | 'to-task'
  | 'to-summary'
  | 'delete'
  | 'new-task'
  | 'new-summary'
  | 'new-milestone';

/** Ítems del menú según la tarea (o el vacío) y si se puede editar. */
export function taskMenuItems(state: ProjectState, context: TaskMenuContext, readonly: boolean): MenuEntry[] {
  const task = context.taskId ? state.tasks.get(context.taskId) : undefined;
  if (!task || task.deleted) {
    if (readonly) return [];
    return [
      { id: 'new-task', label: 'Nueva tarea', icon: 'plus' },
      { id: 'new-summary', label: 'Nueva fase', icon: 'folder' },
      { id: 'new-milestone', label: 'Nuevo hito', icon: 'flag' },
    ];
  }
  const open: MenuEntry = { id: 'open', label: 'Abrir detalle', icon: 'edit', hint: 'Enter' };
  if (readonly) return [open];

  const entries: MenuEntry[] = [open, { type: 'separator' }, { id: 'add-below', label: 'Nueva tarea debajo', icon: 'plus' }];
  if (task.type === 'summary') entries.push({ id: 'add-inside', label: 'Nueva tarea dentro', icon: 'subtask' });

  const structure: MenuEntry[] = [];
  const target = indentTarget(state, task.id);
  if (target) structure.push({ id: 'indent', label: `Meter en «${target.text}»`, icon: 'indent' });
  if (task.parent !== null && state.tasks.get(task.parent)?.deleted === false) {
    structure.push({ id: 'outdent', label: 'Quitar de la fase', icon: 'unindent' });
  }
  if (task.type === 'task') {
    structure.push({ id: 'to-milestone', label: 'Convertir en hito', icon: 'flag' });
    structure.push({ id: 'to-summary', label: 'Convertir en fase', icon: 'folder' });
  } else if (task.type === 'milestone') {
    structure.push({ id: 'to-task', label: 'Convertir en tarea', icon: 'arrow-right' });
  } else if (!hasChildren(state, task.id)) {
    structure.push({ id: 'to-task', label: 'Convertir en tarea', icon: 'arrow-right' });
  }
  if (structure.length > 0) entries.push({ type: 'separator' }, ...structure);

  entries.push({ type: 'separator' }, { id: 'delete', label: 'Eliminar', icon: 'delete', tone: 'danger', hint: 'Supr' });
  return entries;
}

const CONVERT: Partial<Record<TaskMenuItemId, TaskType>> = { 'to-milestone': 'milestone', 'to-task': 'task', 'to-summary': 'summary' };
const NEW: Partial<Record<TaskMenuItemId, TaskType>> = { 'new-task': 'task', 'new-summary': 'summary', 'new-milestone': 'milestone' };

function dispatch(store: ProjectStore, action: Action) {
  const result = store.getState().dispatch(action);
  if (!result.ok && result.error.code !== 'no-changes') pushNotification({ kind: 'error', text: result.error.message });
  return result;
}

/**
 * Borrar una tarea como pide la spec (§6.6.1): sin hijas, directo (queda en el historial); con hijas, confirmación
 * "¿Eliminar «Diseño» y sus 4 tareas?". Sirve para `onDeleteTask` del Gantt y la Lista, y para el TaskDrawer.
 */
export function useDeleteTask(store: ProjectStore): (id: string) => Promise<boolean> {
  const confirm = useConfirm();
  return useCallback(
    async (id: string) => {
      const state = store.getState().state;
      const task = state.tasks.get(id);
      if (!task || task.deleted) return false;
      const count = descendantCount(state, id);
      if (count > 0) {
        const ok = await confirm({
          title: `¿Eliminar «${task.text}» y ${count === 1 ? 'su tarea' : `sus ${count} tareas`}?`,
          message: count === 1 ? 'Podés recuperarla desde el historial.' : 'Podés recuperarlas desde el historial.',
          confirmLabel: 'Eliminar',
          tone: 'danger',
        });
        if (!ok) return false;
      }
      return dispatch(store, { type: 'delete-task', id }).ok;
    },
    [store, confirm],
  );
}

export interface TaskMenuOptions {
  store: ProjectStore;
  readonly: boolean;
  onOpenTask?: (id: string) => void;
  onSelectTask?: (id: string) => void;
  /** Si está, "Eliminar" se delega (la pantalla confirma). Si no, `useDeleteTask`. */
  onDeleteTask?: (id: string) => void;
}

/** Ejecuta un ítem del menú. Devuelve el id de la tarea creada, si creó una. */
export function runTaskMenuItem(
  id: TaskMenuItemId,
  context: TaskMenuContext,
  options: TaskMenuOptions & { deleteTask: (id: string) => unknown },
): string | null {
  const { store } = options;
  const { state, projectId } = store.getState();
  const taskId = context.taskId;
  if (id === 'open') {
    if (taskId) options.onOpenTask?.(taskId);
    return null;
  }
  if (options.readonly) return null;
  if (id === 'delete') {
    if (!taskId) return null;
    if (options.onDeleteTask) options.onDeleteTask(taskId);
    else void options.deleteTask(taskId);
    return null;
  }
  let action: Action | null = null;
  const created = NEW[id];
  const converted = CONVERT[id];
  if (projectId && created) action = newTaskAction(state, projectId, { type: created });
  else if (projectId && id === 'add-below' && taskId) action = newTaskAction(state, projectId, { below: taskId });
  else if (projectId && id === 'add-inside' && taskId) action = newTaskAction(state, projectId, { inside: taskId });
  else if (id === 'indent' && taskId) action = indentAction(state, taskId);
  else if (id === 'outdent' && taskId) action = outdentAction(state, taskId);
  else if (converted && taskId) action = convertAction(taskId, converted);
  if (!action) return null;
  const result = dispatch(store, action);
  const newId = createdTaskId(result);
  if (newId) {
    // Como la toolbar (§6.6): la tarea nueva queda seleccionada y se abre su detalle.
    options.onSelectTask?.(newId);
    options.onOpenTask?.(newId);
  }
  return newId;
}

/** Menú contextual listo para abrir con `open(target)` desde el Gantt o la Lista. */
export function useTaskMenu(options: TaskMenuOptions) {
  const ref = useRef<ContextMenuHandle<TaskMenuContext>>(null);
  const deleteTask = useDeleteTask(options.store);
  const live = useRef(options);
  useLayoutEffect(() => {
    live.current = options;
  });

  const items = useCallback(
    (context: TaskMenuContext) => taskMenuItems(live.current.store.getState().state, context, live.current.readonly),
    [],
  );
  const onSelect = useCallback(
    (id: string, context: TaskMenuContext) => {
      runTaskMenuItem(id as TaskMenuItemId, context, { ...live.current, deleteTask });
    },
    [deleteTask],
  );

  const open = useCallback((target: { taskId: string | null; x: number; y: number; anchor: HTMLElement }) => {
    const context = { taskId: target.taskId };
    if (taskMenuItems(live.current.store.getState().state, context, live.current.readonly).length === 0) return;
    let { x, y } = target;
    // Desde el teclado (Shift+F10, tecla Menú) no hay puntero: se abre debajo del elemento.
    if (x === 0 && y === 0) {
      const rect = target.anchor.getBoundingClientRect();
      x = rect.left + 8;
      y = rect.bottom;
    }
    ref.current?.open({ x: x + 1, y: y + 1 }, context, target.anchor);
  }, []);

  const menu = useMemo(
    () => <ContextMenu<TaskMenuContext> ref={ref} items={items} onSelect={onSelect} label="Acciones de la tarea" />,
    [items, onSelect],
  );
  return { open, menu };
}
