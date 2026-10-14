import type { IconName } from '@/ui';

export interface NavItem {
  to: '/projects' | '/my-tasks' | '/admin/users';
  label: string;
  icon: IconName;
  adminOnly?: boolean;
}

/** Navegación principal (docs/ui-ux.md §3.2). */
export const MAIN_NAV: NavItem[] = [
  { to: '/projects', label: 'Proyectos', icon: 'folder' },
  { to: '/my-tasks', label: 'Mis tareas', icon: 'check' },
];

export const ADMIN_NAV: NavItem[] = [{ to: '/admin/users', label: 'Usuarios', icon: 'account', adminOnly: true }];

const SIDEBAR_KEY = 'gantt-pm:sidebar';

export function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'expanded');
  } catch {
    // Sin almacenamiento: vale para esta sesión.
  }
}
