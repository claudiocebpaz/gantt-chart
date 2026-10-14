import type { Ref } from 'react';
import { BaseButton, type PopupTriggerAttrs } from './Button';
import { Icon, type IconName } from './Icon';

export interface IconButtonProps {
  icon: IconName;
  /** Obligatorio: nombre accesible y tooltip. */
  label: string;
  variant?: 'ghost' | 'secondary' | 'primary';
  /** `sm` = 28 px, `md` = 32 px (por defecto). */
  size?: 'sm' | 'md';
  disabled?: boolean;
  /** Estado de toggle (aria-pressed). */
  pressed?: boolean;
  onClick?: () => void;
  /** Atributos ARIA de disparador (aria-expanded, aria-controls, aria-haspopup) para menús y paneles. */
  trigger?: PopupTriggerAttrs;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** Botón cuadrado de solo ícono. Siempre lleva `label` (aria-label + tooltip). */
export function IconButton({
  icon,
  label,
  variant = 'ghost',
  size = 'md',
  disabled,
  pressed,
  onClick,
  trigger,
  buttonRef,
}: IconButtonProps) {
  return (
    <BaseButton
      variant={variant}
      disabled={disabled}
      onClick={onClick}
      title={label}
      ariaLabel={label}
      extraClass={size === 'sm' ? 'app-icon-button app-icon-button--sm' : 'app-icon-button'}
      trigger={pressed === undefined ? trigger : { ...trigger, 'aria-pressed': pressed }}
      buttonRef={buttonRef}
    >
      <Icon name={icon} size={20} />
    </BaseButton>
  );
}
