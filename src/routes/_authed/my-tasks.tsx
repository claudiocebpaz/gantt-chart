import { createFileRoute } from '@tanstack/react-router';
import { MyTasksScreen, myTasksSearchSchema } from '@/features/my-tasks';

export const Route = createFileRoute('/_authed/my-tasks')({
  validateSearch: myTasksSearchSchema,
  component: MyTasksRoute,
});

function MyTasksRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <MyTasksScreen
      search={search}
      onSearchChange={(patch, options) =>
        void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: options?.replace ?? true })
      }
    />
  );
}
