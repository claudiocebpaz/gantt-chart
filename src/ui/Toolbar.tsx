import { Toolbar as SvarToolbar, type IToolbarItem } from '@svar-ui/react-toolbar';
import { useMemo, useRef, type ReactNode } from 'react';
import { wxiClass, type IconName } from './Icon';
import { setAttrs, useDomPatch } from './internal/dom';

export interface ToolbarButton {
  type?: 'button';
  id: string;
  label: string;
  icon?: IconName;
  /** Por defecto `secondary`. */
  variant?: 'primary' | 'secondary';
  /** Solo ícono (la etiqueta queda como tooltip y nombre accesible). Requiere `icon`. */
  iconOnly?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface ToolbarElement {
  type: 'element';
  id: string;
  /** Un control propio de /src/ui (por ejemplo un SegmentedControl). */
  element: ReactNode;
}

export type ToolbarItem = ToolbarButton | ToolbarElement | { type: 'separator' } | { type: 'spacer' };

export interface ToolbarProps {
  items: ToolbarItem[];
  /** Nombre accesible ("Acciones del proyecto"). */
  ariaLabel: string;
}

/** Slot para controles propios dentro de la toolbar de SVAR (componente estable a nivel de módulo). */
function ElementSlot({ element }: { element?: ReactNode }) {
  return <>{element}</>;
}

/**
 * Barra horizontal de acciones sobre la Toolbar de SVAR (role=toolbar). Lo que no entra pasa a un menú "…".
 */
export function Toolbar({ items, ariaLabel }: ToolbarProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  const svarItems = useMemo<IToolbarItem[]>(
    () =>
      items.map((item, index) => {
        if (item.type === 'separator') return { id: `separator-${index}`, comp: 'separator' };
        if (item.type === 'spacer') return { id: `spacer-${index}`, comp: 'spacer' };
        if (item.type === 'element') return { id: item.id, comp: ElementSlot, element: item.element };
        return {
          id: item.id,
          comp: 'button',
          type: item.variant === 'primary' ? 'primary' : undefined,
          icon: wxiClass(item.icon) || undefined,
          text: item.iconOnly ? undefined : item.label,
          menuText: item.label,
          title: item.label,
          disabled: item.disabled,
          css: item.iconOnly ? 'app-toolbar-icon' : undefined,
          handler: () => item.onClick(),
        };
      }),
    [items],
  );

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('.wx-toolbar'), { role: 'toolbar', 'aria-label': ariaLabel });
    root.querySelectorAll('button').forEach((button) => {
      setAttrs(button, { type: 'button' });
      const title = button.getAttribute('title');
      if (title && !button.textContent?.trim()) setAttrs(button, { 'aria-label': title });
    });
    setAttrs(root.querySelector('[data-id="$menu"] button'), { 'aria-label': 'Más acciones', title: 'Más acciones' });
  });

  return (
    <div ref={hostRef} className="app-toolbar">
      <SvarToolbar items={svarItems} />
    </div>
  );
}
