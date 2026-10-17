import type { TaskType } from '@core/domain';
import { Link } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GanttOwnerLegend,
  GanttView,
  type GanttViewHandle,
  ListView,
  newTaskAction,
  useDeleteTask,
  useGanttToolbarItems,
} from '@/gantt';
import { selectIsSaving, selectMembers, selectVisibleTasks, useProject } from '@/store/project';
import { useSession } from '@/store/session';
import {
  Alert,
  Button,
  EmptyState,
  Modal,
  Page,
  Spinner,
  Toolbar,
  type ToolbarItem,
  useDocumentTitle,
  useNotify,
} from '@/ui';
import type { ScreenProps } from '../screen';
import { ProjectHeader } from './ProjectHeader';
import type { ProjectColor, ProjectSearch, ProjectView } from './search';
import { TaskDrawer } from './TaskDrawer';
import { useProjectShortcuts } from './useProjectShortcuts';
import { useUndoRedo } from './useUndoRedo';
import './project.css';

export interface ProjectScreenProps extends ScreenProps<ProjectSearch> {
  projectId: string;
}

interface DrawerState {
  id: string;
  isNew: boolean;
}

/**
 * Proyecto (/projects/$projectId?view&zoom&color&task), docs/ui-ux.md §6.6. Abre el proyecto en el store al entrar y
 * lo cierra al salir. La vista (Gantt o Lista), el zoom, los colores y la tarea seleccionada viven en la URL; el detalle de la tarea
 * (TaskDrawer, §6.6.1) se abre con doble clic, Enter, "Abrir detalle" o al crear una tarea.
 */
export function ProjectScreen({ projectId, search, onSearchChange }: ProjectScreenProps) {
  const userId = useSession((s) => s.user?.id ?? null);
  const openedId = useProject((s) => s.projectId);
  const status = useProject((s) => s.status);
  const errorCode = useProject((s) => s.errorCode);
  const error = useProject((s) => s.error);
  const project = useProject((s) => s.project);
  const members = useProject(selectMembers);
  const tasks = useProject(selectVisibleTasks);
  const saving = useProject(selectIsSaving);
  const notify = useNotify();
  const deleteTask = useDeleteTask(useProject);

  const gantt = useRef<GanttViewHandle>(null);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [help, setHelp] = useState(false);

  const isThis = openedId === projectId;
  const ready = isThis && status === 'ready';
  const failed = isThis && status === 'error';
  const readonly = project?.archived === true;

  useDocumentTitle(ready && project ? project.name : 'Proyecto');

  useEffect(() => {
    if (!userId) return;
    void useProject.getState().open(projectId, userId);
    return () => {
      void useProject.getState().close();
    };
  }, [projectId, userId]);

  const selectedId = search.task ?? null;
  const currentView = search.view;

  const selectTask = (id: string) => onSearchChange({ task: id });
  const openTask = useCallback((id: string) => setDrawer({ id, isNew: false }), []);

  const create = (type: TaskType) => {
    const s = useProject.getState();
    if (!s.projectId || s.status !== 'ready' || readonly) return;
    const result = s.dispatch(newTaskAction(s.state, s.projectId, { type, below: selectedId }));
    if (!result.ok) {
      if (result.error.code !== 'no-changes') notify.error(result.error.message);
      return;
    }
    const created = result.changeset.changes.find((c) => c.entity === 'task' && c.op === 'create');
    if (!created) return;
    onSearchChange({ task: created.id });
    setDrawer({ id: created.id, isNew: true });
  };

  const removeTask = async (id: string) => {
    if (!(await deleteTask(id))) return;
    if (selectedId === id) onSearchChange({ task: undefined });
    setDrawer((d) => (d?.id === id ? null : d));
  };

  const changeView = (view: ProjectView) => {
    if (view !== currentView) onSearchChange({ view }, { replace: false });
  };

  const history = useUndoRedo(ready && !readonly);

  useProjectShortcuts({
    onNewTask: ready && !readonly ? () => create('task') : undefined,
    onUndo: ready && !readonly ? history.undo : undefined,
    onRedo: ready && !readonly ? history.redo : undefined,
    onView: changeView,
    onOpenSelected: selectedId ? () => openTask(selectedId) : undefined,
    onHelp: () => setHelp(true),
  });

  const changeColor = (color: ProjectColor) => onSearchChange({ color });
  const viewItems = useGanttToolbarItems({ gantt, colorBy: search.color, onColorByChange: changeColor });
  const showLegend = ready && search.view === 'gantt' && search.color === 'owner' && tasks.length > 0;
  const toolbarItems: ToolbarItem[] = [];
  if (!readonly) {
    toolbarItems.push(
      {
        id: 'undo',
        label: history.undoLabel,
        icon: 'undo',
        iconOnly: true,
        disabled: !history.canUndo,
        onClick: history.undo,
      },
      {
        id: 'redo',
        label: history.redoLabel,
        icon: 'redo',
        iconOnly: true,
        disabled: !history.canRedo,
        onClick: history.redo,
      },
      { type: 'separator' },
      { id: 'new-task', label: 'Nueva tarea', icon: 'plus', variant: 'primary', onClick: () => create('task') },
      { id: 'new-phase', label: 'Fase', onClick: () => create('summary') },
      { id: 'new-milestone', label: 'Hito', onClick: () => create('milestone') },
    );
  }
  if (search.view === 'gantt' && tasks.length > 0) toolbarItems.push({ type: 'spacer' }, ...viewItems);

  if (failed) {
    return (
      <Page width="full">
        <ProjectError code={errorCode} message={error} onRetry={() => userId && void useProject.getState().open(projectId, userId)} />
      </Page>
    );
  }

  return (
    <Page width="full">
      <div className="project-screen">
        <ProjectHeader
          projectId={projectId}
          project={ready ? project : null}
          members={ready ? members : []}
          view={search.view}
          zoom={search.zoom}
          saving={saving}
          onViewChange={changeView}
          onZoomChange={(zoom) => onSearchChange({ zoom })}
        />
        {ready && readonly ? (
          <div className="project-banner">
            <Alert tone="info">Este proyecto está archivado. Podés verlo, pero no editarlo.</Alert>
          </div>
        ) : null}
        {ready && toolbarItems.length > 0 ? (
          <div className="project-toolbar">
            <Toolbar ariaLabel="Acciones del proyecto" items={toolbarItems} />
          </div>
        ) : null}
        <p className="project-sr-status" role="status">
          {history.announcement}
        </p>
        {showLegend ? (
          <div className="project-legend">
            <GanttOwnerLegend />
          </div>
        ) : null}
        <div className="project-body" data-project-view={search.view}>
          {!ready ? (
            <Spinner size="lg" label="Cargando proyecto…" showLabel delay={300} centered />
          ) : tasks.length === 0 ? (
            <EmptyState
              icon="gantt"
              title="Este proyecto no tiene tareas todavía"
              description={
                readonly
                  ? 'Está archivado: no se le pueden agregar tareas.'
                  : 'Empezá con una fase para agrupar el trabajo, o con una tarea suelta.'
              }
              actions={
                readonly ? null : (
                  <>
                    <Button variant="primary" icon="plus" onClick={() => create('task')}>
                      Nueva tarea
                    </Button>
                    <Button icon="folder" onClick={() => create('summary')}>
                      Nueva fase
                    </Button>
                  </>
                )
              }
            />
          ) : search.view === 'gantt' ? (
            <GanttView
              ref={gantt}
              zoom={search.zoom}
              colorBy={search.color}
              selectedTaskId={search.task ?? null}
              onSelectTask={selectTask}
              onOpenTask={openTask}
              onDeleteTask={(id) => void removeTask(id)}
              readonly={readonly}
            />
          ) : (
            <ListView
              selectedTaskId={search.task ?? null}
              onSelectTask={selectTask}
              onOpenTask={openTask}
              onDeleteTask={(id) => void removeTask(id)}
              readonly={readonly}
            />
          )}
        </div>
      </div>
      {ready && drawer ? (
        <TaskDrawer
          key={drawer.id}
          taskId={drawer.id}
          isNew={drawer.isNew}
          readonly={readonly}
          onClose={() => setDrawer(null)}
          onDeleted={(id) => {
            setDrawer(null);
            if (selectedId === id) onSearchChange({ task: undefined });
          }}
        />
      ) : null}
      <ShortcutsHelp open={help} onClose={() => setHelp(false)} />
    </Page>
  );
}

