import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Checkbox, FormField, NumberInput, TextArea, TextInput } from '@/ui';
import { renderUi } from './render';

function ControlledText(props: { onValue?: (v: string) => void; type?: 'text' | 'email' | 'password'; revealable?: boolean }) {
  const [value, setValue] = useState('');
  return (
    <FormField label="Email" hint="El de tu cuenta." required>
      <TextInput
        value={value}
        type={props.type}
        revealable={props.revealable}
        autoComplete="username"
        name="email"
        onChange={(v) => {
          setValue(v);
          props.onValue?.(v);
        }}
      />
    </FormField>
  );
}

describe('FormField + TextInput', () => {
  it('conecta la etiqueta, la ayuda y el requerido con el input', () => {
    renderUi(<ControlledText />);
    const input = screen.getByLabelText(/Email/);
    expect(input.tagName).toBe('INPUT');
    expect(input.getAttribute('aria-required')).toBe('true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toBe('El de tu cuenta.');
    expect(input.getAttribute('autocomplete')).toBe('username');
    expect(input.getAttribute('name')).toBe('email');
  });

  it('tipear llama onChange con el texto', async () => {
    const onValue = vi.fn();
    renderUi(<ControlledText onValue={onValue} />);
    await userEvent.type(screen.getByLabelText(/Email/), 'ana@empresa.com');
    expect(onValue).toHaveBeenLastCalledWith('ana@empresa.com');
    expect(screen.getByLabelText<HTMLInputElement>(/Email/).value).toBe('ana@empresa.com');
  });

  it('con error: aria-invalid y el error reemplaza a la ayuda', () => {
    renderUi(
      <FormField label="Nombre" hint="Como te ven los demás." error="Ingresá tu nombre.">
        <TextInput value="" onChange={() => {}} />
      </FormField>,
    );
    const input = screen.getByLabelText('Nombre');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Ingresá tu nombre.');
    expect(screen.queryByText('Como te ven los demás.')).toBeNull();
  });

  it('type="email" ajusta teclado y autocorrección', () => {
    renderUi(<ControlledText type="email" />);
    const input = screen.getByLabelText(/Email/);
    expect(input.getAttribute('inputmode')).toBe('email');
    expect(input.getAttribute('autocapitalize')).toBe('none');
    expect(input.getAttribute('spellcheck')).toBe('false');
  });

  it('password revealable alterna entre oculto y visible', async () => {
    renderUi(<ControlledText type="password" revealable />);
    const input = screen.getByLabelText<HTMLInputElement>(/Email/);
    expect(input.type).toBe('password');
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(toggle);
    expect(input.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('ariaLabel da nombre sin FormField', () => {
    renderUi(<TextInput value="" onChange={() => {}} ariaLabel="Buscar" icon="search" />);
    expect(screen.getByRole('textbox', { name: 'Buscar' })).toBeTruthy();
  });

  it('size="lg" agrega la clase de 40 px', () => {
    renderUi(<TextInput value="" onChange={() => {}} ariaLabel="Email" size="lg" />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input.closest('.app-input--lg')).not.toBeNull();
    expect(input.getBoundingClientRect().height).toBe(40);
  });
});

describe('TextArea', () => {
  it('es controlado, con filas y etiqueta', async () => {
    function Wrapper() {
      const [value, setValue] = useState('Primera');
      return (
        <FormField label="Descripción">
          <TextArea value={value} onChange={setValue} rows={3} maxLength={200} />
        </FormField>
      );
    }
    renderUi(<Wrapper />);
    const area = screen.getByLabelText<HTMLTextAreaElement>('Descripción');
    expect(area.tagName).toBe('TEXTAREA');
    expect(area.getAttribute('rows')).toBe('3');
    expect(area.getAttribute('maxlength')).toBe('200');
    await userEvent.fill(area, 'Primera línea\nSegunda');
    expect(area.value).toBe('Primera línea\nSegunda');
  });
});

describe('NumberInput', () => {
  function Wrapper({ onValue }: { onValue: (v: number | null) => void }) {
    const [value, setValue] = useState<number | null>(40);
    return (
      <FormField label="Avance">
        <NumberInput
          value={value}
          min={0}
          max={100}
          step={5}
          suffix="%"
          onChange={(v) => {
            setValue(v);
            onValue(v);
          }}
        />
      </FormField>
    );
  }

  it('es un spinbutton con min, max y step, y muestra el sufijo', () => {
    renderUi(<Wrapper onValue={() => {}} />);
    const input = screen.getByRole('spinbutton', { name: 'Avance' });
    expect(input.getAttribute('min')).toBe('0');
    expect(input.getAttribute('max')).toBe('100');
    expect(input.getAttribute('step')).toBe('5');
    expect(screen.getByText('%')).toBeTruthy();
  });

  it('las flechas del teclado suman el paso', async () => {
    const onValue = vi.fn();
    renderUi(<Wrapper onValue={onValue} />);
    await userEvent.click(screen.getByRole('spinbutton', { name: 'Avance' }));
    await userEvent.keyboard('{ArrowUp}');
    expect(onValue).toHaveBeenLastCalledWith(45);
  });

  it('recorta al máximo al confirmar y vacío es null', async () => {
    const onValue = vi.fn();
    renderUi(<Wrapper onValue={onValue} />);
    const input = screen.getByRole('spinbutton', { name: 'Avance' });
    await userEvent.clear(input);
    expect(onValue).toHaveBeenLastCalledWith(null);
    await userEvent.type(input, '150');
    await userEvent.tab();
    expect(onValue).toHaveBeenLastCalledWith(100);
  });
});

describe('Checkbox', () => {
  it('etiqueta clickeable, controlado y con descripción', async () => {
    const onChange = vi.fn();
    function Wrapper() {
      const [checked, setChecked] = useState(false);
      return (
        <Checkbox
          checked={checked}
          label="Mostrar archivados"
          description="Incluye los proyectos archivados."
          onChange={(v) => {
            setChecked(v);
            onChange(v);
          }}
        />
      );
    }
    renderUi(<Wrapper />);
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Mostrar archivados' });
    expect(box.checked).toBe(false);
    await userEvent.click(screen.getByText('Mostrar archivados'));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(box.checked).toBe(true);
    expect(document.getElementById(box.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Incluye los proyectos archivados.',
    );
  });
});
