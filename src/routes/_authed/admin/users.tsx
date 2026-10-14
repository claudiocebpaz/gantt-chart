import { createFileRoute } from '@tanstack/react-router';
import { AdminUsersScreen } from '@/features/admin-users';

export const Route = createFileRoute('/_authed/admin/users')({
  component: AdminUsersScreen,
});
