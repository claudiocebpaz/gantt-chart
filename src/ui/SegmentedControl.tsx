import { Segmented } from '@svar-ui/react-core';
import { useRef } from 'react';
import { useFieldContext } from './FormField';
import { wxiClass, type IconName } from './Icon';
import { cx, setAttrs, useDomPatch } from './internal/dom';

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  /** Solo íconos wxi (no SVG propios). */
  icon?: IconName;
  disabled?: boolean;
}

export interface SegmentedControlProps<V extends string> {
  value: V;
  onChange: (value: V) => void;
  options: SegmentedOption<V>[];
  /** Nombre del grupo para lectores ("Vista", "Zoom"). Si está dentro de un FormField, toma su etiqueta. */
  ariaLabel?: string;
  size?: 'sm' | 'md';
}

/** Grupo de 2–4 opciones excluyentes (Gantt/Lista, Día/Semana/Mes, filtros). Cada opción anuncia aria-pressed. */
export function SegmentedControl<V extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = 'md',
}: SegmentedControlProps<V>) {
  const field = useFieldContext();
  const hostRef = useRef<HTMLDivElement>(null);

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('.wx-segmented'), {
      role: 'group',
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabel ? null : field?.labelId,
    });
    root.querySelectorAll('button').forEach((button, index) => {
      const option = options[index];
      setAttrs(button, {
        type: 'button',
        'aria-pressed': option ? String(option.value === value) : null,
        disabled: option?.disabled ?? false,
      });
    });
  });

  return (
    <div ref={hostRef} className={cx('app-segmented', size === 'sm' && 'app-segmented--sm')}>
      <Segmented
        value={value}
        options={options.map((o) => ({ id: o.value, label: o.label, icon: wxiClass(o.icon) || undefined }))}
        onChange={({ value: next }) => {
          if (next !== value) onChange(next as V);
        }}
      />
    </div>
  );
}
