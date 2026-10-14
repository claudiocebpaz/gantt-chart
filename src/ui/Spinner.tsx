import { useEffect, useState } from 'react';
import { cx } from './internal/dom';

export interface SpinnerProps {
  /** sm 16 px, md 20 px, lg 32 px. Por defecto md. */
  size?: 'sm' | 'md' | 'lg';
  /** Texto para lectores de pantalla y, con `showLabel`, visible al lado. Por defecto "Cargando…". */
  label?: string;
  showLabel?: boolean;
  /** Milisegundos antes de aparecer, para no parpadear en cargas rápidas (docs/ui-ux.md §4.4). */
  delay?: number;
  /** Dentro de un botón que ya anuncia `aria-busy`: no repite el anuncio. */
  decorative?: boolean;
  /** Centrado en el espacio disponible, con padding. */
  centered?: boolean;
}

export function Spinner({
  size = 'md',
  label = 'Cargando…',
  showLabel = false,
  delay = 0,
  decorative = false,
  centered = false,
}: SpinnerProps) {
  const [visible, setVisible] = useState(delay <= 0);

  useEffect(() => {
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setVisible(true), delay);
    return () => window.clearTimeout(timer);
  }, [delay]);

  if (!visible) return null;

  const ring = <span className={cx('app-spinner', `app-spinner--${size}`)} aria-hidden="true" />;

  if (decorative) return ring;

  return (
    <span className={cx('app-spinner-wrap', centered && 'app-spinner-wrap--centered')} role="status">
      {ring}
      <span className={showLabel ? 'app-spinner-label' : 'app-visually-hidden'}>{label}</span>
    </span>
  );
}
