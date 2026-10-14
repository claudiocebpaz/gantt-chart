import { Combo, MultiCombo } from '@svar-ui/react-core';
import { useMemo, useRef, type FC, type KeyboardEvent, type ReactNode } from 'react';
import { Avatar } from './Avatar';
import { useControlA11y } from './FormField';
import { setAttrs, svarListOpen, useDomPatch } from './internal/dom';

export interface UserPickerOption {
  id: string;
  name: string;
  avatarUrl?: string | null;
  /** Texto secundario en la lista (por ejemplo el email). */
  detail?: string;
}

interface CommonProps {
  users: UserPickerOption[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  id?: string;
  ariaLabel?: string;
}

export interface SingleUserPickerProps extends CommonProps {
  multiple?: false;
  value: string | null;
  onChange: (value: string | null) => void;
  /** Permite dejarlo vacío (cruz para borrar). Por defecto true. */
  allowEmpty?: boolean;
}

export interface MultiUserPickerProps extends CommonProps {
  multiple: true;
  value: string[];
  onChange: (value: string[]) => void;
}

export type UserPickerProps = SingleUserPickerProps | MultiUserPickerProps;

interface SvarUserOption {
  id: string;
  label: string;
  avatarUrl: string | null;
  detail?: string;
}

/*
 * Combo y MultiCombo aceptan una función `children` que recibe `{ option }` (documentado en la skill: core/combo.md,
 * core/multicombo.md), pero los tipos instalados de 2.6.1 declaran `children?: ReactNode`. Se declara acá la firma
 * documentada. Registrado en SVAR_SURFACE.md.
 */
type OptionTemplate = (ctx: { option: SvarUserOption }) => ReactNode;
const ComboWithTemplate = Combo as unknown as FC<Omit<Parameters<typeof Combo>[0], 'children'> & { children?: OptionTemplate }>;
const MultiComboWithTemplate = MultiCombo as unknown as FC<
  Omit<Parameters<typeof MultiCombo>[0], 'children'> & { children?: OptionTemplate }
>;

function renderOption({ option }: { option: SvarUserOption }) {
  return (
    <span className="app-user-option">
      <Avatar user={{ id: option.id, name: option.label, avatarUrl: option.avatarUrl }} size={24} decorative />
      <span className="app-user-option__text">
        <span className="app-user-option__name">{option.label}</span>
        {option.detail ? <span className="app-user-option__detail">{option.detail}</span> : null}
      </span>
    </span>
  );
}

/**
 * Selector de usuarios con buscador y avatar. Simple (responsable, con "Sin asignar") o múltiple (miembros, con chips).
 * Teclado: escribir filtra, ↑/↓ recorre, Enter elige.
 */
export function UserPicker(props: UserPickerProps) {
  const { users, placeholder, disabled, invalid, required, id, ariaLabel } = props;
  const a11y = useControlA11y({ id, invalid, required, ariaLabel });
  const hostRef = useRef<HTMLDivElement>(null);

  const options = useMemo<SvarUserOption[]>(
    () => users.map((u) => ({ id: u.id, label: u.name, avatarUrl: u.avatarUrl ?? null, detail: u.detail })),
    [users],
  );

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('input'), {
      role: 'combobox',
      'aria-autocomplete': 'list',
      autocomplete: 'off',
      'aria-required': a11y.required ? 'true' : null,
      'aria-invalid': a11y.invalid ? 'true' : null,
      'aria-describedby': a11y.describedBy,
      'aria-label': a11y.ariaLabel,
    });
  });

  // Enter con la lista abierta elige una persona: no tiene que enviar el formulario que contiene al selector.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && svarListOpen()) event.preventDefault();
  };

  if (props.multiple) {
    const { value, onChange } = props;
    return (
      <div ref={hostRef} className="app-user-picker app-user-picker--multiple" onKeyDown={onKeyDown}>
        <MultiComboWithTemplate
          id={a11y.id}
          value={value}
          options={options}
          placeholder={placeholder ?? 'Buscar personas…'}
          disabled={disabled}
          error={a11y.invalid}
          checkboxes
          onChange={({ value: next }) => onChange(next.map(String))}
        >
          {renderOption}
        </MultiComboWithTemplate>
      </div>
    );
  }

  const { value, onChange, allowEmpty = true } = props;
  const selected = options.find((o) => o.id === value);

  return (
    <div ref={hostRef} className="app-user-picker" onKeyDown={onKeyDown}>
      {selected ? (
        <span className="app-user-picker__selected-avatar" aria-hidden="true">
          <Avatar user={{ id: selected.id, name: selected.label, avatarUrl: selected.avatarUrl }} size={20} decorative />
        </span>
      ) : null}
      <ComboWithTemplate
        id={a11y.id}
        value={value ?? ''}
        options={options}
        placeholder={placeholder ?? (allowEmpty ? 'Sin asignar' : 'Elegí una persona')}
        disabled={disabled}
        error={a11y.invalid}
        clear={allowEmpty}
        css={selected ? 'app-user-picker__combo--with-avatar' : undefined}
        onChange={({ value: next }) => {
          const text = next === '' ? null : String(next);
          if (text !== value) onChange(text);
        }}
      >
        {renderOption}
      </ComboWithTemplate>
    </div>
  );
}
