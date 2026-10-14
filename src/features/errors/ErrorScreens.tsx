import { Link } from '@tanstack/react-router';
import { Button, EmptyState, Page, useDocumentTitle } from '@/ui';

/** 404 dentro o fuera del shell. */
export function NotFoundScreen() {
  useDocumentTitle('Página no encontrada');
  return (
    <Page>
      <EmptyState
        icon="search"
        headingLevel={1}
        title="No encontramos esta página"
        description="Puede que el link esté mal escrito o que la página ya no exista."
        actions={
          <Link to="/projects" className="app-link-button">
            Ir a proyectos
          </Link>
        }
      />
    </Page>
  );
}

/** Sin permiso para una sección (por ejemplo un miembro que entra a /admin por URL). */
export function ForbiddenScreen() {
  useDocumentTitle('Sin acceso');
  return (
    <Page>
      <EmptyState
        icon="alert"
        headingLevel={1}
        title="No tenés acceso a esta sección"
        description="Si creés que deberías tenerlo, hablá con un administrador."
        actions={
          <Link to="/projects" className="app-link-button">
            Ir a proyectos
          </Link>
        }
      />
    </Page>
  );
}

export interface ErrorScreenProps {
  /** Reintentar (vuelve a cargar la ruta). */
  onRetry?: () => void;
}

/** Error inesperado al cargar una pantalla. */
export function ErrorScreen({ onRetry }: ErrorScreenProps) {
  useDocumentTitle('Algo salió mal');
  return (
    <Page>
      <EmptyState
        icon="alert"
        tone="danger"
        headingLevel={1}
        title="Algo salió mal"
        description="No pudimos mostrar esta pantalla. Probá de nuevo en un rato."
        actions={
          onRetry ? (
            <Button variant="primary" icon="refresh" onClick={onRetry}>
              Reintentar
            </Button>
          ) : null
        }
      />
    </Page>
  );
}
