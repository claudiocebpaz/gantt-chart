import { createFileRoute } from '@tanstack/react-router';
import { ResetPasswordScreen, resetPasswordSearchSchema } from '@/features/auth';

/** Link del mail de reset (también es la invitación de un usuario nuevo): `{APP_URL}/reset-password?token=…`. */
export const Route = createFileRoute('/reset-password')({
  validateSearch: resetPasswordSearchSchema,
  component: ResetPasswordRoute,
});

function ResetPasswordRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ResetPasswordScreen
      search={search}
      onPasswordChanged={() => void navigate({ to: '/login', search: { reset: 'ok' }, replace: true })}
    />
  );
}
