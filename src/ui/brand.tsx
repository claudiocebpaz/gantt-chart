import { useEffect } from 'react';

/** Nombre de la app en la interfaz (el de los mails sale de APP_NAME en PocketBase). */
export const APP_NAME = 'Gantt PM';

export interface AppLogoProps {
  /** Muestra el nombre al lado del isotipo. Por defecto true. */
  withName?: boolean;
  size?: 'md' | 'lg';
}

/** Isotipo (tres barras de Gantt) + nombre. */
export function AppLogo({ withName = true, size = 'md' }: AppLogoProps) {
  const px = size === 'lg' ? 36 : 28;
  return (
    <span className={`app-logo app-logo--${size}`}>
      <svg className="app-logo__mark" width={px} height={px} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <rect width="32" height="32" rx="8" className="app-logo__bg" />
        <rect x="7" y="8.5" width="12" height="4" rx="2" className="app-logo__bar" />
        <rect x="11" y="14" width="14" height="4" rx="2" className="app-logo__bar app-logo__bar--strong" />
        <rect x="9" y="19.5" width="9" height="4" rx="2" className="app-logo__bar" />
      </svg>
      {withName ? <span className="app-logo__name">{APP_NAME}</span> : <span className="app-visually-hidden">{APP_NAME}</span>}
    </span>
  );
}

/** Título del documento: "<pantalla> · Gantt PM" (docs/ui-ux.md §3.2). */
export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
