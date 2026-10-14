import type { ReactNode } from 'react';

export interface PageProps {
  children: ReactNode;
  /**
   * `default`: listados (ancho máximo 1120 px). `narrow`: formularios (720 px).
   * `full`: todo el ancho y alto, sin padding (proyecto con el Gantt).
   */
  width?: 'default' | 'narrow' | 'full';
}

/** Contenedor de una pantalla dentro del shell (padding y ancho máximo de docs/ui-ux.md §2.3). */
export function Page({ children, width = 'default' }: PageProps) {
  return <div className={`app-page app-page--${width}`}>{children}</div>;
}
