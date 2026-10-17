// Componente público del Gantt. Lee el proyecto del store (`useProject`), lo muestra con SVAR Gantt (MIT) y traduce
// cada interacción a una acción de /core (handlers, AGENTS §8.3). Las pantallas lo usan con props del dominio.
//
// Cómo se mantiene SVAR al día con el store (bridge.ts):
// - Al montar, SVAR arranca con un snapshot de las tareas visibles y los links activos.
// - Una carga (`load`: abrir el proyecto, resincronizar tras reconectar) re-inicializa SVAR con un snapshot nuevo
//   (props `tasks`/`links` nuevas: es como re-montar, pero conserva el scroll y la apertura de las fases).
// - Cualquier otro cambio (`local` de la toolbar o el TaskDrawer, `remote`, `rollback`, `reload`) se reconcilia por
//   id con `api.exec(..., { __fromCore: true })`. Lo que los handlers ya re-emitieron no se repite.
// - Cambiar de tema re-monta el Gantt (Willow ↔ WillowDark) con un snapshot del estado actual.
import '@svar-ui/react-gantt/style.css';
import '@svar-ui/react-grid/style.css';
import './gantt.css';
import './overrides.css';
import { Gantt, type IApi, type ITask, locateTask, Willow, WillowDark } from '@svar-ui/react-gantt';
import {
  type ComponentType,
  type MouseEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { addCalendarDays, type DateOnly } from '@core/domain';
import { pushNotification } from '@/store/notifications';
import { useProject } from '@/store/project';
import { LocaleTexts, useThemePreference } from '@/ui';
import { buildSnapshot, GanttBridge } from './bridge';
import { GANTT_COLUMNS_COMPACT, GANTT_GRID_WIDTH, GANTT_GRID_WIDTH_COMPACT } from './columns';
import {
  DEFAULT_COLUMNS,
  DEFAULT_ZOOM_LEVELS,
  type MitGanttProps,
  ROW_HEIGHT,
  SCALE_HEIGHT,
  toSvarColumns,
  toSvarHighlight,
  toSvarScales,
  toSvarTemplate,
} from './config';
import { registerHandlers } from './handlers';
import { GANTT_LOCALE_ES } from './locale-es';
import { fromSvarId, todayDateOnly } from './mapping';
import { GanttColorContext, GanttSelectionContext, GanttStoreContext, type ProjectStore } from './storeContext';
import { useTaskMenu } from './taskMenu';
import { useCompact } from './useCompact';
import { TaskBar } from './templates/TaskBar';
import type {
  GanttBarProps,
  GanttColorBy,
  GanttColumn,
  GanttContextTarget,
  GanttViewHandle,
  GanttZoom,
  GanttZoomLevel,
} from './types';
import { highlightDay as defaultHighlightDay, pixelsPerDay } from './zoom';

export type { ProjectStore } from './storeContext';
export { useGanttStore } from './storeContext';

export interface GanttViewProps {
  zoom: GanttZoom;
  /** Tarea seleccionada (search param `task`). Si cambia desde afuera, el Gantt la selecciona y la muestra. */
  selectedTaskId?: string | null;
  /** El usuario seleccionó una tarea (clic, flechas, clic derecho, alta). */
  onSelectTask?: (id: string) => void;
  /** El usuario pidió el detalle de una tarea (doble clic en la barra o la fila): abrir el TaskDrawer. */
  onOpenTask?: (id: string) => void;
  /**
   * Si está, borrar una tarea desde el Gantt (Backspace, Ctrl+D) se delega acá: la pantalla confirma y despacha
   * `delete-task`. Si no está, el Gantt despacha el borrado directo.
   */
  onDeleteTask?: (id: string) => void;
  /** Solo lectura (proyecto archivado): no se puede arrastrar, crear ni borrar. */
  readonly?: boolean;
  /**
   * Color de las barras (search param `color`): por tipo (por defecto) o por responsable. Cambiarlo no
   * re-inicializa SVAR: solo re-dibuja las barras.
   */
  colorBy?: GanttColorBy;

  // Puntos de extensión para la parte visual (Fase 5b). Pasá valores estables (constantes o memoizados): un valor
  // nuevo en cada render re-inicializa SVAR.
  /** Contenido de la barra. Por defecto `TaskBar` (nombre, avatar, avance; docs/ui-ux.md §7.2). */
  taskTemplate?: ComponentType<GanttBarProps>;
  /** Columnas de la grilla. Por defecto `DEFAULT_COLUMNS` (Nombre, Responsable, Inicio, Fin); en < 768 px, solo Nombre. */
  columns?: readonly GanttColumn[];
  /** Escalas y ancho de celda por zoom. Por defecto `DEFAULT_ZOOM_LEVELS`. */
  zoomLevels?: Readonly<Partial<Record<GanttZoom, GanttZoomLevel>>>;
  /** Clase CSS para el fondo de un día del timeline. Por defecto fines de semana y hoy (`highlightDay` de zoom.ts). */
  highlightDay?: (date: DateOnly) => string;
  /**
   * Clic derecho o tecla Menú sobre el Gantt. Si no se pasa, el Gantt abre su menú de tareas (§7.4, `useTaskMenu`):
   * abrir, nueva tarea debajo o dentro, meter en / quitar de la fase, convertir y eliminar.
   */
  onContextMenu?: (target: GanttContextTarget) => void;

  ref?: Ref<GanttViewHandle>;
  /** Store del proyecto. Por defecto `useProject`; los tests pasan uno con un transport falso. */
  store?: ProjectStore;
  /** Interno: entrega la api de SVAR a los tests de contrato. Las pantallas no lo usan. */
  onApi?: (api: IApi | null) => void;
}

export function GanttView(props: GanttViewProps) {
  const { resolved } = useThemePreference();
  const store = props.store ?? useProject;
  const Theme = resolved === 'dark' ? WillowDark : Willow;
  return (
    <GanttStoreContext value={store}>
      <GanttColorContext value={props.colorBy ?? 'type'}>
        <div className="gantt-host">
          <Theme fonts={false}>
            <LocaleTexts texts={GANTT_LOCALE_ES}>
              <GanttSurface key={resolved} {...props} store={store} />
            </LocaleTexts>
          </Theme>
        </div>
      </GanttColorContext>
    </GanttStoreContext>
  );
}

interface SurfaceProps extends GanttViewProps {
  store: ProjectStore;
}

function GanttSurface({
  store,
  zoom,
  selectedTaskId = null,
  readonly = false,
  taskTemplate = TaskBar,
  columns: columnsProp,
  zoomLevels,
  highlightDay = defaultHighlightDay,
  onSelectTask,
  onOpenTask,
  onDeleteTask,
  onContextMenu,
  onApi,
  ref,
}: SurfaceProps) {
  const [bridge] = useState(() => new GanttBridge(() => store.getState().state));
  const [snapshot, setSnapshot] = useState(() => buildSnapshot(store.getState().state));
  const [api, setApi] = useState<IApi | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const compact = useCompact(surfaceRef);
  const columns = columnsProp ?? (compact ? GANTT_COLUMNS_COMPACT : DEFAULT_COLUMNS);
  const gridWidth = compact ? GANTT_GRID_WIDTH_COMPACT : GANTT_GRID_WIDTH;

  // Menú de tareas propio (si la pantalla no pasó `onContextMenu`).
  const taskMenu = useTaskMenu({ store, readonly, onOpenTask, onSelectTask, onDeleteTask });
  const openMenu = onContextMenu ?? taskMenu.open;

  // Lo último de las props para los handlers, que se registran una sola vez por api.
  const live = useRef({ readonly, onSelectTask, onOpenTask, onDeleteTask, onContextMenu: openMenu, onApi });
  useLayoutEffect(() => {
    live.current = { readonly, onSelectTask, onOpenTask, onDeleteTask, onContextMenu: openMenu, onApi };
  });

  // `init` estable: si cambiara, SVAR re-inicializaría su store.
  const init = useCallback((ganttApi: IApi) => setApi(ganttApi), []);

  // SVAR quedó (re)inicializado con este snapshot: el espejo es ese, y se reconcilia lo que cambió desde que se armó.
  useEffect(() => {
    bridge.adopt(snapshot);
    bridge.reconcileAll();
  }, [bridge, snapshot]);

  // Cambios del store.
  useEffect(
    () =>
      store.subscribe((next, prev) => {
        if (next.state === prev.state) return;
        const change = next.lastChange;
        if (!change || change.origin === 'load') {
          bridge.expectSnapshot();
          setSnapshot(buildSnapshot(next.state, (id) => bridge.isOpen(id)));
          return;
        }
        bridge.onStateChange(change, next.state);
      }),
    [store, bridge],
  );

  // La selección de SVAR (para que el template dibuje la barra seleccionada: SVAR no le pone clase a la barra).
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const reactive = api?.getReactiveState().selected;
    if (!reactive) return;
    return reactive.subscribe((ids) => {
      setSelected(ids?.length === 1 && ids[0] !== undefined ? fromSvarId(ids[0]) : null);
    });
  }, [api]);

  // Handlers sobre la api de SVAR.
  useEffect(() => {
    if (!api) return;
    bridge.attach(api);
    const tag = registerHandlers(api, {
      bridge,
      state: () => store.getState().state,
      projectId: () => store.getState().projectId,
      dispatch: (action) => store.getState().dispatch(action),
      notify: pushNotification,
      readonly: () => live.current.readonly,
      callbacks: () => live.current,
    });
    bridge.reconcileAll();
    const report = live.current.onApi;
    report?.(api);
    return () => {
      api.detach(tag);
      bridge.detach();
      report?.(null);
    };
  }, [api, bridge, store]);

  // Configuración de SVAR (memoizada: un cambio de identidad re-inicializa su store).
  const level = zoomLevels?.[zoom] ?? DEFAULT_ZOOM_LEVELS[zoom];
  const scales = useMemo(() => toSvarScales(level), [level]);
  const svarColumns = useMemo(() => toSvarColumns(columns), [columns]);
  const template = useMemo(() => (taskTemplate ? toSvarTemplate(taskTemplate) : undefined), [taskTemplate]);
  const highlightTime = useMemo(() => (highlightDay ? toSvarHighlight(highlightDay) : undefined), [highlightDay]);

  // La selección viene de afuera (la URL). Una re-inicialización de SVAR la borra: se vuelve a aplicar.
  useEffect(() => {
    bridge.select(selectedTaskId);
  }, [bridge, api, snapshot, selectedTaskId, scales, svarColumns, readonly, highlightTime]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToDate: (date: DateOnly) => bridge.scrollToDate(date),
      scrollToToday: () => {
        // Hoy al centro: se lleva al borde izquierdo el día que está medio ancho visible antes.
        const width = surfaceRef.current?.querySelector<HTMLElement>('.wx-chart')?.clientWidth ?? 0;
        const before = Math.floor(width / 2 / pixelsPerDay(level));
        bridge.scrollToDate(addCalendarDays(todayDateOnly(), -before));
      },
      expandAll: () => setPhasesOpen(bridge.svar, true),
      collapseAll: () => setPhasesOpen(bridge.svar, false),
    }),
    [bridge, level],
  );

  const handleContextMenu = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const handler = live.current.onContextMenu;
      const ganttApi = bridge.svar;
      if (!handler || !ganttApi) return;
      const located = locateTask(event.nativeEvent, ganttApi);
      const id = located ? fromSvarId(located.id) : null;
      const taskId = id !== null && bridge.hasTask(id) ? id : null;
      event.preventDefault();
      // Como el menú contextual de SVAR: el clic derecho selecciona la tarea.
      if (taskId !== null) void ganttApi.exec('select-task', { id: taskId });
      const anchor = located?.node instanceof HTMLElement ? located.node : event.currentTarget;
      handler({ taskId, x: event.clientX, y: event.clientY, anchor });
    },
    [bridge],
  );

  const config: MitGanttProps = {
    tasks: snapshot.tasks,
    links: snapshot.links,
    scales,
    columns: svarColumns,
    cellWidth: level.cellWidth,
    cellHeight: ROW_HEIGHT,
    scaleHeight: SCALE_HEIGHT,
    lengthUnit: 'day',
    durationUnit: 'day',
    readonly,
    taskTemplate: template,
    highlightTime,
    gridWidth,
    init,
  };

  return (
    <div ref={surfaceRef} className="gantt-surface" onContextMenu={handleContextMenu}>
      <GanttSelectionContext value={selected}>
        <Gantt {...config} />
      </GanttSelectionContext>
      {onContextMenu ? null : taskMenu.menu}
    </div>
  );
}

/** Abre o cierra todas las fases con hijas (acción `open-task` de SVAR: es estado de la vista, no se guarda). */
function setPhasesOpen(api: IApi | null, open: boolean): void {
  if (!api) return;
  const visit = (node: ITask | undefined) => {
    for (const child of node?.data ?? []) {
      if (child.data?.length) {
        if (Boolean(child.open) !== open && child.id !== undefined) void api.exec('open-task', { id: child.id, mode: open });
        visit(child);
      }
    }
  };
  visit(api.getState().tasks.byId(0));
}
