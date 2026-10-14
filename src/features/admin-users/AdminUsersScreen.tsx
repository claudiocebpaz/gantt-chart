import { Page, PageHeader, useDocumentTitle } from '@/ui';
import { UnderConstruction } from '../placeholder';

/**
 * Usuarios (/admin/users, solo admin). PLACEHOLDER: lo implementa la Fase 6 (a) según docs/ui-ux.md §6.10.
 * La ruta ya muestra "Sin acceso" a quien no es admin.
 */
export function AdminUsersScreen() {
  useDocumentTitle('Usuarios');
  return (
    <Page>
      <PageHeader title="Usuarios" description="Quién puede entrar a Gantt PM y con qué rol." />
      <UnderConstruction>Acá vas a dar de alta usuarios, cambiar roles y desactivar cuentas.</UnderConstruction>
    </Page>
  );
}
