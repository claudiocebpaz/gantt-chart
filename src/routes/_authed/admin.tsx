import { createFileRoute, Outlet } from '@tanstack/react-router';
import { ForbiddenScreen } from '@/features/errors';
import { useSession } from '@/store/session';

/**
 * /admin/*: solo admins. Un miembro que entra por URL ve "Sin acceso" (no un redirect silencioso).
 * Es un guard de UX: lo que protege los datos son las API rules.
 */
export const Route = createFileRoute('/_authed/admin')({
  component: AdminGate,
});

function AdminGate() {
  const isAdmin = useSession((s) => s.user?.role === 'admin');
  return isAdmin ? <Outlet /> : <ForbiddenScreen />;
}
