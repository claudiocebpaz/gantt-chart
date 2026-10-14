import { Checkbox as SvarCheckbox } from '@svar-ui/react-core';
import { useId, useRef } from 'react';
import { setAttrs, useDomPatch } from './internal/dom';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Etiqueta visible (clickeable). */
  label: string;
  /** Texto secundario debajo de la etiqueta. */
  description?: string;
  disabled?: boolean;
  name?: string;
  id?: string;
}

export function Checkbox({ checked, onChange, label, description, disabled, name, id }: CheckboxProps) {
  const auto = useId();
  const inputId = id ?? `check-${auto}`;
  const descriptionId = `${inputId}-description`;
  const hostRef = useRef<HTMLDivElement>(null);

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('input'), {
      name,
      'aria-describedby': description ? descriptionId : null,
    });
  });

  return (
    <div ref={hostRef} className="app-checkbox">
      <SvarCheckbox id={inputId} label={label} value={checked} disabled={disabled} onChange={({ value }) => onChange(value)} />
      {description ? (
        <p className="app-checkbox__description" id={descriptionId}>
          {description}
        </p>
      ) : null}
    </div>
  );
}
