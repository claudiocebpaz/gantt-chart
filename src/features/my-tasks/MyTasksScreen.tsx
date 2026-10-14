import { Page, PageHeader, SegmentedControl, useDocumentTitle } from '@/ui';
import { UnderConstruction } from '../placeholder';
import type { ScreenProps } from '../screen';
import type { MyTasksSearch, MyTasksStatus } from './search';

export type MyTasksScreenProps = ScreenProps<MyTasksSearch>;

/**
 * Mis tareas (/my-tasks?status&project). PLACEHOLDER: lo implementa la Fase 6 (c) según docs/ui-ux.md §6.9.
 * El filtro de estado ya lee y escribe la URL.
 */
export function MyTasksScreen({ search, onSearchChange }: MyTasksScreenProps) {
  useDocumentTitle('Mis tareas');
  return (
    <Page>
      <PageHeader
        title="Mis tareas"
        description="Las tareas que tenés asignadas en todos tus proyectos."
        actions={
          <SegmentedControl<MyTasksStatus>
            ariaLabel="Estado"
            value={search.status}
            options={[
              { value: 'open', label: 'Abiertas' },
              { value: 'done', label: 'Completadas' },
              { value: 'all', label: 'Todas' },
            ]}
            onChange={(status) => onSearchChange({ status })}
          />
        }
      />
      <UnderConstruction>Acá van tus tareas, agrupadas por proyecto.</UnderConstruction>
    </Page>
  );
}
