import { Portal } from '@svar-ui/react-core';
import { Menu as SvarMenu, type IMenuOption, type IMenuOptionClick } from '@svar-ui/react-menu';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { BaseButton } from './Button';
import { Icon, wxiClass, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { setAttrs } from './internal/dom';

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  /** Texto a la derecha (atajo, aclaración). */
  hint?: string;
  /** Acciones destructivas en rojo. */
  tone?: 'danger';
  disabled?: boolean;
  /** Opción marcada (por ejemplo el tema elegido). Si algún ítem lo usa, el menú reserva lugar para el check. */
  checked?: boolean;
}

/** Encabezado no clickeable (por ejemplo nombre y email del usuario arriba del menú de cuenta). */
export interface MenuLabel {
  type: 'label';
  label: string;
  hint?: string;
}

export type MenuEntry = MenuItem | MenuLabel | { type: 'separator' };

function isSeparator(entry: MenuEntry): entry is { type: 'separator' } {
  return 'type' in entry && entry.type === 'separator';
}

function isLabel(entry: MenuEntry): entry is MenuLabel {
  return 'type' in entry && entry.type === 'label';
}

function isItem(entry: MenuEntry): entry is MenuItem {
  return !('type' in entry);
}

/*
 * `disabled` está documentado para las opciones de react-menu (skill: menu/index.md) y lo lee MenuOption en runtime,
 * pero los tipos instalados de 2.6.1 no lo declaran. Registrado en SVAR_SURFACE.md.
 */
type SvarOption = IMenuOption & { disabled?: boolean };
const SvarMenuTyped = SvarMenu as unknown as FC<Omit<Parameters<typeof SvarMenu>[0], 'options'> & { options: SvarOption[] }>;

function toSvarOptions(entries: MenuEntry[]): SvarOption[] {
  const withChecks = entries.some((e) => isItem(e) && e.checked !== undefined);
  return entries.map((entry, index) => {
    if (isSeparator(entry)) return { id: `separator-${index}`, comp: 'separator' };
    if (isLabel(entry)) {
      return { id: `label-${index}`, text: entry.label, subtext: entry.hint, css: 'app-menu-option--label', disabled: true };
    }
    // Con ítems marcables, todos reservan el lugar del ícono para que los textos queden alineados.
    const icon =
      entry.checked !== undefined ? (entry.checked ? 'wxi-check' : 'wxi-empty') : wxiClass(entry.icon) || (withChecks ? 'wxi-empty' : '');
    return {
      id: entry.id,
      text: entry.label,
      subtext: entry.hint,
      icon: icon || undefined,
      css: entry.tone === 'danger' ? 'app-menu-option--danger' : undefined,
      disabled: entry.disabled,
    };
  });
}

/* ------------------------------------------------------------------------- */
/* Accesibilidad compartida: roles, foco y teclado sobre el menú de SVAR       */
/* ------------------------------------------------------------------------- */

function useMenuA11y(options: {
  open: boolean;
  menuClass: string;
  menuId: string;
  labelledBy?: string;
  label?: string;
  entries: MenuEntry[];
  onClose: (reason: 'escape' | 'tab') => void;
}) {
  const { open, menuClass, menuId, labelledBy, label, entries, onClose } = options;
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    let attempts = 0;
    let cleanup: (() => void) | undefined;

    // El menú de SVAR se monta en un Portal un render después: se espera a que exista.
    const setup = () => {
      const menu = document.querySelector<HTMLElement>(`.${CSS.escape(menuClass)}`);
      if (!menu) {
        if (attempts++ < 20) frame = requestAnimationFrame(setup);
        return;
      }
      const items = Array.from(menu.querySelectorAll<HTMLElement>(':scope > .wx-option'));
      const optionEntries = entries.filter((e): e is MenuItem | MenuLabel => !isSeparator(e));
      setAttrs(menu, { role: 'menu', id: menuId, 'aria-labelledby': labelledBy, 'aria-label': label });
      items.forEach((item, index) => {
        const entry = optionEntries[index];
        if (!entry || isLabel(entry)) {
          setAttrs(item, { role: 'presentation', tabindex: null });
          return;
        }
        setAttrs(item, {
          role: entry.checked !== undefined ? 'menuitemradio' : 'menuitem',
          'aria-checked': entry.checked !== undefined ? String(entry.checked) : null,
          'aria-disabled': entry.disabled ? 'true' : null,
          tabindex: '-1',
        });
      });
      const enabled = items.filter(
        (item) => item.getAttribute('role') !== 'presentation' && item.getAttribute('aria-disabled') !== 'true',
      );
      enabled[0]?.focus();

      const onKeyDown = (event: KeyboardEvent) => {
        const current = enabled.indexOf(document.activeElement as HTMLElement);
        const focusAt = (index: number) => enabled[(index + enabled.length) % enabled.length]?.focus();
        switch (event.key) {
          case 'ArrowDown':
            event.preventDefault();
            focusAt(current + 1);
            break;
          case 'ArrowUp':
            event.preventDefault();
            focusAt(current - 1);
            break;
          case 'Home':
            event.preventDefault();
            focusAt(0);
            break;
          case 'End':
            event.preventDefault();
            focusAt(enabled.length - 1);
            break;
          case 'Enter':
          case ' ':
            event.preventDefault();
            (document.activeElement as HTMLElement | null)?.click();
            break;
          case 'Escape':
            event.preventDefault();
            event.stopPropagation();
            onCloseRef.current('escape');
            break;
          case 'Tab':
            event.preventDefault();
            onCloseRef.current('tab');
            break;
        }
      };
      menu.addEventListener('keydown', onKeyDown);
      cleanup = () => menu.removeEventListener('keydown', onKeyDown);
    };

    frame = requestAnimationFrame(setup);
    return () => {
      cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [open, menuClass, menuId, labelledBy, label, entries]);
}

