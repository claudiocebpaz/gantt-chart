// Vista Lista del proyecto (docs/ui-ux.md §6.7) sobre SVAR DataGrid en modo árbol. Misma jerarquía que el Gantt.
//
// - Las filas salen del store (`projectView`, el mismo orden que el Gantt). Cualquier cambio del store (edición
//   propia, toolbar, TaskDrawer, otros usuarios, rollback, recarga) arma filas nuevas y la grilla se re-inicializa
//   con ellas (conserva selección, apertura de fases y scroll).
// - Edición inline (AGENTS §8.3): se intercepta `update-cell` → `fromListCell` (mapping.ts) arma los campos →
//   `dispatch` al store (/core decide) → se bloquea la acción de SVAR. Si /core acepta, el store refresca la fila; si
//   rechaza, la celda queda como estaba y se avisa.
// - Doble clic en una celda que no se edita abre el detalle (`onOpenTask`). Enter edita la celda; Supr / Backspace
//   borra; clic derecho, Shift+F10 o tecla Menú abren el menú de tareas (taskMenu.tsx).
import '@svar-ui/react-grid/style.css';
import './gantt.css';
import './overrides.css';
import {
  Grid,
  type IApi as GridApi,
  type IColumnConfig as GridColumn,
  type ICellProps,
  type IRow,
  Willow,
  WillowDark,
} from '@svar-ui/react-grid';
import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { UserSummary } from '@core/sync';
import { type ProjectState, toDisplayEnd } from '@core/domain';
import { pushNotification } from '@/store/notifications';
import { selectMembersById, useProject } from '@/store/project';
import { Avatar, LocaleTexts, ProgressBar, useThemePreference } from '@/ui';
import { projectView } from './bridge';
import { durationDays, formatCellDate, formatDurationDays, formatLongDate } from './columns';
import { isFromCore } from './handlers/context';
import { GANTT_LOCALE_ES } from './locale-es';
import { FROM_CORE, fromListCell, fromSvarDate, toSvarDate } from './mapping';
import { GanttStoreContext, type ProjectStore, useMember } from './storeContext';
import { useDeleteTask, useTaskMenu } from './taskMenu';
import { useCompact } from './useCompact';
import type { GanttTaskView } from './types';

export interface ListViewProps {
  /** Tarea seleccionada (search param `task`). Si cambia desde afuera, la Lista la selecciona y la muestra. */
  selectedTaskId?: string | null;
  /** El usuario seleccionó una tarea (clic, flechas, clic derecho). */
  onSelectTask?: (id: string) => void;
  /** Pedido de detalle: doble clic en una celda que no se edita, o "Abrir detalle" del menú. */
  onOpenTask?: (id: string) => void;
  /** Si está, borrar (Supr, Backspace, menú) se delega acá. Si no, borra con confirmación si es una fase con tareas. */
  onDeleteTask?: (id: string) => void;
  /** Solo lectura (proyecto archivado). */
  readonly?: boolean;
  /** Store del proyecto. Por defecto `useProject`; los tests pasan uno con un transport falso. */
  store?: ProjectStore;
  /** Interno: entrega la api de SVAR Grid a los tests de contrato. */
  onApi?: (api: GridApi | null) => void;
}

/** Una fila de la grilla. Las fechas son `Date` (las edita el datepicker de SVAR); `end` es el fin inclusivo. */
export interface ListRow extends IRow {
  id: string;
  text: string;
  type: GanttTaskView['type'];
  start: Date;
  end: Date;
  duration: number;
  assignee: string;
  progress: number;
  predecessors: string;
  /** Fase con tareas adentro: sus fechas salen de las tareas. */
  container: boolean;
  open?: boolean;
  data?: ListRow[];
}

