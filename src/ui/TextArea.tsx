import { TextArea as SvarTextArea } from '@svar-ui/react-core';
import { useRef } from 'react';
import { useControlA11y } from './FormField';
import { setAttrs, useDomPatch } from './internal/dom';

export interface TextAreaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  required?: boolean;
  maxLength?: number;
  /** Alto inicial en líneas (por defecto 4). Se puede agrandar a mano. */
  rows?: number;
  name?: string;
  id?: string;
  ariaLabel?: string;
}

export function TextArea({
  value,
  onChange,
  placeholder,
  disabled,
  readOnly,
  invalid,
  required,
  maxLength,
  rows = 4,
  name,
  id,
  ariaLabel,
}: TextAreaProps) {
  const a11y = useControlA11y({ id, invalid, required, ariaLabel });
  const hostRef = useRef<HTMLDivElement>(null);

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('textarea'), {
      name,
      rows,
      maxlength: maxLength,
      required: a11y.required || null,
      'aria-required': a11y.required ? 'true' : null,
      'aria-invalid': a11y.invalid ? 'true' : null,
      'aria-describedby': a11y.describedBy,
      'aria-label': a11y.ariaLabel,
    });
  });

  return (
    <div ref={hostRef} className="app-textarea" style={{ ['--app-textarea-rows' as string]: rows }}>
      <SvarTextArea
        id={a11y.id}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        readonly={readOnly}
        error={a11y.invalid}
        onChange={({ value: next }) => {
          if (next !== value) onChange(next);
        }}
      />
    </div>
  );
}
