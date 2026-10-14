import { createFileRoute } from '@tanstack/react-router';
import { HistoryScreen, historySearchSchema } from '@/features/history';

export const Route = createFileRoute('/_authed/projects/$projectId/history')({
  validateSearch: historySearchSchema,
  component: HistoryRoute,
});

function HistoryRoute() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <HistoryScreen
      projectId={projectId}
      search={search}
      onSearchChange={(patch, options) =>
        void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: options?.replace ?? true })
      }
    />
  );
}
