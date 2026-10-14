import { act, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Button, ConfirmAction, Drawer, FormField, Modal, TextInput, useConfirm, useNotify } from '@/ui';
import { frames, renderUi } from './render';

function ModalHarness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  return (
    <>
      <Button onClick={() => setOpen(true)}>Nuevo proyecto</Button>
      <Modal
        open={open}
        title="Nuevo proyecto"
        description="Lo ven solo sus miembros."
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary">Crear proyecto</Button>
          </>
        }
      >
        <FormField label="Nombre">
          <TextInput value={name} onChange={setName} />
        </FormField>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('es un dialog modal con título y descripción conectados, y enfoca el primer campo', async () => {
    renderUi(<ModalHarness />);
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo proyecto' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Lo ven solo sus miembros.',
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nombre')));
  });

  it('Esc cierra y el foco vuelve al botón que lo abrió', async () => {
    const onClose = vi.fn();
    renderUi(<ModalHarness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Nuevo proyecto' });
    await userEvent.click(opener);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nombre')));
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('el botón × cierra', async () => {
    const onClose = vi.fn();
    renderUi(<ModalHarness onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Tab queda atrapado dentro del modal', async () => {
    renderUi(<ModalHarness />);
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nombre')));
    for (let i = 0; i < 6; i++) {
      await userEvent.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});

describe('Drawer', () => {
  function DrawerHarness({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button">Afuera</button>
        <Drawer
          open={open}
          title="Detalle de la tarea"
          onClose={() => {
            setOpen(false);
            onClose();
          }}
          footer={<Button variant="primary">Guardar</Button>}
        >
          <FormField label="Nombre">
            <TextInput value="Diseño" onChange={() => {}} />
          </FormField>
        </Drawer>
      </>
    );
  }

  it('es un dialog no modal con título, enfoca el primer campo y Esc cierra', async () => {
    const onClose = vi.fn();
    renderUi(<DrawerHarness onClose={onClose} />);
    const drawer = screen.getByRole('dialog', { name: 'Detalle de la tarea' });
    expect(drawer.getAttribute('aria-modal')).toBe('false');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nombre')));
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('clic afuera cierra; clic adentro no', async () => {
    await page.viewport(1200, 800);
    const onClose = vi.fn();
    renderUi(<DrawerHarness onClose={onClose} />);
    await frames(2);
    await userEvent.click(screen.getByLabelText('Nombre'));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Afuera' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('con un modal abierto encima, el clic en el modal no cierra el drawer', async () => {
    const onClose = vi.fn();
    function Harness() {
      const [confirm, setConfirm] = useState(false);
      return (
        <>
          <Drawer open title="Detalle" onClose={onClose}>
            <Button onClick={() => setConfirm(true)}>Eliminar</Button>
          </Drawer>
          <ConfirmAction
            open={confirm}
            title="¿Eliminar «Diseño»?"
            confirmLabel="Eliminar"
            tone="danger"
            onConfirm={() => setConfirm(false)}
            onCancel={() => setConfirm(false)}
          />
        </>
      );
    }
    renderUi(<Harness />);
    await frames(2);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    const dialog = screen.getByRole('dialog', { name: '¿Eliminar «Diseño»?' });
    await userEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('ConfirmAction', () => {
  it('destructiva: foco inicial en Cancelar; confirmar con promesa muestra loading', async () => {
    let resolve: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    const onCancel = vi.fn();
    renderUi(
      <ConfirmAction
        open
        title="¿Desactivar a Ana Pérez?"
        message="No va a poder ingresar."
        confirmLabel="Desactivar"
        confirmingLabel="Desactivando…"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole('dialog', { name: '¿Desactivar a Ana Pérez?' })).toBeTruthy();
    expect(screen.getByText('No va a poder ingresar.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' })));
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    const busy = await screen.findByRole('button', { name: 'Desactivando…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    await act(() => {
      resolve();
      return Promise.resolve();
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Desactivar' }).getAttribute('aria-busy')).toBeNull());
  });

  it('si la promesa falla, muestra el error dentro del modal', async () => {
    renderUi(
      <ConfirmAction
        open
        title="¿Revertir este cambio?"
        confirmLabel="Revertir"
        onConfirm={() => Promise.reject(new Error('No pudimos conectarnos con el servidor.'))}
        onCancel={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Revertir' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No pudimos conectarnos con el servidor.');
  });

  it('useConfirm resuelve true al confirmar y false al cancelar', async () => {
    const results: boolean[] = [];
    function Harness() {
      const confirm = useConfirm();
      return (
        <Button
          onClick={() => {
            void confirm({ title: '¿Archivar «Web»?', confirmLabel: 'Archivar' }).then((ok) => results.push(ok));
          }}
        >
          Archivar proyecto
        </Button>
      );
    }
    renderUi(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Archivar proyecto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Archivar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Archivar proyecto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(results).toEqual([true, false]));
  });
});

describe('useNotify', () => {
  it('muestra toasts con el tipo y el texto, anunciados como status', async () => {
    function Harness() {
      const notify = useNotify();
      return (
        <>
          <Button onClick={() => notify.success('Perfil actualizado.')}>ok</Button>
          <Button onClick={() => notify.error('No pudimos guardar.')}>error</Button>
        </>
      );
    }
    renderUi(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'ok' }));
    await userEvent.click(screen.getByRole('button', { name: 'error' }));
    const success = await screen.findByText('Perfil actualizado.');
    expect(success.closest('[role="status"]')).not.toBeNull();
    expect(success.closest('.wx-success')).not.toBeNull();
    expect(screen.getByText('No pudimos guardar.').closest('.wx-danger')).not.toBeNull();
  });
});
