import { Link } from '@tanstack/react-router';
import { Icon, IconButton } from '@/ui';
import { ADMIN_NAV, MAIN_NAV, type NavItem } from './navigation';

export interface SidebarProps {
  isAdmin: boolean;
  /** Colapsado a íconos (escritorio). */
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Al elegir un destino (cierra el panel en móvil). */
  onNavigate: () => void;
  id: string;
}

function NavLink({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate: () => void }) {
  return (
    <li>
      <Link
        to={item.to}
        className="shell-nav__link"
        activeOptions={{ includeSearch: false }}
        activeProps={{ 'aria-current': 'page' }}
        title={collapsed ? item.label : undefined}
        onClick={onNavigate}
      >
        <Icon name={item.icon} size={20} />
        <span className="shell-nav__label">{item.label}</span>
      </Link>
    </li>
  );
}

/** Barra lateral (docs/ui-ux.md §3.1). */
export function Sidebar({ isAdmin, collapsed, onToggleCollapsed, onNavigate, id }: SidebarProps) {
  return (
    <aside className="shell-sidebar" id={id}>
      <nav className="shell-nav" aria-label="Navegación principal">
        <ul className="shell-nav__list">
          {MAIN_NAV.map((item) => (
            <NavLink key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </ul>
        {isAdmin ? (
          <div className="shell-nav__group">
            <p className="shell-nav__group-label" id={`${id}-admin`}>
              Administración
            </p>
            <ul className="shell-nav__list" aria-labelledby={`${id}-admin`}>
              {ADMIN_NAV.map((item) => (
                <NavLink key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
              ))}
            </ul>
          </div>
        ) : null}
      </nav>
      <div className="shell-sidebar__footer">
        <IconButton
          icon={collapsed ? 'sidebar-expand' : 'sidebar-collapse'}
          label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          onClick={onToggleCollapsed}
        />
      </div>
    </aside>
  );
}
