import { createRootRouteWithContext, Outlet, useRouter } from '@tanstack/react-router';
import { ErrorScreen, NotFoundScreen } from '@/features/errors';
import type { SessionStore } from '@/store/session';

/** Contexto del router: el store de sesión (los guards lo leen; en tests se inyecta el mismo store con estado fijado). */
export interface RouterContext {
  session: SessionStore;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFoundScreen,
  errorComponent: RootError,
});

function RootError() {
  const router = useRouter();
  return <ErrorScreen onRetry={() => void router.invalidate()} />;
}
