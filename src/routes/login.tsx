import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { LoginScreen, loginSearchSchema } from '@/features/auth';

export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  beforeLoad: async ({ context, search }) => {
    await context.session.getState().init();
    // Con sesión, /login no tiene sentido: va a `redirect` (saneado) o a Proyectos.
    if (context.session.getState().user) {
      redirect({ href: search.redirect ?? '/projects', replace: true, throw: true });
    }
  },
  component: LoginRoute,
});

function LoginRoute() {
  const search = Route.useSearch();
  const router = useRouter();
  // Tras el login, invalidar vuelve a correr el beforeLoad de arriba, que redirige.
  return <LoginScreen search={search} onAuthenticated={() => void router.invalidate()} />;
}
