import { Link } from '@tanstack/react-router';
import type { ProjectInfo, UserSummary } from '@core/sync';
import { AvatarGroup, Icon, SegmentedControl, Spinner, Tag } from '@/ui';
import type { ProjectView, ProjectZoom } from './search';

const VIEW_OPTIONS: { value: ProjectView; label: string }[] = [
  { value: 'gantt', label: 'Gantt' },
  { value: 'list', label: 'Lista' },
];

const ZOOM_OPTIONS: { value: ProjectZoom; label: string }[] = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
];

export interface ProjectHeaderProps {
  projectId: string;
  project: ProjectInfo | null;
  members: UserSummary[];
  view: ProjectView;
  zoom: ProjectZoom;
  saving: boolean;
  onViewChange: (view: ProjectView) => void;
  onZoomChange: (zoom: ProjectZoom) => void;
}

/**
 * Cabecera del proyecto (docs/ui-ux.md §6.6): nombre (+ descripción en ≥ 1024 px), miembros, Gantt / Lista, zoom (solo
 * en Gantt), "Guardando…" y el link al Historial. En < 768 px los segmentados pasan a una segunda fila.
 */
export function ProjectHeader({
  projectId,
  project,
  members,
  view,
  zoom,
  saving,
  onViewChange,
  onZoomChange,
}: ProjectHeaderProps) {
  return (
    <header className="project-header">
      <div className="project-header__title">
        {project ? (
          <h1 className="project-header__name" title={project.name}>
            {project.name}
          </h1>
        ) : (
          <h1 className="project-header__name project-header__name--loading">
            <span className="app-visually-hidden">Proyecto</span>
            <span className="project-skeleton" aria-hidden="true" />
          </h1>
        )}
        {project?.archived ? <Tag tone="warning">Archivado</Tag> : null}
        {project?.description ? <p className="project-header__description">{project.description}</p> : null}
        <AvatarGroup users={members} size={28} />
        <span className="project-header__saving" role="status">
          {saving ? (
            <>
              <Spinner size="sm" decorative />
              Guardando…
            </>
          ) : null}
        </span>
      </div>
      <div className="project-header__controls">
        <SegmentedControl<ProjectView> ariaLabel="Vista" size="sm" value={view} options={VIEW_OPTIONS} onChange={onViewChange} />
        {view === 'gantt' ? (
          <SegmentedControl<ProjectZoom> ariaLabel="Zoom" size="sm" value={zoom} options={ZOOM_OPTIONS} onChange={onZoomChange} />
        ) : null}
        <Link
          to="/projects/$projectId/history"
          params={{ projectId }}
          className="app-link-button app-link-button--ghost project-header__history"
          aria-label="Historial"
          title="Historial"
        >
          <Icon name="history" size={20} />
          <span className="project-header__history-label">Historial</span>
        </Link>
      </div>
    </header>
  );
}