/** Filas de la Lista (árbol) a partir del dominio. `closed`: fases que el usuario cerró. */
export function buildListRows(state: ProjectState, closed: ReadonlySet<string>): ListRow[] {
  const view = projectView(state);
  const names = (id: string) => state.tasks.get(id)?.text ?? '';
  const predecessors = new Map<string, string[]>();
  for (const link of state.links.values()) {
    if (link.deleted || !view.parentOf.has(link.source) || !view.parentOf.has(link.target)) continue;
    predecessors.set(link.target, [...(predecessors.get(link.target) ?? []), names(link.source)]);
  }
  const rowsOf = (parent: string | null): ListRow[] =>
    (view.children.get(parent) ?? []).map((t) => {
      const children = rowsOf(t.id);
      const row: ListRow = {
        id: t.id,
        text: t.text,
        type: t.type,
        start: toSvarDate(t.start),
        end: toSvarDate(toDisplayEnd(t)),
        duration: durationDays(t),
        assignee: t.assignee ?? '',
        progress: t.progress,
        predecessors: (predecessors.get(t.id) ?? []).join(', '),
        container: children.length > 0,
      };
      if (children.length > 0) {
        row.data = children;
        row.open = !closed.has(t.id);
      }
      return row;
    });
  return rowsOf(null);
}

/** Columnas que se editan, por tipo de fila (docs/ui-ux.md §6.7 y §6.6.1). */
export function isEditable(row: Pick<ListRow, 'type' | 'container'>, column: string): boolean {
  switch (column) {
    case 'text':
    case 'start':
    case 'assignee':
      return true;
    case 'end':
      return row.type !== 'milestone' && !row.container;
    case 'progress':
      return row.type === 'task';
    default:
      return false;
  }
}

/** Columnas cuyo editor se confirma al elegir un valor (calendario, lista de personas). */
const PICK_COLUMNS = new Set(['start', 'end', 'assignee']);

/** Id de SVAR (string o número) → id del dominio. */
function idOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

/** Id de la tarea de una fila de la grilla (SVAR pone `data-id=":<id>"`). */
function rowIdOf(target: EventTarget | null): string | null {
  const row = target instanceof Element ? target.closest('[data-context-id]') : null;
  const raw = row?.getAttribute('data-context-id');
  if (!raw) return null;
  return raw.startsWith(':') ? raw.slice(1) : raw;
}

// --- Celdas ---------------------------------------------------------------

const TYPE_LABEL: Record<ListRow['type'], string> = { task: 'Tarea', summary: 'Fase', milestone: 'Hito' };

function TypeCell({ row }: ICellProps) {
  const type = (row as ListRow).type;
  return (
    <span className="list-type" title={TYPE_LABEL[type]}>
      <span className={`list-type__glyph list-type__glyph--${type}`} aria-hidden="true" />
      <span className="app-visually-hidden">{TYPE_LABEL[type]}</span>
    </span>
  );
}

function AssigneeCell({ row }: ICellProps) {
  const member = useMember((row as ListRow).assignee || null);
  if (!member) return (row as ListRow).type === 'summary' ? null : <span className="list-muted">Sin asignar</span>;
  return (
    <span className="list-person">
      <Avatar user={member} size={20} decorative />
      <span className="list-person__name">{member.name}</span>
    </span>
  );
}

function ProgressCell({ row }: ICellProps) {
  const r = row as ListRow;
  if (r.type === 'milestone') return null;
  return <ProgressBar value={r.progress} label={`Avance de «${r.text}»`} showValue width={48} />;
}

/** Texto de una fecha de la fila (lo que muestra el editor de fecha mientras está abierto). */
function dateText(value: unknown): string {
  return value instanceof Date ? formatCellDate(fromSvarDate(value)) : '';
}

function DateCell({ value }: { value: Date }) {
  const date = fromSvarDate(value);
  return (
    <span className="gantt-cell-date" title={formatLongDate(date)}>
      {formatCellDate(date)}
    </span>
  );
}

function StartCell({ row }: ICellProps) {
  return <DateCell value={(row as ListRow).start} />;
}

function EndCell({ row }: ICellProps) {
  return <DateCell value={(row as ListRow).end} />;
}

/** Opción del editor de responsable: avatar + nombre. */
function PersonOption({ data }: { data: { id: string; label: string } }) {
  const member = useMember(data.id || null);
  return (
    <span className="list-person">
      {member ? <Avatar user={member} size={20} decorative /> : <span className="list-person__none" aria-hidden="true" />}
      <span className="list-person__name">{data.label}</span>
    </span>
  );
}

type Editor = NonNullable<GridColumn['editor']>;

function editorFor(column: string, readonly: boolean, editor: Exclude<Editor, (...args: never[]) => unknown>): Editor {
  return (row?: IRow) => (readonly || !row || !isEditable(row as ListRow, column) ? null : editor);
}

