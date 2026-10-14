import { useRouterState } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useSession } from '@/store/session';
import { Header } from './Header';
import { readSidebarCollapsed, writeSidebarCollapsed } from './navigation';
import { NotificationsBridge } from './NotificationsBridge';
import { Sidebar } from './Sidebar';
import './layout.css';

/**
 * Shell de la app autenticada: skip link, header, barra lateral y <main> (docs/ui-ux.md §3).
 * Responsive: sidebar expandido/colapsado en escritorio, riel de íconos en tablet y panel superpuesto en móvil.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const isAdmin = useSession((s) => s.user?.role === 'admin');
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed);
  const [navOpen, setNavOpen] = useState(false);
  const navId = `shell-nav-${useId()}`;
  const mainRef = useRef<HTMLElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const firstPath = useRef(true);

  // Al cambiar de pantalla, el foco va al contenido (lectores de pantalla y teclado empiezan ahí).
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  return (
    <div className={`shell${collapsed ? ' shell--collapsed' : ''}${navOpen ? ' shell--nav-open' : ''}`}>
      <a className="shell-skip" href="#contenido">
        Saltar al contenido
      </a>
      <Header navOpen={navOpen} onToggleNav={() => setNavOpen((o) => !o)} navId={navId} />
      <Sidebar
        id={navId}
        isAdmin={isAdmin}
        collapsed={collapsed}
        onToggleCollapsed={() => {
          setCollapsed((c) => {
            writeSidebarCollapsed(!c);
            return !c;
          });
        }}
        onNavigate={() => setNavOpen(false)}
      />
      {navOpen ? <div className="shell-backdrop" aria-hidden="true" onClick={() => setNavOpen(false)} /> : null}
      <main className="shell-main" id="contenido" ref={mainRef} tabIndex={-1}>
        {children}
      </main>
      <NotificationsBridge />
    </div>
  );
}
