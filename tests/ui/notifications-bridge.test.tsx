import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { NotificationsBridge } from '@/layout/NotificationsBridge';
import { createAppRouter } from '@/router';
import { pushNotification, useNotifications } from '@/store/notifications';
import { useProjects } from '@/store/projects';
import { useSession, type SessionUser } from '@/store/session';
import { AppProviders } from '@/ui';

// Puente entre la cola de avisos del store (lo que empuja el sync engine) y los toasts de /src/ui.

const JUAN: SessionUser = { id: 'u2', name: 'Juan Gómez', email: 'juan@empresa.com', role: 'member', avatarUrl: null, avatarSmallUrl: null };
const initialSession = useSession.getInitialState();
const initialProjects = useProjects.getInitialState();

function renderBridge() {
  return render(
    <StrictMode>
      <AppProviders forceTheme="light">
        <NotificationsBridge />
      </AppProviders>
    </StrictMode>,
  );
}

afterEach(() => {
  cleanup();
  useNotifications.getState().clear();
});

describe('NotificationsBridge', () => {
  it('muestra cada aviso como toast de su tipo y lo saca de la cola', async () => {
    renderBridge();
    act(() => {
      pushNotification({ kind: 'warning', text: 'Otra persona cambió esta tarea recién. Actualizamos la vista con su versión.' });
      pushNotification({ kind: 'error', text: 'No pudimos guardar. Revisá tu conexión.' });
    });
    const warning = await screen.findByText(/Otra persona cambió esta tarea recién/);
    expect(warning.closest('[role="status"]')).not.toBeNull();
    expect(warning.closest('.wx-warning')).not.toBeNull();
    expect(screen.getByText('No pudimos guardar. Revisá tu conexión.').closest('.wx-danger')).not.toBeNull();
    await waitFor(() => expect(useNotifications.getState().items).toEqual([]));
  });

  it('lo que llegó antes de montarse se muestra al montar', async () => {
    pushNotification({ kind: 'info', text: 'Ana revirtió un cambio.' });
    renderBridge();
    expect(await screen.findByText('Ana revirtió un cambio.')).toBeTruthy();
    await waitFor(() => expect(useNotifications.getState().items).toEqual([]));
  });

  it('está montado en el shell de la app', async () => {
    useSession.setState({ status: 'authenticated', user: JUAN, init: () => Promise.resolve() });
    // Sin red: la pantalla de Proyectos carga de un store vacío que no termina.
    useProjects.setState({ load: () => new Promise(() => {}) });
    await page.viewport(1280, 800);
    try {
      render(
        <AppProviders forceTheme="light">
          <RouterProvider router={createAppRouter({ history: createMemoryHistory({ initialEntries: ['/projects'] }) })} />
        </AppProviders>,
      );
      await screen.findByRole('navigation', { name: 'Navegación principal' });
      act(() => {
        pushNotification({ kind: 'error', text: 'Esa dependencia crearía un ciclo.' });
      });
      expect(await screen.findByText('Esa dependencia crearía un ciclo.')).toBeTruthy();
    } finally {
      cleanup();
      useSession.setState(initialSession, true);
      useProjects.setState(initialProjects, true);
    }
  });

  it('no repite un aviso (StrictMode, nuevos avisos o volver a montar)', async () => {
    const { unmount } = renderBridge();
    act(() => {
      pushNotification({ kind: 'success', text: 'Cambio revertido.' });
    });
    await screen.findByText('Cambio revertido.');
    act(() => {
      pushNotification({ kind: 'success', text: 'Cambios guardados.' });
    });
    await screen.findByText('Cambios guardados.');
    expect(screen.getAllByText('Cambio revertido.')).toHaveLength(1);
    unmount();
    renderBridge();
    // Lo ya mostrado salió de la cola: un shell nuevo (por ejemplo al cambiar de tema) no lo repite.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText('Cambio revertido.')).toBeNull();
  });
});