function buildColumns(members: ReadonlyMap<string, UserSummary>, readonly: boolean, compact: boolean): GridColumn[] {
  const people = [{ id: '', label: 'Sin asignar' }, ...[...members.values()].map((m) => ({ id: m.id, label: m.name }))];
  const date: Editor = { type: 'datepicker', config: { buttons: ['today'] } };
  const name: GridColumn = { id: 'text', header: 'Nombre', treetoggle: true, editor: editorFor('text', readonly, 'text') };
  const end: GridColumn = { id: 'end', header: 'Fin', width: 88, cell: EndCell, template: dateText, editor: editorFor('end', readonly, date) };
  const progress: GridColumn = {
    id: 'progress',
    header: 'Avance',
    width: 128,
    cell: ProgressCell,
    editor: editorFor('progress', readonly, 'text'),
  };
  if (compact) return [{ ...name, flexgrow: 1 }, end, progress];
  return [
    { ...name, width: 300 },
    { id: 'type', header: 'Tipo', width: 56, cell: TypeCell },
    { id: 'start', header: 'Inicio', width: 88, cell: StartCell, template: dateText, editor: editorFor('start', readonly, date) },
    end,
    {
      id: 'duration',
      header: 'Duración',
      width: 88,
      template: (_value: unknown, row: IRow) => formatDurationDays((row as ListRow).type, (row as ListRow).duration),
    },
    {
      id: 'assignee',
      header: 'Responsable',
      width: 184,
      cell: AssigneeCell,
      editor: editorFor('assignee', readonly, { type: 'richselect', config: { cell: PersonOption } }),
      options: people,
    },
    progress,
    { id: 'predecessors', header: 'Predecesoras', flexgrow: 1, template: (value: unknown) => (typeof value === 'string' ? value : '') },
  ];
}

// --- Componente -----------------------------------------------------------

export function ListView(props: ListViewProps) {
  const { resolved } = useThemePreference();
  const store = props.store ?? useProject;
  const Theme = resolved === 'dark' ? WillowDark : Willow;
  return (
    <GanttStoreContext value={store}>
      <div className="list-host">
        <Theme fonts={false}>
          <LocaleTexts texts={GANTT_LOCALE_ES}>
            <ListSurface key={resolved} {...props} store={store} />
          </LocaleTexts>
        </Theme>
      </div>
    </GanttStoreContext>
  );
}

