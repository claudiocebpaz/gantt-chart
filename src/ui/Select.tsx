import { Select as SvarSelect } from '@svar-ui/react-core';
import { useRef, useState } from 'react';
import { useControlA11y } from './FormField';
import { setAttrs, useDomPatch } from './internal/dom';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  /** Valor seleccionado, o null si no hay (se ve el placeholder). */
  value: string | null;
  onChange: (value: string | null) => void;
  options: SelectOption[];
  /**
   * Texto de la opción vacía ("Sin fase", "Todas"). Si se pasa, el usuario puede elegirla y `onChange` recibe null.
   * Si no, la opción vacía queda oculta.
   */
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  ariaLabel?: string;
}

/**
 * `<select>` nativo estilado (el más accesible y el mejor en móvil), sobre el Select de SVAR.
 * El Select de SVAR toma `value` solo al montar: si el valor cambia desde afuera, se re-monta.
 */
export function Select({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  invalid,
  required,
  name,
  id,
  ariaLabel,
}: SelectProps) {
  const a11y = useControlA11y({ id, invalid, required, ariaLabel });
  const hostRef = useRef<HTMLDivElement>(null);
  const current = value ?? '';

  // Valor que muestra el <select> y versión para re-montarlo cuando el valor llega de afuera.
  const [shown, setShown] = useState(current);
  const [version, setVersion] = useState(0);
  if (shown !== current) {
    setShown(current);
    setVersion((v) => v + 1);
  }

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('select'), {
      name,
      required: a11y.required || null,
      'aria-required': a11y.required ? 'true' : null,
      'aria-invalid': a11y.invalid ? 'true' : null,
      'aria-describedby': a11y.describedBy,
      'aria-label': a11y.ariaLabel,
    });
    const empty = root.querySelector('option[value=""]');
    setAttrs(empty, { hidden: !placeholder, disabled: !placeholder });
  });

  return (
    <div ref={hostRef} className="app-select">
      <SvarSelect
        key={version}
        id={a11y.id}
        value={current}
        options={options.map((o) => ({ id: o.value, label: o.label }))}
        placeholder={placeholder ?? ''}
        disabled={disabled}
        error={a11y.invalid}
        onChange={({ value: next }) => {
          const text = String(next);
          setShown(text);
          onChange(text === '' ? null : text);
        }}
      />
    </div>
  );
}
