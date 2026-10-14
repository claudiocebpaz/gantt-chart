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
import { Gantt, type IApi, locateTask, Willow, WillowDark } from '@svar-ui/react-gantt';
import {
  type ComponentType,
  createContext,
  type MouseEvent,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { DateOnly } from '@core/domain';
import { pushNotification } from '@/store/notifications';
import { useProject } from '@/store/project';
import { useThemePreference } from '@/ui';
import { buildSnapshot, GanttBridge } from './bridge';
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
import { fromSvarId } from './mapping';
import type {
  GanttBarProps,
  GanttColumn,
  GanttContextTarget,
  GanttViewHandle,
  GanttZoom,
  GanttZoomLevel,
} from './types';

/** El store del proyecto (el singleton `useProject` o uno creado con `createProjectStore`). */
export type ProjectStore = typeof useProject;

const GanttStoreContext = createContext<ProjectStore>(useProject);

/** El store que usa el Gantt (para templates y celdas que necesiten, por ejemplo, los miembros). */
export function useGanttStore(): ProjectStore {
  return useContext(GanttStoreContext);
}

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

  // Puntos de extensión para la parte visual (Fase 5b). Pasá valores estables (constantes o memoizados): un valor
  // nuevo en cada render re-inicializa SVAR.
  /** Contenido de la barra (nombre, avatar, avance). Por defecto, el de SVAR (el nombre). */
  taskTemplate?: ComponentType<GanttBarProps>;
  /** Columnas de la grilla. Por defecto `DEFAULT_COLUMNS` (Nombre, Inicio, Fin). */
  columns?: readonly GanttColumn[];
  /** Escalas y ancho de celda por zoom. Por defecto `DEFAULT_ZOOM_LEVELS`. */
  zoomLevels?: Readonly<Partial<Record<GanttZoom, GanttZoomLevel>>>;
  /** Clase CSS para el fondo de un día del timeline (fines de semana, hoy). Solo en escalas por día. */
  highlightDay?: (date: DateOnly) => string;
  /** Clic derecho o tecla Menú sobre el Gantt: la pantalla abre su `ContextMenu` de `/src/ui`. */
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
      <div className="gantt-host">
        <Theme fonts={false}>
          <GanttSurface key={resolved} {...props} store={store} />
        </Theme>
      </div>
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
  taskTemplate,
  columns = DEFAULT_COLUMNS,
  zoomLevels,
  highlightDay,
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

  // Lo último de las props para los handlers, que se registran una sola vez por api.
  const live = useRef({ readonly, onSelectTask, onOpenTask, onDeleteTask, onContextMenu, onApi });
  useLayoutEffect(() => {
    live.current = { readonly, onSelectTask, onOpenTask, onDeleteTask, onContextMenu, onApi };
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

  useImperativeHandle(ref, () => ({ scrollToDate: (date: DateOnly) => bridge.scrollToDate(date) }), [bridge]);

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
    init,
  };

  return (
    <div className="gantt-surface" onContextMenu={onContextMenu ? handleContextMenu : undefined}>
      <Gantt {...config} />
    </div>
  );
}
