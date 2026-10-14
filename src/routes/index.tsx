import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: HomePage,
});

// Placeholder de la Fase 0. La Fase 3 lo reemplaza.
function HomePage() {
  return <h1>Gantt PM</h1>;
}
