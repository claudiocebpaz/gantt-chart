import { Text } from '@svar-ui/react-core';
import { useRef } from 'react';
import { useControlA11y } from './FormField';
import { cx, setAttrs, useDomPatch } from './internal/dom';

export interface NumberInputProps {
  /** `null` = vacío. */
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  /** Paso de las flechas del teclado. Por defecto 1. */
  step?: number;
  /** Texto fijo a la derecha (por ejemplo "%"). */
  suffix?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  required?: boolean;
  id?: string;
  ariaLabel?: string;
}

/**
 * Número entero o decimal con flechas de teclado (input nativo `type=number`, rol spinbutton).
 * Valores fuera de [min, max] se recortan al perder el foco.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  placeholder,
  disabled,
  readOnly,
  invalid,
  required,
  id,
  ariaLabel,
}: NumberInputProps) {
  const a11y = useControlA11y({ id, invalid, required, ariaLabel });
  const hostRef = useRef<HTMLDivElement>(null);

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('input'), {
      min,
      max,
      step,
      inputmode: Number.isInteger(step) ? 'numeric' : 'decimal',
      required: a11y.required || null,
      'aria-required': a11y.required ? 'true' : null,
      'aria-invalid': a11y.invalid ? 'true' : null,
      'aria-describedby': a11y.describedBy,
      'aria-label': a11y.ariaLabel,
    });
  });

  function clamp(n: number): number {
    let result = n;
    if (min !== undefined) result = Math.max(min, result);
    if (max !== undefined) result = Math.min(max, result);
    return result;
  }

  return (
    <div ref={hostRef} className={cx('app-number', suffix && 'app-number--suffix')}>
      <Text
        id={a11y.id}
        type="number"
        value={value === null ? '' : value}
        placeholder={placeholder}
        disabled={disabled}
        readonly={readOnly}
        error={a11y.invalid}
        onChange={({ value: raw, input }) => {
          const text = String(raw ?? '').trim();
          if (text === '') {
            if (value !== null) onChange(null);
            return;
          }
          const parsed = Number(text);
          if (Number.isNaN(parsed)) return;
          // Mientras tipea no se recorta (permite escribir "1" camino a "15"); al confirmar, sí.
          const next = input ? parsed : clamp(parsed);
          if (next !== value) onChange(next);
        }}
      />
      {suffix ? (
        <span className="app-number__suffix" aria-hidden="true">
          {suffix}
        </span>
      ) : null}
    </div>
  );
}
