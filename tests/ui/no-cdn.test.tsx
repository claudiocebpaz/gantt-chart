import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar, Button, DateInput, Icon, Menu, Modal, Select, Toolbar } from '@/ui';
import { frames, renderUi } from './render';

// AGENTS §12: nada se descarga en runtime. SVAR pide fuentes e íconos a cdn.svar.dev salvo que se usen los temas con
// fonts={false}, se sobrescriba --wx-font-family y se vendoree la fuente wxi. Este test lo comprueba en Chromium real.
describe('sin pedidos a cdn.svar.dev', () => {
  it('renderiza controles, popups e íconos sin pedir nada al CDN y con las fuentes locales cargadas', async () => {
    renderUi(
      <div>
        <Button icon="plus">Nueva tarea</Button>
        <Icon name="calendar" />
        <Avatar user={{ id: 'u1', name: 'Ana Pérez' }} />
        <Select value="a" onChange={() => {}} options={[{ value: 'a', label: 'Opción A' }]} ariaLabel="Select" />
        <DateInput value="2026-10-14" onChange={() => {}} ariaLabel="Fecha" />
        <Toolbar ariaLabel="Acciones" items={[{ id: 'add', label: 'Agregar', icon: 'plus', onClick: () => {} }]} />
        <Menu label="Opciones" items={[{ id: 'edit', label: 'Editar', icon: 'edit' }]} onSelect={() => {}} />
        <Modal open title="Modal de prueba" onClose={() => {}}>
          <p>Contenido</p>
        </Modal>
      </div>,
    );

    // Abre el calendario (popup en Portal). El modal abierto tapa la página: clic directo sobre el input.
    screen.getByRole('textbox', { name: 'Fecha' }).click();
    await waitFor(() => expect(document.querySelector('.wx-popup')).not.toBeNull());
    await frames(2);
    await document.fonts.ready;

    // 1. Ningún <link> ni recurso apunta al CDN.
    expect(document.querySelector('link[href*="cdn.svar.dev"]')).toBeNull();
    const cdnRequests = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((url) => url.includes('cdn.svar.dev'));
    expect(cdnRequests).toEqual([]);

    // 2. Las fuentes del CDN (Open Sans, Roboto) están declaradas por el CSS de SVAR pero nunca se cargan.
    const faces = Array.from(document.fonts);
    const remote = faces.filter((f) => /open sans|roboto/i.test(f.family) && f.status !== 'unloaded');
    expect(remote).toEqual([]);

    // 3. Inter (self-hosted) y wx-icons (vendoreada) sí se cargaron.
    await waitFor(() => {
      expect(faces.some((f) => f.family.replace(/"/g, '') === 'Inter Variable' && f.status === 'loaded')).toBe(true);
      expect(faces.some((f) => f.family.replace(/"/g, '') === 'wx-icons' && f.status === 'loaded')).toBe(true);
    });
    const iconFaces = faces.filter((f) => f.family.replace(/"/g, '') === 'wx-icons');
    expect(iconFaces.length).toBeGreaterThan(0);

    // 4. Los controles de SVAR usan Inter.
    const svarButton = screen.getByRole('button', { name: 'Nueva tarea' });
    expect(getComputedStyle(svarButton).fontFamily).toMatch(/^"?Inter Variable/);
  });
});