function ProjectError({
  code,
  message,
  onRetry,
}: {
  code: string | null;
  message: string | null;
  onRetry: () => void;
}) {
  const toProjects = (
    <Link to="/projects" className="app-link-button app-link-button--primary">
      Ir a proyectos
    </Link>
  );
  if (code === 'not-found' || code === 'forbidden') {
    return (
      <EmptyState
        headingLevel={1}
        icon="folder"
        title="No encontramos este proyecto"
        description="Puede que no exista o que no seas miembro."
        actions={toProjects}
      />
    );
  }
  if (code === 'network') {
    return (
      <EmptyState
        headingLevel={1}
        tone="danger"
        icon="alert"
        title="Sin conexión"
        description="No pudimos conectarnos con el servidor. Revisá tu conexión."
        actions={
          <Button variant="primary" icon="refresh" onClick={onRetry}>
            Reintentar
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      headingLevel={1}
      tone="danger"
      icon="alert"
      title="No pudimos abrir este proyecto"
      description={message ?? 'Algo salió mal. Probá de nuevo en un rato.'}
      actions={
        <>
          <Button variant="primary" icon="refresh" onClick={onRetry}>
            Reintentar
          </Button>
          {toProjects}
        </>
      }
    />
  );
}

const SHORTCUTS: [string, string][] = [
  ['n', 'Nueva tarea debajo de la seleccionada'],
  ['Enter', 'Abrir el detalle de la tarea seleccionada (en la Lista, editar la celda)'],
  ['Supr / Backspace', 'Eliminar la tarea seleccionada'],
  ['Shift + F10', 'Menú de la tarea seleccionada'],
  ['g l / g g', 'Pasar a la Lista / al Gantt'],
  ['Ctrl/⌘ + Z', 'Deshacer tu último cambio'],
  ['Ctrl/⌘ + Shift + Z / Ctrl + Y', 'Rehacer lo que deshiciste'],
  ['Ctrl + Enter', 'Guardar el detalle de la tarea'],
  ['Esc', 'Cerrar el detalle, un menú o un diálogo'],
  ['?', 'Ver esta ayuda'],
];

function ShortcutsHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      title="Atajos de teclado"
      onClose={onClose}
      size="sm"
      footer={
        <Button variant="primary" onClick={onClose}>
          Listo
        </Button>
      }
    >
      <dl className="project-shortcuts">
        {SHORTCUTS.map(([keys, action]) => (
          <div key={keys} className="project-shortcuts__row">
            <dt>
              <kbd>{keys}</kbd>
            </dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
