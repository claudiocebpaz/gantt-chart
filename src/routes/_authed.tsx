import { createFileRoute, Outlet, redirect, useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { AppShell } from '@/layout';
import { useSession } from '@/store/session';

/**
 * Layout sin path de todo lo que requiere sesión. Guard: sin usuario → /login?redirect=<url actual>.
 * La seguridad real la dan las API rules de PocketBase; esto es UX.
 */
export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ context, location }) => {
    await context.session.getState().init();
    if (!context.session.getState().user) {
      redirect({ to: '/login', search: { redirect: location.href }, replace: true, throw: true });
    }
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const status = useSession((s) => s.status);
  const router = useRouter();

  // Logout, sesión vencida o cerrada en otra pestaña: se re-evalúa el guard, que manda a /login.
  useEffect(() => {
    if (status === 'anonymous') void router.invalidate();
  }, [status, router]);

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
