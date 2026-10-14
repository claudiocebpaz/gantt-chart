import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Button, IconButton } from '@/ui';
import { renderUi } from './render';

describe('Button', () => {
  it('renderiza un <button type="button"> con su texto y llama onClick', async () => {
    const onClick = vi.fn();
    renderUi(<Button onClick={onClick}>Guardar cambios</Button>);
    const button = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(button.getAttribute('type')).toBe('button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('type="submit" envía el formulario', async () => {
    const onSubmit = vi.fn();
    renderUi(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Button type="submit" variant="primary">
          Ingresar
        </Button>
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('un botón común dentro de un formulario no lo envía', async () => {
    const onSubmit = vi.fn();
    renderUi(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Button>Cancelar</Button>
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('disabled no dispara onClick', async () => {
    const onClick = vi.fn();
    renderUi(
      <Button disabled onClick={onClick}>
        Archivar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Archivar' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(button, { force: true });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('loading muestra el texto de carga, anuncia aria-busy e ignora clics', async () => {
    const onClick = vi.fn();
    renderUi(
      <Button loading loadingLabel="Guardando…" onClick={onClick}>
        Guardar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Guardando…' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    // Playwright no clickea elementos aria-disabled: se fuerza para comprobar que el componente lo ignora.
    await userEvent.click(button, { force: true });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('aplica la variante como clase propia y nunca expone clases de SVAR en la API', () => {
    renderUi(<Button variant="danger">Desactivar</Button>);
    const button = screen.getByRole('button', { name: 'Desactivar' });
    expect(button.classList.contains('app-button--danger')).toBe(true);
  });
});

describe('IconButton', () => {
  it('tiene nombre accesible y tooltip con el label', async () => {
    const onClick = vi.fn();
    renderUi(<IconButton icon="close" label="Cerrar" onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Cerrar' });
    expect(button.getAttribute('title')).toBe('Cerrar');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('pressed se anuncia con aria-pressed', async () => {
    function Toggle() {
      const [on, setOn] = useState(false);
      return <IconButton icon="eye" label="Ver detalle" pressed={on} onClick={() => setOn(!on)} />;
    }
    renderUi(<Toggle />);
    const button = screen.getByRole('button', { name: 'Ver detalle' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('se puede usar con teclado', async () => {
    const onClick = vi.fn();
    renderUi(<IconButton icon="plus" label="Agregar" onClick={onClick} />);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Agregar' }));
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledOnce();
  });
});
