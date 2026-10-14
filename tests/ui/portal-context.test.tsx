import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { DateInput, Drawer, Modal, UserPicker } from '@/ui';
import { renderUi } from './render';

// Los contextos de tema y locale viven en @svar-ui/react-core (una sola copia, 2.6.1). Este test verifica que lleguen
// a lo que SVAR renderiza en Portal/Popup: calendario, listas de Combo, Modal y SideArea.
describe('tema y locale dentro de Portal', () => {
  it('el calendario del DateInput hereda el tema oscuro y habla español', async () => {
    renderUi(<DateInput value="2026-10-14" onChange={() => {}} ariaLabel="Inicio" />, { theme: 'dark' });
    await userEvent.click(screen.getByRole('textbox', { name: 'Inicio' }));
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.wx-popup');
      expect(el).not.toBeNull();
      return el!;
    });

    // Portal agrega la clase del tema al nodo que mueve al body.
    expect(popup.closest('.wx-willow-dark-theme')).not.toBeNull();
    // Y nuestras variables llegan: --wx-color-primary es el primario oscuro de theme.css.
    expect(getComputedStyle(popup).getPropertyValue('--wx-color-primary').trim()).toBe('#4a66e8');
    // Locale es: mes y días en español, lunes primero.
    expect(popup.textContent).toContain('octubre');
    const weekdays = Array.from(popup.querySelectorAll('.wx-weekday')).map((d) => d.textContent);
    expect(weekdays[0]).toBe('lun');
    expect(popup.textContent).toContain('Hoy');
  });

  it('en tema claro el popup usa el primario claro', async () => {
    renderUi(<DateInput value="2026-10-14" onChange={() => {}} ariaLabel="Inicio" />, { theme: 'light' });
    await userEvent.click(screen.getByRole('textbox', { name: 'Inicio' }));
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.wx-popup');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(popup.closest('.wx-willow-theme')).not.toBeNull();
    expect(getComputedStyle(popup).getPropertyValue('--wx-color-primary').trim()).toBe('#3451d1');
  });

  it('la lista del UserPicker (Combo en Portal) hereda el tema y el texto vacío en español', async () => {
    renderUi(<UserPicker users={[]} value={null} onChange={() => {}} ariaLabel="Responsable" />, { theme: 'dark' });
    await userEvent.click(screen.getByRole('combobox', { name: 'Responsable' }));
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.wx-popup');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(popup.closest('.wx-willow-dark-theme')).not.toBeNull();
    expect(popup.textContent).toContain('Sin resultados');
  });

  it('Modal y Drawer se renderizan en Portal con la clase del tema', () => {
    renderUi(
      <>
        <Modal open title="Un modal" onClose={() => {}}>
          <p>Cuerpo</p>
        </Modal>
        <Drawer open title="Un drawer" onClose={() => {}}>
          <p>Panel</p>
        </Drawer>
      </>,
      { theme: 'dark' },
    );
    expect(screen.getByRole('dialog', { name: 'Un modal' }).closest('.wx-willow-dark-theme')).not.toBeNull();
    expect(screen.getByRole('dialog', { name: 'Un drawer' }).closest('.wx-willow-dark-theme')).not.toBeNull();
  });
});
