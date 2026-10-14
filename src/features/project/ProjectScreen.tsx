import { Link } from '@tanstack/react-router';
import { Icon, Page, PageHeader, SegmentedControl, useDocumentTitle } from '@/ui';
import { UnderConstruction } from '../placeholder';
import type { ScreenProps } from '../screen';
import type { ProjectSearch, ProjectView, ProjectZoom } from './search';

export interface ProjectScreenProps extends ScreenProps<ProjectSearch> {
  projectId: string;
}

/**
 * Proyecto (/projects/$projectId?view&zoom&task). PLACEHOLDER: lo implementa la Fase 6 (b) según docs/ui-ux.md §6.6,
 * con el Gantt y la lista de la Fase 5. Ya muestra la convención: los segmentados leen y escriben la URL.
 */
export function ProjectScreen({ projectId, search, onSearchChange }: ProjectScreenProps) {
  useDocumentTitle('Proyecto');
  return (
    <Page>
      <PageHeader
        title="Proyecto"
        description={`Id ${projectId}`}
        actions={
          <>
            <SegmentedControl<ProjectView>
              ariaLabel="Vista"
              value={search.view}
              options={[
                { value: 'gantt', label: 'Gantt' },
                { value: 'list', label: 'Lista' },
              ]}
              onChange={(view) => onSearchChange({ view }, { replace: false })}
            />
            {search.view === 'gantt' ? (
              <SegmentedControl<ProjectZoom>
                ariaLabel="Zoom"
                value={search.zoom}
                options={[
                  { value: 'day', label: 'Día' },
                  { value: 'week', label: 'Semana' },
                  { value: 'month', label: 'Mes' },
                ]}
                onChange={(zoom) => onSearchChange({ zoom })}
              />
            ) : null}
            <Link to="/projects/$projectId/history" params={{ projectId }} className="app-link-button app-link-button--ghost">
              <Icon name="history" size={20} />
              Historial
            </Link>
          </>
        }
      />
      <UnderConstruction>
        Acá va el {search.view === 'gantt' ? 'Gantt' : 'listado'} del proyecto
        {search.task ? ` con la tarea ${search.task} seleccionada` : ''}.
      </UnderConstruction>
    </Page>
  );
}
