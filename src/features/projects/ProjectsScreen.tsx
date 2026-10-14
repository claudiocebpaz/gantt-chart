import { Page, PageHeader, useDocumentTitle } from '@/ui';
import { UnderConstruction } from '../placeholder';

/**
 * Proyectos (/projects). PLACEHOLDER: lo implementa la Fase 6 (a) según docs/ui-ux.md §6.5.
 * Datos: acciones del store de la Fase 4. Rol: `useSession((s) => s.user?.role)`.
 */
export function ProjectsScreen() {
  useDocumentTitle('Proyectos');
  return (
    <Page>
      <PageHeader title="Proyectos" description="Los proyectos en los que participás." />
      <UnderConstruction>Acá vas a ver tus proyectos y, si sos admin, crearlos y sumar miembros.</UnderConstruction>
    </Page>
  );
}
