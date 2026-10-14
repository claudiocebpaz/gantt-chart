import { DatePicker } from '@svar-ui/react-core';
import { useMemo, useRef } from 'react';
import { useControlA11y } from './FormField';
import { formatDisplayDate, isoToLocalDate, localDateToIso, parseDisplayDate } from './internal/dates';
import { setAttrs, useDomPatch } from './internal/dom';

export interface DateInputProps {
  /** Fecha "YYYY-MM-DD" o null (vacío). */
  value: string | null;
  /** Recibe "YYYY-MM-DD" o null si se borró. */
  onChange: (value: string | null) => void;
  /** Permite dejarla vacía (botón "Borrar" y cruz). Por defecto false. */
  clearable?: boolean;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  id?: string;
  ariaLabel?: string;
}

/**
 * Fecha date-only sobre el DatePicker de SVAR. La conversión a Date queda adentro (internal/dates.ts) y es segura
 * con cambio de horario a medianoche. Se puede tipear "dd/mm/aaaa"; con teclado, Alt+↓ abre el calendario.
 */
export function DateInput({
  value,
  onChange,
  clearable = false,
  placeholder = 'dd/mm/aaaa',
  disabled,
  invalid,
  required,
  id,
  ariaLabel,
}: DateInputProps) {
  const a11y = useControlA11y({ id, invalid, required, ariaLabel });
  const hostRef = useRef<HTMLDivElement>(null);
  // Una sola instancia de Date por valor: el DatePicker sincroniza su estado con un efecto sobre `value`.
  const dateValue = useMemo(() => isoToLocalDate(value) ?? undefined, [value]);

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('input'), {
      autocomplete: 'off',
      inputmode: 'numeric',
      required: a11y.required || null,
      'aria-required': a11y.required ? 'true' : null,
      'aria-invalid': a11y.invalid ? 'true' : null,
      'aria-describedby': a11y.describedBy,
      'aria-label': a11y.ariaLabel,
      'aria-haspopup': 'dialog',
    });
  });

  return (
    <div
      ref={hostRef}
      className="app-date"
      onKeyDown={(event) => {
        // El DatePicker de SVAR solo abre con clic: Alt+↓ (patrón de combobox) y ↓ lo abren desde el teclado.
        if (event.key === 'ArrowDown' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          event.target.click();
        }
      }}
    >
      <DatePicker
        id={a11y.id}
        value={dateValue}
        format={formatDisplayDate}
        editable={(text) => {
          const parsed = parseDisplayDate(text);
          // Vacío en un campo obligatorio: se conserva el valor anterior (Invalid Date = SVAR no cambia nada).
          if (parsed === null && !clearable) return new Date(Number.NaN);
          return parsed;
        }}
        clear={clearable}
        buttons={clearable ? ['clear', 'today'] : ['today']}
        placeholder={placeholder}
        disabled={disabled}
        error={a11y.invalid}
        onChange={({ value: next }) => {
          const iso = next ? localDateToIso(next) : null;
          if (iso !== value) onChange(iso);
        }}
      />
    </div>
  );
}
