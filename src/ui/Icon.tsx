/**
 * Íconos por nombre semántico. Las pantallas nunca usan clases `wxi-*`: piden un nombre de esta lista.
 * La mayoría sale de la fuente wxi de SVAR (vendoreada en assets/wxi); unos pocos son SVG propios.
 */
import type { ReactElement } from 'react';
import { cx } from './internal/dom';

const WXI = {
  account: 'wxi-account',
  alert: 'wxi-alert',
  'angle-down': 'wxi-angle-down',
  'angle-left': 'wxi-angle-left',
  'angle-right': 'wxi-angle-right',
  'angle-up': 'wxi-angle-up',
  'arrow-left': 'wxi-arrow-left',
  'arrow-right': 'wxi-arrow-right',
  calendar: 'wxi-calendar',
  camera: 'wxi-camera',
  check: 'wxi-check',
  clock: 'wxi-clock',
  close: 'wxi-close',
  collapse: 'wxi-collapse',
  delete: 'wxi-delete-outline',
  'dots-h': 'wxi-dots-h',
  'dots-v': 'wxi-dots-v',
  download: 'wxi-download',
  drag: 'wxi-drag',
  edit: 'wxi-edit-outline',
  empty: 'wxi-empty',
  expand: 'wxi-expand',
  external: 'wxi-external',
  eye: 'wxi-eye',
  filter: 'wxi-filter-outline',
  flag: 'wxi-flag',
  folder: 'wxi-folder',
  indent: 'wxi-indent',
  info: 'wxi-information-outline',
  link: 'wxi-link',
  menu: 'wxi-menu',
  'menu-left': 'wxi-menu-left',
  plus: 'wxi-plus',
  redo: 'wxi-redo',
  refresh: 'wxi-refresh',
  search: 'wxi-search',
  subtask: 'wxi-subtask',
  undo: 'wxi-undo',
  unindent: 'wxi-unindent',
  upload: 'wxi-upload',
  'view-columns': 'wxi-view-column',
  'view-list': 'wxi-view-sequential',
  warning: 'wxi-warning',
} as const;

const SVG = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  logout: (
    <>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 8l-4 4 4 4M6 12h10" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3.5 6.5 12 13l8.5-6.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>
  ),
  'sidebar-collapse': (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15.5 10l-2 2 2 2" />
    </>
  ),
  'sidebar-expand': (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M13.5 10l2 2-2 2" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3 4v4.5h4.5M12 7.5V12l3 2" />
    </>
  ),
  gantt: (
    <>
      <path d="M4 6h9M8 12h10M6 18h7" />
    </>
  ),
} as const satisfies Record<string, ReactElement>;

export type IconName = keyof typeof WXI | keyof typeof SVG;

export const ICON_NAMES = [...Object.keys(WXI), ...Object.keys(SVG)] as IconName[];

/** Clase wxi de un ícono, para pasársela a componentes de SVAR (uso interno de /src/ui). */
export function wxiClass(name: IconName | undefined): string {
  if (!name) return '';
  return name in WXI ? WXI[name as keyof typeof WXI] : '';
}

export interface IconProps {
  name: IconName;
  /** 16 (en texto) o 20 (en controles). Por defecto 20. */
  size?: 16 | 20 | 24;
  /** Si el ícono transmite información por sí solo. Si no, es decorativo y queda oculto para lectores. */
  label?: string;
}

export function Icon({ name, size = 20, label }: IconProps) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  if (name in SVG) {
    return (
      <svg
        className="app-icon app-icon--svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        {...a11y}
      >
        {SVG[name as keyof typeof SVG]}
      </svg>
    );
  }
  return (
    <i
      className={cx(WXI[name as keyof typeof WXI], 'app-icon')}
      style={{ fontSize: size, width: size, height: size }}
      {...a11y}
    />
  );
}
