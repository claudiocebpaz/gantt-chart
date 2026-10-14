import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useProjects, type ProjectSummary } from '@/store/projects';
import { useSession } from '@/store/session';
import {
  Button,
  ConfirmAction,
  EmptyState,
  Page,
  PageHeader,
  SegmentedControl,
  Spinner,
  useDocumentTitle,
  useNotify,
} from '@/ui';
import type { ScreenProps } from '../screen';
import { MembersModal } from './MembersModal';
import { ProjectCard, type ProjectAction } from './ProjectCard';
import { ProjectFormModal } from './ProjectFormModal';
import type { ProjectsSearch, ProjectsStatus } from './search';
import './projects.css';

export type ProjectsScreenProps = ScreenProps<ProjectsSearch>;

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'members'; id: string }
  | { kind: 'archive'; id: string };

/**
 * De quién es la lista que quedó en el store. El store sobrevive al cierre de sesión: si entra otra cuenta en la misma
 * pestaña, su primera pintada no tiene que mostrar los proyectos de la anterior.
 */
let listOwner: string | null = null;

/** Carga la lista (con archivados: el filtro es local) y muestra la anterior mientras recarga, si es del mismo usuario. */
function useProjectsList(viewer: string | null) {
  const { items, status, error, load } = useProjects(
    useShallow((s) => ({ items: s.items, status: s.status, error: s.error, load: s.load })),
  );
  const [owner, setOwner] = useState(listOwner);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void load({ includeArchived: true }).then(() => {
      if (current && useProjects.getState().status === 'ready') {
        listOwner = viewer;
        setOwner(viewer);
      }
    });
    return () => {
      current = false;
    };
  }, [load, viewer, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const fresh = viewer !== null && owner === viewer;
  const phase: 'loading' | 'error' | 'ready' =
    status === 'error' ? 'error' : fresh && (status === 'ready' || items.length > 0) ? 'ready' : 'loading';
  return { items: fresh ? items : [], phase, error, reload };
}

/** Proyectos (docs/ui-ux.md §6.5). */
export function ProjectsScreen({ search, onSearchChange }: ProjectsScreenProps) {
  const status: ProjectsStatus = search.status ?? 'active';
  useDocumentTitle(status === 'archived' ? 'Proyectos archivados' : 'Proyectos');
  const viewer = useSession((s) => s.user);
  const viewerId = viewer?.id ?? null;
  const isAdmin = viewer?.role === 'admin';
  const setArchived = useProjects((s) => s.setArchived);
  const navigate = useNavigate();
  const notify = useNotify();
  const { items, phase, error, reload } = useProjectsList(viewerId);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const active = items.filter((p) => !p.archived);
  const archived = items.filter((p) => p.archived);
  const visible = status === 'archived' ? archived : active;
  const showFilter = phase === 'ready' && (archived.length > 0 || status === 'archived');
  const target = dialog && dialog.kind !== 'create' ? items.find((p) => p.id === dialog.id) : undefined;

  const setStatus = (next: ProjectsStatus) =>
    onSearchChange({ status: next === 'archived' ? next : undefined }, { replace: true });

  const onAction = async (action: ProjectAction, project: ProjectSummary) => {
    if (action === 'unarchive') {
      const result = await setArchived(project.id, false);
      if (result.ok) notify.success(`«${project.name}» volvió a Activos.`);
      else notify.error(result.error);
      return;
    }
    setDialog({ kind: action, id: project.id });
  };

  const newProject = isAdmin ? (
    <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: 'create' })}>
      Nuevo proyecto
    </Button>
  ) : null;

  return (
    <Page>
      <PageHeader
        title="Proyectos"
        description={isAdmin ? 'Todos los proyectos del equipo.' : 'Los proyectos en los que participás.'}
        actions={newProject}
      />

      {showFilter ? (
        <div className="projects-toolbar">
          <SegmentedControl<ProjectsStatus>
            ariaLabel="Mostrar"
            value={status}
            options={[
              { value: 'active', label: `Activos (${active.length})` },
              { value: 'archived', label: `Archivados (${archived.length})` },
            ]}
            onChange={setStatus}
          />
        </div>
      ) : null}

      {phase === 'error' ? (
        <EmptyState
          tone="danger"
          icon="alert"
          title="No pudimos cargar los proyectos"
          description={error ?? 'Algo salió mal. Probá de nuevo en un rato.'}
          actions={
            <Button variant="primary" icon="refresh" onClick={reload}>
              Reintentar
            </Button>
          }
        />
      ) : phase === 'loading' ? (
        <Spinner size="lg" centered showLabel delay={300} label="Cargando proyectos…" />
      ) : items.length === 0 ? (
        isAdmin ? (
          <EmptyState
            icon="folder"
            title="Todavía no hay proyectos"
            description="Creá el primero y sumá a tu equipo."
            actions={newProject}
          />
        ) : (
          <EmptyState
            icon="folder"
            title="Todavía no estás en ningún proyecto"
            description="Cuando un administrador te sume a uno, aparece acá."
          />
        )
      ) : visible.length === 0 ? (
        status === 'archived' ? (
          <EmptyState
            icon="folder"
            title="No hay proyectos archivados"
            description="Cuando se archiva un proyecto, aparece acá."
            actions={<Button onClick={() => setStatus('active')}>Ver activos</Button>}
          />
        ) : (
          <EmptyState
            icon="folder"
            title="No hay proyectos activos"
            description={
              isAdmin
                ? 'Creá uno nuevo o desarchivá alguno de los archivados.'
                : 'Tus proyectos están archivados: los podés ver en Archivados.'
            }
            actions={
              <>
                {newProject}
                <Button onClick={() => setStatus('archived')}>Ver archivados</Button>
              </>
            }
          />
        )
      ) : (
        <ul className="projects-grid" aria-label={status === 'archived' ? 'Proyectos archivados' : 'Proyectos activos'}>
          {visible.map((project) => (
            <li key={project.id} className="projects-grid__item">
              <ProjectCard project={project} onAction={isAdmin ? (a, p) => void onAction(a, p) : undefined} />
            </li>
          ))}
        </ul>
      )}

      {isAdmin && viewerId && dialog?.kind === 'create' ? (
        <ProjectFormModal
          project={null}
          viewerId={viewerId}
          onClose={() => setDialog(null)}
          onCreated={(project) => {
            setDialog(null);
            void navigate({ to: '/projects/$projectId', params: { projectId: project.id } });
          }}
        />
      ) : null}
      {isAdmin && viewerId && dialog?.kind === 'edit' && target ? (
        <ProjectFormModal
          key={target.id}
          project={target}
          viewerId={viewerId}
          onClose={() => setDialog(null)}
          onCreated={() => {}}
        />
      ) : null}
      {isAdmin && dialog?.kind === 'members' && target ? (
        <MembersModal key={target.id} project={target} onClose={() => setDialog(null)} />
      ) : null}
      {isAdmin && dialog?.kind === 'archive' && target ? (
        <ConfirmAction
          key={target.id}
          open
          title={`¿Archivar «${target.name}»?`}
          message="Deja de aparecer en la lista de activos. Las tareas y el historial se conservan y lo podés desarchivar cuando quieras."
          confirmLabel="Archivar"
          confirmingLabel="Archivando…"
          onConfirm={async () => {
            const result = await setArchived(target.id, true);
            if (!result.ok) throw new Error(result.error);
            setDialog(null);
            notify.success(`«${target.name}» quedó archivado.`);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </Page>
  );
}
