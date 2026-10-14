import { Button as SvarButton } from '@svar-ui/react-core';
import { useRef, type ReactNode, type Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { cx, setAttrs, useDomPatch } from './internal/dom';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ghost-danger';

export interface ButtonProps {
  children: ReactNode;
  /** Por defecto `secondary`. */
  variant?: ButtonVariant;
  /** `lg` (40 px) solo en pantallas de acceso. */
  size?: 'md' | 'lg';
  /** Ícono a la izquierda del texto. */
  icon?: IconName;
  /** Por defecto `button`: nunca envía un formulario sin querer. */
  type?: 'button' | 'submit';
  disabled?: boolean;
  /** Muestra un spinner, anuncia `aria-busy` e ignora clics. */
  loading?: boolean;
  /** Texto mientras `loading` (por ejemplo "Guardando…"). */
  loadingLabel?: string;
  /** Ocupa todo el ancho del contenedor. */
  block?: boolean;
  /** Tooltip. */
  title?: string;
  onClick?: () => void;
}

/** Atributos de disparador de menú/popup (los usa Menu). */
export interface PopupTriggerAttrs {
  id?: string;
  'aria-haspopup'?: 'menu' | 'dialog' | 'listbox';
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  'aria-pressed'?: boolean;
}

const SVAR_TYPE: Record<ButtonVariant, 'primary' | 'danger' | undefined> = {
  primary: 'primary',
  secondary: undefined,
  ghost: undefined,
  danger: 'danger',
  'ghost-danger': undefined,
};

interface BaseButtonProps extends ButtonProps {
  ariaLabel?: string;
  extraClass?: string;
  trigger?: PopupTriggerAttrs;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** Implementación compartida por Button e IconButton (interna). */
export function BaseButton({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  type = 'button',
  disabled = false,
  loading = false,
  loadingLabel,
  block = false,
  title,
  onClick,
  ariaLabel,
  extraClass,
  trigger,
  buttonRef,
}: BaseButtonProps) {
  const hostRef = useRef<HTMLSpanElement>(null);

  useDomPatch(hostRef, (root) => {
    const button = root.querySelector('button');
    setAttrs(button, {
      type,
      'aria-label': ariaLabel,
      'aria-busy': loading ? 'true' : null,
      'aria-disabled': loading ? 'true' : null,
      id: trigger?.id,
      'aria-haspopup': trigger?.['aria-haspopup'],
      'aria-expanded': trigger?.['aria-expanded'] === undefined ? null : String(trigger['aria-expanded']),
      'aria-controls': trigger?.['aria-controls'],
      'aria-pressed': trigger?.['aria-pressed'] === undefined ? null : String(trigger['aria-pressed']),
    });
    if (buttonRef) assignRef(buttonRef, button);
  });

  const svarType = SVAR_TYPE[variant];
  const css = cx(
    'app-button',
    `app-button--${variant}`,
    size === 'lg' && 'app-button--lg',
    block && 'app-button--block',
    loading && 'app-button--loading',
    extraClass,
  );

  return (
    <span ref={hostRef} className="app-contents">
      <SvarButton
        type={svarType}
        css={css}
        title={title}
        disabled={disabled}
        onClick={(event) => {
          if (loading) {
            event.preventDefault();
            return;
          }
          onClick?.();
        }}
      >
        {loading ? <Spinner size="sm" decorative /> : icon ? <Icon name={icon} size={20} /> : null}
        {loading && loadingLabel ? loadingLabel : children}
      </SvarButton>
    </span>
  );
}

function assignRef<T>(ref: Ref<T>, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/** Botón de texto. Variantes: primary, secondary, ghost, danger, ghost-danger. */
export function Button(props: ButtonProps) {
  return <BaseButton {...props} />;
}
