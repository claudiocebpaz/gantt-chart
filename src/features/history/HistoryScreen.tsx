import { Link } from '@tanstack/react-router';
import { Page, PageHeader, useDocumentTitle } from '@/ui';
import { UnderConstruction } from '../placeholder';
import type { ScreenProps } from '../screen';
import type { HistorySearch } from './search';

export interface HistoryScreenProps extends ScreenProps<HistorySearch> {
  projectId: string;
}

/**
 * Historial (/projects/$projectId/history?user). PLACEHOLDER: lo implementa la Fase 6 (c) según docs/ui-ux.md §6.8
 * con `HistoryTimeline` y `ConfirmAction`.
 */
export function HistoryScreen({ projectId, search }: HistoryScreenProps) {
  useDocumentTitle('Historial');
  return (
    <Page>
      <PageHeader
        eyebrow={
          <Link to="/projects/$projectId" params={{ projectId }}>
            ‹ Volver al proyecto
          </Link>
        }
        title="Historial"
        description="Cada cambio en las tareas queda registrado acá y se puede revertir."
      />
      <UnderConstruction>
        Acá va la línea de tiempo de cambios{search.user ? ' filtrada por persona' : ''}.
      </UnderConstruction>
    </Page>
  );
}
