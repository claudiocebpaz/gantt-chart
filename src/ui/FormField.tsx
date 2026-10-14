import { createContext, useContext, useId, type ReactNode } from 'react';
import { Icon } from './Icon';
import { cx } from './internal/dom';

interface FieldContextValue {
  inputId: string;
  labelId: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Uso interno de los controles: toman id, aria-describedby e invalid del FormField que los envuelve. */
export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}

/** Props comunes de los controles de formulario, resueltas contra el FormField. */
export function useControlA11y(props: { id?: string; invalid?: boolean; required?: boolean; ariaLabel?: string }) {
  const field = useFieldContext();
  const ownId = useId();
  return {
    id: props.id ?? field?.inputId ?? `ctl-${ownId}`,
    invalid: props.invalid ?? field?.invalid ?? false,
    required: props.required ?? field?.required ?? false,
    describedBy: field?.describedBy,
    labelId: field?.labelId,
    ariaLabel: props.ariaLabel,
  };
}

export interface FormFieldProps {
  label: string;
  children: ReactNode;
  /** Ayuda debajo del control. El error la reemplaza. */
  hint?: ReactNode;
  /** Mensaje de error. Si está, el control queda inválido (aria-invalid) y lo anuncia. */
  error?: string | null;
  required?: boolean;
  /** Oculta la etiqueta visualmente (sigue para lectores). */
  labelHidden?: boolean;
  /** Id del control; si no, se genera. */
  id?: string;
  /** Acción a la derecha de la etiqueta (por ejemplo "¿Olvidaste tu contraseña?"). */
  labelAction?: ReactNode;
}

/** Etiqueta + control + ayuda/error con los ids conectados (docs/ui-ux.md §4.1). */
export function FormField({ label, children, hint, error, required = false, labelHidden, id, labelAction }: FormFieldProps) {
  const auto = useId();
  const inputId = id ?? `field-${auto}`;
  const labelId = `${inputId}-label`;
  const messageId = `${inputId}-message`;
  const hasMessage = Boolean(error) || Boolean(hint);

  const value: FieldContextValue = {
    inputId,
    labelId,
    describedBy: hasMessage ? messageId : undefined,
    invalid: Boolean(error),
    required,
  };

  return (
    <div className={cx('app-field', error && 'app-field--invalid')}>
      <div className={cx('app-field__label-row', labelHidden && 'app-visually-hidden')}>
        <label className="app-field__label" htmlFor={inputId} id={labelId}>
          {label}
          {required ? (
            <span className="app-field__required" aria-hidden="true">
              {' *'}
            </span>
          ) : null}
        </label>
        {labelAction ? <span className="app-field__label-action">{labelAction}</span> : null}
      </div>
      <FieldContext.Provider value={value}>{children}</FieldContext.Provider>
      {error ? (
        <p className="app-field__error" id={messageId}>
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="app-field__hint" id={messageId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