/* ------------------------------------------------------------------------- */
/* Menu: disparador + menú desplegable                                        */
/* ------------------------------------------------------------------------- */

/** Props para un disparador propio (`renderTrigger`): van a un <button> nativo. */
export interface MenuTriggerProps {
  ref: (el: HTMLButtonElement | null) => void;
  id: string;
  type: 'button';
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  onClick: () => void;
  onKeyDown: (event: ReactKeyboardEvent) => void;
}

export interface MenuProps {
  items: MenuEntry[];
  onSelect: (id: string) => void;
  /** Nombre accesible del disparador y del menú ("Opciones del proyecto"). */
  label: string;
  /** `icon` (por defecto, IconButton "…") o `button` (Button con `label` y flecha). */
  trigger?: 'icon' | 'button';
  /** Ícono del disparador `icon`. Por defecto `dots-v`. */
  triggerIcon?: IconName;
  /** Disparador propio (por ejemplo el avatar del usuario en el header). */
  renderTrigger?: (props: MenuTriggerProps) => ReactNode;
  /** Alineación del menú respecto del disparador. Por defecto `start`. */
  align?: 'start' | 'end';
  disabled?: boolean;
}

/**
 * Menú desplegable (react-menu de SVAR) con teclado completo: ↑/↓, Inicio/Fin, Enter, Esc; el foco vuelve al disparador.
 */
export function Menu({
  items,
  onSelect,
  label,
  trigger = 'icon',
  triggerIcon = 'dots-v',
  renderTrigger,
  align = 'start',
  disabled,
}: MenuProps) {
  const uid = useId();
  const triggerId = `menu-trigger-${uid}`;
  const menuId = `menu-${uid}`;
  const menuClass = `app-menu-${uid}`;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // El disparador se guarda en estado (ref callback estable): es el ancla del menú y adonde vuelve el foco.
  const [triggerEl, setTriggerEl] = useState<HTMLButtonElement | null>(null);
  const open = anchor !== null;
  const options = useMemo(() => toSvarOptions(items), [items]);

  const close = (refocus: boolean) => {
    setAnchor(null);
    if (refocus) triggerEl?.focus();
  };

  useMenuA11y({
    open,
    menuClass,
    menuId,
    labelledBy: triggerId,
    entries: items,
    onClose: () => close(true),
  });

  const toggle = () => {
    if (disabled) return;
    setAnchor((current) => (current ? null : triggerEl));
  };

  const triggerProps: MenuTriggerProps = {
    ref: setTriggerEl,
    id: triggerId,
    type: 'button',
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: toggle,
    onKeyDown: (event) => {
      if (event.key === 'ArrowDown' && !open) {
        event.preventDefault();
        toggle();
      }
    },
  };

  const triggerAttrs: TriggerAttrs = {
    id: triggerId,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
  };

  return (
    <>
      {renderTrigger ? (
        renderTrigger(triggerProps)
      ) : (
        <span className="app-contents" onKeyDown={triggerProps.onKeyDown}>
          {trigger === 'icon' ? (
            <IconButton
              icon={triggerIcon}
              label={label}
              disabled={disabled}
              onClick={toggle}
              trigger={triggerAttrs}
              buttonRef={setTriggerEl}
            />
          ) : (
            <MenuTextTrigger label={label} disabled={disabled} onClick={toggle} attrs={triggerAttrs} buttonRef={setTriggerEl} />
          )}
        </span>
      )}
      {open ? (
        <Portal>
          <SvarMenuTyped
            options={options}
            parent={anchor}
            at={align === 'end' ? 'bottom-end' : 'bottom-start'}
            css={`app-menu ${menuClass}`}
            onClick={(event: IMenuOptionClick) => {
              const option: SvarOption | null = event.option;
              if (!option) {
                // Clic afuera: se cierra sin mover el foco (el usuario ya está en otro lado).
                close(false);
                return;
              }
              if (option.disabled) return;
              close(true);
              onSelect(String(option.id));
            }}
          />
        </Portal>
      ) : null}
    </>
  );
}

