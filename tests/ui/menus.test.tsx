import { act, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ContextMenu, Menu, Toolbar, type ContextMenuHandle, type MenuEntry } from '@/ui';
import { renderUi } from './render';

const ITEMS: MenuEntry[] = [
  { id: 'edit', label: 'Editar', icon: 'edit' },
  { id: 'members', label: 'Miembros', disabled: true },
  { type: 'separator' },
  { id: 'archive', label: 'Archivar', tone: 'danger' },
];

async function findMenu(): Promise<HTMLElement> {
  return waitFor(() => screen.getByRole('menu'));
}

describe('Menu', () => {
  it('disparador con aria-haspopup/expanded; el menú tiene roles y enfoca el primer ítem', async () => {
    renderUi(<Menu label="Opciones del proyecto" items={ITEMS} onSelect={() => {}} />);
    const trigger = screen.getByRole('button', { name: 'Opciones del proyecto' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(trigger);
    const menu = await findMenu();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menu.getAttribute('aria-labelledby')).toBe(trigger.id);
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Editar', 'Miembros', 'Archivar']);
    expect(items[1]!.getAttribute('aria-disabled')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
  });

  it('teclado: ↓ salta los deshabilitados, Enter elige y el foco vuelve al disparador', async () => {
    const onSelect = vi.fn();
    renderUi(<Menu label="Opciones" items={ITEMS} onSelect={onSelect} />);
    const trigger = screen.getByRole('button', { name: 'Opciones' });
    trigger.focus();
    await userEvent.keyboard('{ArrowDown}');
    await findMenu();
    await waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Editar'));
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent?.trim()).toBe('Archivar');
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('archive');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('Esc cierra sin elegir y devuelve el foco', async () => {
    const onSelect = vi.fn();
    renderUi(<Menu label="Opciones" items={ITEMS} onSelect={onSelect} />);
    const trigger = screen.getByRole('button', { name: 'Opciones' });
    await userEvent.click(trigger);
    await findMenu();
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('menuitem'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });

  it('el tono danger pinta el texto del ítem (salvo deshabilitado)', async () => {
    renderUi(
      <Menu
        label="Opciones"
        items={[
          { id: 'edit', label: 'Editar' },
          { id: 'archive', label: 'Archivar', tone: 'danger' },
          { id: 'delete', label: 'Eliminar', tone: 'danger', disabled: true },
        ]}
        onSelect={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Opciones' }));
    await findMenu();
    const color = (name: string) => getComputedStyle(screen.getByRole('menuitem', { name }).querySelector('.wx-value')!).color;
    const danger = getComputedStyle(document.documentElement).getPropertyValue('--app-color-danger-text').trim();
    const probe = document.createElement('span');
    probe.style.color = danger;
    document.body.append(probe);
    const dangerRgb = getComputedStyle(probe).color;
    probe.remove();
    expect(color('Archivar')).toBe(dangerRgb);
    expect(color('Editar')).not.toBe(dangerRgb);
    expect(color('Eliminar')).not.toBe(dangerRgb);
  });

  it('clic en un ítem elige; clic afuera cierra', async () => {
    const onSelect = vi.fn();
    renderUi(
      <div>
        <p>afuera</p>
        <Menu label="Opciones" items={ITEMS} onSelect={onSelect} />
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Opciones' }));
    await findMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Editar' }));
    expect(onSelect).toHaveBeenCalledWith('edit');

    await userEvent.click(screen.getByRole('button', { name: 'Opciones' }));
    await findMenu();
    await userEvent.click(screen.getByText('afuera'));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('ítems con checked se anuncian como menuitemradio', async () => {
    renderUi(
      <Menu
        label="Tema"
        trigger="button"
        items={[
          { id: 'system', label: 'Sistema', checked: true },
          { id: 'dark', label: 'Oscuro', checked: false },
        ]}
        onSelect={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tema' }));
    await findMenu();
    expect(screen.getByRole('menuitemradio', { name: 'Sistema' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('menuitemradio', { name: 'Oscuro' }).getAttribute('aria-checked')).toBe('false');
  });

  it('un encabezado (type: label) no es un ítem ni recibe foco', async () => {
    renderUi(
      <Menu
        label="Cuenta"
        items={[{ type: 'label', label: 'Ana Pérez', hint: 'ana@empresa.com' }, { type: 'separator' }, { id: 'out', label: 'Cerrar sesión' }]}
        onSelect={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cuenta' }));
    const menu = await findMenu();
    expect(menu.textContent).toContain('ana@empresa.com');
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual(['Cerrar sesión']);
    await waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Cerrar sesión'));
  });

  it('renderTrigger permite un disparador propio con los atributos correctos', async () => {
    renderUi(
      <Menu
        label="Cuenta"
        items={ITEMS}
        onSelect={() => {}}
        renderTrigger={(props) => (
          <button {...props} aria-label="Cuenta de Ana">
            Ana
          </button>
        )}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Cuenta de Ana' });
    await userEvent.click(trigger);
    await findMenu();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('ContextMenu', () => {
  function Rows({ onSelect }: { onSelect: (id: string, ctx: string) => void }) {
    return (
      <ContextMenu<string>
        label="Acciones de la tarea"
        items={(task) => [
          { id: 'open', label: `Abrir ${task}` },
          { id: 'delete', label: 'Eliminar', tone: 'danger' },
        ]}
        resolveContext={(target) => target.closest<HTMLElement>('[data-task]')?.dataset.task ?? null}
        onSelect={onSelect}
      >
        <ul>
          <li data-task="Diseño">Diseño</li>
          <li data-task="Desarrollo">Desarrollo</li>
        </ul>
        <p>Sin tarea</p>
      </ContextMenu>
    );
  }

  it('clic derecho sobre un elemento con contexto abre el menú con ítems según el contexto', async () => {
    const onSelect = vi.fn();
    renderUi(<Rows onSelect={onSelect} />);
    await userEvent.click(screen.getByText('Desarrollo'), { button: 'right' });
    const menu = await findMenu();
    expect(menu.getAttribute('aria-label')).toBe('Acciones de la tarea');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Abrir Desarrollo' }));
    expect(onSelect).toHaveBeenCalledWith('open', 'Desarrollo');
  });

  it('sin contexto no abre nada', async () => {
    renderUi(<Rows onSelect={() => {}} />);
    await userEvent.click(screen.getByText('Sin tarea'), { button: 'right' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('se puede abrir por código (ref.open) y con teclado', async () => {
    const onSelect = vi.fn();
    const ref = createRef<ContextMenuHandle<number>>();
    renderUi(
      <ContextMenu<number> ref={ref} label="Timeline" items={[{ id: 'new', label: 'Nueva tarea' }]} onSelect={onSelect} />,
    );
    act(() => ref.current!.open({ x: 40, y: 40 }, 7));
    await findMenu();
    await waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Nueva tarea'));
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('new', 7);
  });
});

describe('Toolbar', () => {
  it('role=toolbar, botones con su texto, solo-ícono con nombre accesible y elementos propios', async () => {
    await page.viewport(1200, 600);
    const onAdd = vi.fn();
    renderUi(
      <Toolbar
        ariaLabel="Acciones del proyecto"
        items={[
          { id: 'add', label: 'Nueva tarea', icon: 'plus', variant: 'primary', onClick: onAdd },
          { id: 'phase', label: 'Fase', onClick: () => {} },
          { type: 'separator' },
          { type: 'spacer' },
          { id: 'today', label: 'Ir a hoy', icon: 'calendar', iconOnly: true, onClick: () => {} },
          { type: 'element', id: 'extra', element: <span>Elemento propio</span> },
        ]}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'Acciones del proyecto' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    expect(onAdd).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Ir a hoy' })).toBeTruthy();
    expect(screen.getByText('Elemento propio')).toBeTruthy();
    for (const button of screen.getAllByRole('button')) expect(button.getAttribute('type')).toBe('button');
  });
});
