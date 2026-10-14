import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { cx } from './internal/dom';

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: IconName;
  /** Botones o links (la acción principal primero). */
  actions?: ReactNode;
  /** `danger` para errores de carga. */
  tone?: 'neutral' | 'danger';
  /** Nivel del título. h1 cuando ocupa la pantalla entera (404, sin permiso). Por defecto h2. */
  headingLevel?: 1 | 2 | 3;
  /** Menos padding, para usar dentro de tarjetas. */
  compact?: boolean;
}

/** Estado vacío, de error, sin permiso o no encontrado (docs/ui-ux.md §4.4). */
export function EmptyState({
  title,
  description,
  icon = 'info',
  actions,
  tone = 'neutral',
  headingLevel = 2,
  compact = false,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className={cx('app-empty', `app-empty--${tone}`, compact && 'app-empty--compact')}>
      <span className="app-empty__icon">
        <Icon name={icon} size={24} />
      </span>
      <Heading className="app-empty__title">{title}</Heading>
      {description ? <div className="app-empty__description">{description}</div> : null}
      {actions ? <div className="app-empty__actions">{actions}</div> : null}
    </div>
  );
}
