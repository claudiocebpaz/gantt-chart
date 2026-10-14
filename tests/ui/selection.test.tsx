import { act, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { FormField, SegmentedControl, Select, Tabs, UserPicker, type UserPickerOption } from '@/ui';
import { renderUi } from './render';

const PHASES = [
  { value: 'p1', label: 'Diseño' },
  { value: 'p2', label: 'Desarrollo' },
];

describe('Select', () => {
  it('nativo, asociado a la etiqueta, con placeholder elegible que devuelve null', async () => {
    const onChange = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState<string | null>('p1');
      return (
        <FormField label="Fase">
          <Select
            value={value}
            options={PHASES}
            placeholder="Sin fase"
            onChange={(v) => {
              setValue(v);
              onChange(v);
            }}
          />
        </FormField>
      );
    }
    renderUi(<Wrapper />);
    const select = screen.getByLabelText<HTMLSelectElement>('Fase');
    expect(select.tagName).toBe('SELECT');
    expect(select.value).toBe('p1');
    await userEvent.selectOptions(select, 'p2');
    expect(onChange).toHaveBeenLastCalledWith('p2');
    await userEvent.selectOptions(select, '');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('sin placeholder, la opción vacía queda oculta', () => {
    renderUi(<Select value="p1" options={PHASES} onChange={() => {}} ariaLabel="Fase" />);
    const empty = screen.getByRole('combobox', { name: 'Fase' }).querySelector('option[value=""]')!;
    expect(empty.hasAttribute('hidden')).toBe(true);
    expect(empty.hasAttribute('disabled')).toBe(true);
  });

  it('refleja cambios de valor que llegan de afuera', () => {
    let setOuter: (v: string) => void = () => {};
    function Wrapper() {
      const [value, setValue] = useState<string | null>('p1');
      setOuter = setValue;
      return <Select value={value} options={PHASES} onChange={setValue} ariaLabel="Fase" />;
    }
    renderUi(<Wrapper />);
    act(() => setOuter('p2'));
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Fase' }).value).toBe('p2');
  });
});

const USERS: UserPickerOption[] = [
  { id: 'u1', name: 'Ana Pérez', detail: 'ana@empresa.com' },
  { id: 'u2', name: 'Juan Gómez' },
  { id: 'u3', name: 'Luz Díaz' },
];

describe('UserPicker', () => {
  it('simple: lista con avatares, elegir devuelve el id', async () => {
    const onChange = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState<string | null>(null);
      return (
        <FormField label="Responsable">
          <UserPicker
            users={USERS}
            value={value}
            onChange={(v) => {
              setValue(v);
              onChange(v);
            }}
          />
        </FormField>
      );
    }
    renderUi(<Wrapper />);
    const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Responsable' });
    expect(input.placeholder).toBe('Sin asignar');
    await userEvent.click(input);
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.wx-popup');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(popup.textContent).toContain('ana@empresa.com');
    await userEvent.click(screen.getByText('Juan Gómez'));
    expect(onChange).toHaveBeenLastCalledWith('u2');
    await waitFor(() => expect(input.value).toBe('Juan Gómez'));
  });

  it('simple: tipear filtra y Enter elige', async () => {
    const onChange = vi.fn();
    renderUi(<UserPicker users={USERS} value={null} onChange={onChange} ariaLabel="Responsable" />);
    const input = screen.getByRole('combobox', { name: 'Responsable' });
    await userEvent.click(input);
    await userEvent.type(input, 'luz');
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('u3');
  });

  it('múltiple: devuelve la lista de ids', async () => {
    const onChange = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState<string[]>(['u1']);
      return (
        <UserPicker
          multiple
          users={USERS}
          value={value}
          ariaLabel="Miembros"
          onChange={(v) => {
            setValue(v);
            onChange(v);
          }}
        />
      );
    }
    renderUi(<Wrapper />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Miembros' }));
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.wx-popup');
      expect(el).not.toBeNull();
      return el!;
    });
    const luz = Array.from(popup.querySelectorAll<HTMLElement>('.wx-item')).find((i) => i.textContent?.includes('Luz Díaz'));
    await userEvent.click(luz!);
    expect(onChange).toHaveBeenLastCalledWith(['u1', 'u3']);
  });
});

describe('SegmentedControl', () => {
  it('grupo con nombre, opción activa con aria-pressed y cambio con clic', async () => {
    const onChange = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState<'gantt' | 'list'>('gantt');
      return (
        <SegmentedControl
          ariaLabel="Vista"
          value={value}
          options={[
            { value: 'gantt', label: 'Gantt' },
            { value: 'list', label: 'Lista' },
          ]}
          onChange={(v) => {
            setValue(v);
            onChange(v);
          }}
        />
      );
    }
    renderUi(<Wrapper />);
    expect(screen.getByRole('group', { name: 'Vista' })).toBeTruthy();
    const gantt = screen.getByRole('button', { name: 'Gantt' });
    const list = screen.getByRole('button', { name: 'Lista' });
    expect(gantt.getAttribute('aria-pressed')).toBe('true');
    expect(list.getAttribute('aria-pressed')).toBe('false');
    expect(list.getAttribute('type')).toBe('button');
    await userEvent.click(list);
    expect(onChange).toHaveBeenLastCalledWith('list');
    expect(list.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Tabs', () => {
  it('roles tablist/tab y navegación con flechas', async () => {
    const onChange = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState<'active' | 'archived'>('active');
      return (
        <Tabs
          ariaLabel="Proyectos"
          value={value}
          items={[
            { value: 'active', label: 'Activos' },
            { value: 'archived', label: 'Archivados' },
          ]}
          onChange={(v) => {
            setValue(v);
            onChange(v);
          }}
        />
      );
    }
    renderUi(<Wrapper />);
    expect(screen.getByRole('tablist', { name: 'Proyectos' })).toBeTruthy();
    const active = screen.getByRole('tab', { name: 'Activos' });
    expect(active.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Archivados' }).getAttribute('tabindex')).toBe('-1');
    active.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('archived');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Archivados' })));
    expect(screen.getByRole('tab', { name: 'Archivados' }).getAttribute('aria-selected')).toBe('true');
  });
});
