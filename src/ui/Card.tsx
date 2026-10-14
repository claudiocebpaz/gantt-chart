import type { ReactNode } from 'react';
import { cx } from './internal/dom';

export interface CardProps {
  children: ReactNode;
  /** `md` 16 px, `lg` 24 px, `none` para listas que llegan al borde. Por defecto `md`. */
  padding?: 'none' | 'md' | 'lg';
  /** Elemento semántico. Por defecto `section`. */
  as?: 'section' | 'div' | 'article';
  /** Nombre accesible de la sección (si no tiene título propio). */
  ariaLabel?: string;
}

/** Superficie con borde y radio grande. */
export function Card({ children, padding = 'md', as = 'section', ariaLabel }: CardProps) {
  const Tag = as;
  return (
    <Tag className={cx('app-card', `app-card--${padding}`)} aria-label={ariaLabel}>
      {children}
    </Tag>
  );
}
