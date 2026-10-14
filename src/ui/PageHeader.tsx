import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** Título de la pantalla (único h1). */
  title: ReactNode;
  description?: ReactNode;
  /** Botones a la derecha (en móvil bajan debajo del título). */
  actions?: ReactNode;
  /** Arriba del título: breadcrumb o link de vuelta ("‹ Lanzamiento web"). */
  eyebrow?: ReactNode;
}

export function PageHeader({ title, description, actions, eyebrow }: PageHeaderProps) {
  return (
    <header className="app-page-header">
      <div className="app-page-header__text">
        {eyebrow ? <div className="app-page-header__eyebrow">{eyebrow}</div> : null}
        <h1 className="app-page-header__title">{title}</h1>
        {description ? <p className="app-page-header__description">{description}</p> : null}
      </div>
      {actions ? <div className="app-page-header__actions">{actions}</div> : null}
    </header>
  );
}
