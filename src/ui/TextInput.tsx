import { Text } from '@svar-ui/react-core';
import { useRef, useState } from 'react';
import { BaseButton } from './Button';
import { useControlA11y } from './FormField';
import { wxiClass, type IconName } from './Icon';
import { cx, setAttrs, useDomPatch } from './internal/dom';

export interface TextInputProps {
  value: string;
  onChange: (value: string) => void;
  /** `email` ajusta teclado, autocapitalización y corrector. `password` oculta el texto. */
  type?: 'text' | 'email' | 'password';
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /** Si no se pasa, lo toma del FormField (error → inválido). */
  invalid?: boolean;
  required?: boolean;
  /** Valor de `autocomplete` (username, current-password, new-password, name, email, off…). */
  autoComplete?: string;
  name?: string;
  maxLength?: number;
  autoFocus?: boolean;
  /** Selecciona el texto al enfocar (con autoFocus). */
  selectOnFocus?: boolean;
  /** `lg` (40 px) solo en pantallas de acceso. */
  size?: 'md' | 'lg';
  /** Ícono a la izquierda (por ejemplo `search`). */
  icon?: IconName;
  /** Muestra una cruz para vaciar el campo. */
  clearable?: boolean;
  /** Con `type="password"`, agrega el botón Mostrar/Ocultar. */
  revealable?: boolean;
  id?: string;
  /** Nombre accesible cuando no hay FormField (por ejemplo, un buscador). */
  ariaLabel?: string;
}

export function TextInput({
  value,
  onChange,
  type = 'text',
  placeholder,
  disabled,
  readOnly,
  invalid,
  required,
  autoComplete,
  name,
  maxLength,
  autoFocus,
  selectOnFocus,
  size = 'md',
  icon,
  clearable,
  revealable,
  id,
  ariaLabel,
}: TextInputProps) {
  const a11y = useControlA11y({ id, invalid, required, ariaLabel });
  const [revealed, setRevealed] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const isPassword = type === 'password';
  const showReveal = isPassword && revealable;

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('input'), {
      name,
      autocomplete: autoComplete,
      maxlength: maxLength,
      required: a11y.required || null,
      'aria-required': a11y.required ? 'true' : null,
      'aria-invalid': a11y.invalid ? 'true' : null,
      'aria-describedby': a11y.describedBy,
      'aria-label': a11y.ariaLabel,
      inputmode: type === 'email' ? 'email' : null,
      autocapitalize: type === 'email' || isPassword ? 'none' : null,
      spellcheck: type === 'email' || isPassword ? 'false' : null,
    });
  });

  return (
    <div
      ref={hostRef}
      className={cx('app-input', size === 'lg' && 'app-input--lg', showReveal && 'app-input--with-action')}
    >
      <Text
        id={a11y.id}
        value={value}
        type={isPassword && !revealed ? 'password' : 'text'}
        placeholder={placeholder}
        disabled={disabled}
        readonly={readOnly}
        error={a11y.invalid}
        focus={autoFocus}
        select={selectOnFocus}
        clear={clearable}
        icon={wxiClass(icon) || undefined}
        css={icon ? 'wx-icon-left' : undefined}
        onChange={({ value: next }) => {
          const text = String(next ?? '');
          if (text !== value) onChange(text);
        }}
      />
      {showReveal ? (
        <BaseButton
          variant="ghost"
          extraClass="app-input__action"
          ariaLabel={revealed ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          trigger={{ 'aria-pressed': revealed, 'aria-controls': a11y.id }}
          disabled={disabled}
          onClick={() => setRevealed((r) => !r)}
        >
          {revealed ? 'Ocultar' : 'Mostrar'}
        </BaseButton>
      ) : null}
    </div>
  );
}
