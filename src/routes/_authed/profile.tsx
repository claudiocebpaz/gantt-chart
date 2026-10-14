import { createFileRoute } from '@tanstack/react-router';
import { ProfileScreen } from '@/features/profile';

export const Route = createFileRoute('/_authed/profile')({
  component: ProfileScreen,
});
