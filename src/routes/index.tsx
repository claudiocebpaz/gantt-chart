import { createFileRoute, redirect } from '@tanstack/react-router';

/** `/` lleva a Proyectos (si no hay sesión, el guard de /_authed manda a /login). */
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    redirect({ to: '/projects', replace: true, throw: true });
  },
});
