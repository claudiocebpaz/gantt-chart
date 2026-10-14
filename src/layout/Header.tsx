import { Link, useNavigate } from '@tanstack/react-router';
import { useSession } from '@/store/session';
import { AppLogo, Avatar, Icon, IconButton, Menu, useThemePreference, type MenuEntry, type ThemePreference } from '@/ui';

export interface HeaderProps {
  /** Abre/cierra la navegación en móvil. */
  navOpen: boolean;
  onToggleNav: () => void;
  navId: string;
}

const THEME_ITEMS: { id: `theme-${ThemePreference}`; label: string; value: ThemePreference }[] = [
  { id: 'theme-system', label: 'Tema del sistema', value: 'system' },
  { id: 'theme-light', label: 'Tema claro', value: 'light' },
  { id: 'theme-dark', label: 'Tema oscuro', value: 'dark' },
];

/** Header de la app: logo, botón de tema y menú del usuario (docs/ui-ux.md §3.1). */
export function Header({ navOpen, onToggleNav, navId }: HeaderProps) {
  const user = useSession((s) => s.user);
  const logout = useSession((s) => s.logout);
  const navigate = useNavigate();
  const { preference, resolved, setPreference } = useThemePreference();

  const items: MenuEntry[] = [
    ...(user ? [{ type: 'label' as const, label: user.name, hint: user.email }, { type: 'separator' as const }] : []),
    { id: 'profile', label: 'Mi perfil', icon: 'account' },
    { type: 'separator' },
    ...THEME_ITEMS.map((t) => ({ id: t.id, label: t.label, checked: preference === t.value })),
    { type: 'separator' },
    { id: 'logout', label: 'Cerrar sesión' },
  ];

  function onSelect(id: string) {
    if (id === 'profile') {
      void navigate({ to: '/profile' });
      return;
    }
    if (id === 'logout') {
      // El layout autenticado ve la sesión cerrada, invalida el router y el guard manda a /login.
      logout();
      return;
    }
    const theme = THEME_ITEMS.find((t) => t.id === id);
    if (theme) setPreference(theme.value);
  }

  return (
    <header className="shell-header">
      <div className="shell-header__start">
        <span className="shell-header__nav-toggle">
          <IconButton
            icon="menu"
            label={navOpen ? 'Cerrar navegación' : 'Abrir navegación'}
            onClick={onToggleNav}
            trigger={{ 'aria-expanded': navOpen, 'aria-controls': navId }}
          />
        </span>
        <Link to="/projects" className="shell-header__brand" aria-label="Gantt PM, ir a proyectos">
          <AppLogo />
        </Link>
      </div>
      <div className="shell-header__end">
        <IconButton
          icon={resolved === 'dark' ? 'sun' : 'moon'}
          label={resolved === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'}
          onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
        />
        {user ? (
          <Menu
            label="Cuenta"
            align="end"
            items={items}
            onSelect={onSelect}
            renderTrigger={(props) => (
              <button {...props} className="shell-user" aria-label={`Cuenta de ${user.name}`}>
                <Avatar user={{ id: user.id, name: user.name, avatarUrl: user.avatarSmallUrl }} size={28} decorative />
                <span className="shell-user__name">{user.name}</span>
                <Icon name="angle-down" size={16} />
              </button>
            )}
          />
        ) : null}
      </div>
    </header>
  );
}
