import { createFileRoute } from '@tanstack/react-router';
import { ProjectsScreen, projectsSearchSchema } from '@/features/projects';

export const Route = createFileRoute('/_authed/projects/')({
  validateSearch: projectsSearchSchema,
  component: ProjectsRoute,
});

function ProjectsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ProjectsScreen
      search={search}
      onSearchChange={(patch, options) =>
        void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: options?.replace ?? true })
      }
    />
  );
}
