import { createRouter, type RouterHistory } from '@tanstack/react-router';
import { createElement } from 'react';
import { useSession, type SessionStore } from '@/store/session';
import { Spinner } from '@/ui';
import { routeTree } from './routeTree.gen';

export interface AppRouterOptions {
  /** Historia propia (tests: createMemoryHistory). */
  history?: RouterHistory;
  /** Store de sesión (por defecto el de la app). */
  session?: SessionStore;
}

export function createAppRouter({ history, session = useSession }: AppRouterOptions = {}) {
  return createRouter({
    routeTree,
    history,
    context: { session },
    defaultPreload: 'intent',
    scrollRestoration: true,
    // Mientras se verifica la sesión al arrancar (authRefresh) o carga una ruta lenta.
    defaultPendingMs: 300,
    defaultPendingComponent: () => createElement(Spinner, { size: 'lg', centered: true, label: 'Cargando…' }),
  });
}

export const router = createAppRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
