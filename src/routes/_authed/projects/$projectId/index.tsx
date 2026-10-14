import { createFileRoute } from '@tanstack/react-router';
import { ProjectScreen, projectSearchSchema } from '@/features/project';

export const Route = createFileRoute('/_authed/projects/$projectId/')({
  validateSearch: projectSearchSchema,
  component: ProjectRoute,
});

function ProjectRoute() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ProjectScreen
      projectId={projectId}
      search={search}
      onSearchChange={(patch, options) =>
        void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: options?.replace ?? true })
      }
    />
  );
}
