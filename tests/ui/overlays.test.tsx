import { act, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Button, ConfirmAction, DateInput, Drawer, FormField, Modal, TextInput, UserPicker, useConfirm, useNotify } from '@/ui';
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

  it('en celular la ventana entra en la pantalla con margen a los costados', async () => {
    await page.viewport(390, 800);
    try {
      renderUi(<ModalHarness />);
      await userEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
      const dialog = screen.getByRole('dialog');
      // La ventana visible es el contenedor de SVAR que envuelve al dialog.
      const box = dialog.closest('.wx-window')!.getBoundingClientRect();
      // 16 px de margen menos el borde de 1 px de la ventana; centrada.
      expect(box.left).toBeGreaterThanOrEqual(15);
      expect(box.right).toBeLessThanOrEqual(390 - 15);
      expect(Math.abs(box.left - (390 - box.right))).toBeLessThan(1);
    } finally {
      await page.viewport(1280, 800);
    }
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

  it('abrir el calendario o una lista desde el drawer no lo cierra (también al reabrirlo)', async () => {
    await page.viewport(1200, 800);
    const onClose = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      const [date, setDate] = useState<string | null>('2026-10-14');
      return (
        <>
          <Button onClick={() => setOpen(true)}>Abrir panel</Button>
          <Drawer
            open={open}
            title="Detalle"
            onClose={() => {
              onClose();
              setOpen(false);
            }}
          >
            <FormField label="Inicio">
              <DateInput value={date} onChange={setDate} />
            </FormField>
            <UserPicker users={[{ id: 'u1', name: 'Ana Pérez' }]} value={null} onChange={() => {}} ariaLabel="Responsable" />
          </Drawer>
        </>
      );
    }
    renderUi(<Harness />);
    for (let round = 0; round < 2; round++) {
      await userEvent.click(screen.getByRole('button', { name: 'Abrir panel' }));
      await frames(2);
      await userEvent.click(screen.getByLabelText('Inicio'));
      await waitFor(() => expect(document.querySelector('.wx-popup .wx-month, .wx-popup .wx-calendar')).not.toBeNull());
      const day = Array.from(document.querySelectorAll<HTMLElement>('.wx-popup .wx-day:not(.wx-out)')).find(
        (d) => d.textContent === '20',
      );
      await userEvent.click(day!);
      expect(screen.getByRole('dialog', { name: 'Detalle' })).toBeTruthy();
      await userEvent.click(screen.getByRole('combobox', { name: 'Responsable' }));
      await userEvent.click(await screen.findByText('Ana Pérez'));
      expect(screen.getByRole('dialog', { name: 'Detalle' })).toBeTruthy();
      expect(onClose).toHaveBeenCalledTimes(round);
      await userEvent.click(screen.getByRole('button', { name: 'Cerrar panel' }));
      expect(onClose).toHaveBeenCalledTimes(round + 1);
    }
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

describe('Esc y Enter con una lista desplegable abierta', () => {
  const USERS = [
    { id: 'u1', name: 'Ana Pérez' },
    { id: 'u2', name: 'Juan Gómez' },
  ];

  it('en un Drawer, Esc cierra la lista y no el drawer', async () => {
    const onClose = vi.fn();
    renderUi(
      <Drawer open title="Detalle" onClose={onClose}>
        <UserPicker users={USERS} value={null} onChange={() => {}} ariaLabel="Responsable" />
      </Drawer>,
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Responsable' }));
    await waitFor(() => expect(document.querySelector('.wx-popup .wx-list')).not.toBeNull());
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('.wx-popup .wx-list')).toBeNull());
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('en un Modal, Esc cierra la lista y no el modal', async () => {
    const onClose = vi.fn();
    renderUi(
      <Modal open title="Nuevo proyecto" onClose={onClose}>
        <UserPicker users={USERS} value={null} onChange={() => {}} ariaLabel="Responsable" />
      </Modal>,
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Responsable' }));
    await waitFor(() => expect(document.querySelector('.wx-popup .wx-list')).not.toBeNull());
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Enter para elegir una persona no envía el formulario', async () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    renderUi(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <UserPicker users={USERS} value={null} onChange={onChange} ariaLabel="Responsable" />
        <Button type="submit">Guardar</Button>
      </form>,
    );
    const input = screen.getByRole('combobox', { name: 'Responsable' });
    await userEvent.click(input);
    await userEvent.type(input, 'juan');
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('u2');
    expect(onSubmit).not.toHaveBeenCalled();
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

  it('el error de un intento fallido no reaparece al cancelar y volver a abrir', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Abrir</Button>
          <ConfirmAction
            open={open}
            title="¿Archivar «Web»?"
            confirmLabel="Archivar"
            onConfirm={() => Promise.reject(new Error('No tenés permiso para hacer esto.'))}
            onCancel={() => setOpen(false)}
          />
        </>
      );
    }
    renderUi(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Archivar' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await screen.findByRole('dialog', { name: '¿Archivar «Web»?' });
    expect(screen.queryByRole('alert')).toBeNull();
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