function ListSurface({
  store,
  selectedTaskId = null,
  readonly = false,
  onSelectTask,
  onOpenTask,
  onDeleteTask,
  onApi,
}: ListViewProps & { store: ProjectStore }) {
  const state = store((s) => s.state);
  const members = store(selectMembersById);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const compact = useCompact(surfaceRef);
  const [api, setApi] = useState<GridApi | null>(null);
  const closed = useRef(new Set<string>());

  // Las fases cerradas se recuerdan al re-armar las filas (se leen al armar, no disparan renders).
  // eslint-disable-next-line react-hooks/refs
  const data = useMemo(() => buildListRows(state, closed.current), [state]);
  const columns = useMemo(() => buildColumns(members, readonly, compact), [members, readonly, compact]);
  const sizes = useMemo(() => ({ rowHeight: 36, headerHeight: 36 }), []);
  const deleteTask = useDeleteTask(store);
  const taskMenu = useTaskMenu({ store, readonly, onOpenTask, onSelectTask, onDeleteTask });

  const live = useRef({ readonly, onSelectTask, onOpenTask, onDeleteTask, deleteTask, onApi });
  useLayoutEffect(() => {
    live.current = { readonly, onSelectTask, onOpenTask, onDeleteTask, deleteTask, onApi };
  });

  const init = useCallback((gridApi: GridApi) => setApi(gridApi), []);

  useEffect(() => {
    if (!api) return;
    const tag = Symbol('lista');
    const remove = (id: string) => {
      const { onDeleteTask: delegate, deleteTask: remove } = live.current;
      if (delegate) delegate(id);
      else void remove(id);
    };

    // Edición inline: /core decide; la acción de SVAR se reemplaza.
    api.intercept(
      'update-cell',
      (ev: { id: unknown; column: unknown; value: unknown }) => {
        if (isFromCore(ev)) return true;
        const id = idOf(ev.id);
        const task = store.getState().state.tasks.get(id);
        if (!task || task.deleted || live.current.readonly) return false;
        const fields = fromListCell(idOf(ev.column), ev.value, task);
        if (!fields) return false;
        const result = store.getState().dispatch({ type: 'update-task', id, fields });
        if (!result.ok && result.error.code !== 'no-changes') pushNotification({ kind: 'error', text: result.error.message });
        return false;
      },
      { tag },
    );

    // Editores que se confirman al elegir (fecha y responsable): se guarda en el momento. En react-grid 2.7.6 esos
    // editores llaman a `onApply` y `onSave` en el mismo evento, y `onSave` compara con el valor viejo del editor: la
    // elección se descartaba sin guardar (EXTENSIONS.md E-16).
    api.on(
      'editor',
      (ev: { value: unknown }) => {
        const editor = api.getState().editor as { id: unknown; column: unknown } | null | undefined;
        const column = idOf(editor?.column);
        if (!editor || !PICK_COLUMNS.has(column)) return;
        void api.exec('update-cell', { id: idOf(editor.id), column, value: ev.value as Date | string });
        void api.exec('close-editor', { ignore: true });
      },
      { tag },
    );

    // Doble clic en una celda que no se edita: el detalle.
    api.intercept(
      'open-editor',
      (ev: { id: unknown; column?: unknown }) => {
        if (ev.column === undefined) return true;
        const row = api.getRow(ev.id as string) as ListRow | undefined;
        if (row && (live.current.readonly || !isEditable(row, idOf(ev.column)))) {
          live.current.onOpenTask?.(idOf(ev.id));
          return false;
        }
        return true;
      },
      { tag },
    );

    // Teclado: Enter edita la celda enfocada; Supr / Backspace borran la fila.
    api.intercept(
      'hotkey',
      (ev: { key: string; isInput?: boolean }) => {
        const { editor, focusCell } = api.getState();
        if (editor || ev.isInput || !focusCell) return true;
        const id = idOf(focusCell.row);
        if (ev.key === 'enter') {
          void api.exec('open-editor', { id, column: focusCell.column });
          return false;
        }
        if ((ev.key === 'delete' || ev.key === 'backspace') && !live.current.readonly) {
          remove(id);
          return false;
        }
        return true;
      },
      { tag },
    );

    // Selección simple, hacia la pantalla.
    api.on(
      'select-row',
      (ev: { id: unknown }) => {
        if (isFromCore(ev) || ev.id === undefined || ev.id === null) return;
        live.current.onSelectTask?.(idOf(ev.id));
      },
      { tag },
    );

    // Apertura de fases (se conserva al re-armar las filas).
    api.on('open-row', (ev: { id: unknown }) => closed.current.delete(idOf(ev.id)), { tag });
    api.on('close-row', (ev: { id: unknown }) => closed.current.add(idOf(ev.id)), { tag });

    const report = live.current.onApi;
    report?.(api);
    return () => {
      api.detach(tag);
      report?.(null);
    };
  }, [api, store]);

  // La selección viene de afuera (la URL).
  useEffect(() => {
    if (!api || selectedTaskId === null) return;
    const selected = api.getState().selectedRows ?? [];
    if (selected.length === 1 && idOf(selected[0]) === selectedTaskId) return;
    if (!api.getRow(selectedTaskId)) return;
    void api.exec('select-row', { id: selectedTaskId, show: true, [FROM_CORE]: true });
  }, [api, data, selectedTaskId]);

  const handleContextMenu = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const id = rowIdOf(event.target);
      const taskId = id !== null && store.getState().state.tasks.has(id) ? id : null;
      event.preventDefault();
      if (taskId !== null && api) {
        void api.exec('select-row', { id: taskId });
      }
      const anchor = event.target instanceof HTMLElement ? event.target : event.currentTarget;
      taskMenu.open({ taskId, x: event.clientX, y: event.clientY, anchor });
    },
    [api, store, taskMenu],
  );

  const rowStyle = useCallback((row: IRow) => `list-row list-row--${String(row.type)}`, []);
  const columnStyle = useCallback((column: { id?: unknown }) => `list-col list-col--${String(column.id)}`, []);

  return (
    <div ref={surfaceRef} className="list-surface" onContextMenu={handleContextMenu}>
      <Grid
        data={data}
        columns={columns}
        tree
        sizes={sizes}
        rowStyle={rowStyle}
        columnStyle={columnStyle}
        init={init}
      />
      {taskMenu.menu}
    </div>
  );
}