interface TriggerAttrs {
  id: string;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
}

/** Disparador de texto: botón secundario con la etiqueta y una flecha. */
function MenuTextTrigger({
  label,
  disabled,
  onClick,
  attrs,
  buttonRef,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  attrs: TriggerAttrs;
  buttonRef: (el: HTMLButtonElement | null) => void;
}) {
  return (
    <BaseButton
      variant="secondary"
      disabled={disabled}
      onClick={onClick}
      trigger={attrs}
      buttonRef={buttonRef}
      extraClass="app-button--menu"
    >
      {label}
      <Icon name="angle-down" size={16} />
    </BaseButton>
  );
}

/* ------------------------------------------------------------------------- */
/* ContextMenu                                                                */
/* ------------------------------------------------------------------------- */

export interface ContextMenuHandle<C> {
  /** Abre el menú en una posición de la ventana con un contexto (para abrirlo desde eventos de otra librería). */
  open: (point: { x: number; y: number }, context: C, anchor?: HTMLElement) => void;
  close: () => void;
}

export interface ContextMenuProps<C> {
  /** Ítems fijos o calculados según el contexto. */
  items: MenuEntry[] | ((context: C) => MenuEntry[]);
  onSelect: (id: string, context: C) => void;
  /**
   * Del elemento clickeado al contexto (por ejemplo la tarea). Si devuelve null, se muestra el menú del navegador.
   * Si no se pasa, el menú se abre siempre con contexto `undefined`.
   */
  resolveContext?: (target: HTMLElement) => C | null;
  /** Nombre accesible del menú ("Acciones de la tarea"). */
  label: string;
  children?: ReactNode;
  ref?: Ref<ContextMenuHandle<C>>;
}

interface OpenState<C> {
  x: number;
  y: number;
  context: C;
  anchor: HTMLElement | null;
  returnFocus: HTMLElement | null;
}

/**
 * Menú contextual: clic derecho o Shift+F10 / tecla Menú sobre el contenido. Mismo teclado que Menu.
 */
export function ContextMenu<C = undefined>({ items, onSelect, resolveContext, label, children, ref }: ContextMenuProps<C>) {
  const uid = useId();
  const menuId = `context-menu-${uid}`;
  const menuClass = `app-menu-${uid}`;
  const [state, setState] = useState<OpenState<C> | null>(null);

  const entries = useMemo(
    () => (state ? (typeof items === 'function' ? items(state.context) : items) : []),
    [items, state],
  );
  const options = useMemo(() => toSvarOptions(entries), [entries]);

  const close = (refocus: boolean) => {
    if (refocus) state?.returnFocus?.focus();
    setState(null);
  };

  useMenuA11y({
    open: state !== null,
    menuClass,
    menuId,
    label,
    entries,
    onClose: () => close(true),
  });

  const openAt = (point: { x: number; y: number }, context: C, anchor?: HTMLElement) => {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setState({ x: point.x, y: point.y, context, anchor: anchor ?? null, returnFocus: active });
  };

  useImperativeHandle(ref, () => ({ open: openAt, close: () => setState(null) }));

  const onContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const context = resolveContext ? resolveContext(target) : (undefined as C);
    if (context === null) return;
    event.preventDefault();
    let { clientX: x, clientY: y } = event;
    // Desde el teclado (Shift+F10) no hay coordenadas: se abre debajo del elemento enfocado.
    if (x === 0 && y === 0) {
      const rect = target.getBoundingClientRect();
      x = rect.left;
      y = rect.bottom;
    }
    openAt({ x: x + 1, y: y + 1 }, context, target);
  };

  return (
    <>
      {children ? (
        <div className="app-contents" onContextMenu={onContextMenu}>
          {children}
        </div>
      ) : null}
      {state ? (
        <Portal>
          <SvarMenuTyped
            key={`${state.x}:${state.y}`}
            options={options}
            parent={state.anchor ?? undefined}
            at="point"
            left={state.x}
            top={state.y}
            css={`app-menu ${menuClass}`}
            context={state.context}
            onClick={(event: IMenuOptionClick) => {
              const option: SvarOption | null = event.option;
              if (!option) {
                close(false);
                return;
              }
              if (option.disabled) return;
              const context = state.context;
              close(true);
              onSelect(String(option.id), context);
            }}
          />
        </Portal>
      ) : null}
    </>
  );
}
