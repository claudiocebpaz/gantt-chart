import { Tabs as SvarTabs } from '@svar-ui/react-core';
import { useRef } from 'react';
import { wxiClass, type IconName } from './Icon';
import { setAttrs, useDomPatch } from './internal/dom';

export interface TabItem<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
}

export interface TabsProps<V extends string> {
  value: V;
  onChange: (value: V) => void;
  items: TabItem<V>[];
  /** Nombre de la tira para lectores. */
  ariaLabel: string;
}

/**
 * Solo la tira de pestañas (roles tablist/tab, flechas ←/→, Inicio/Fin). El contenido lo maneja la pantalla.
 */
export function Tabs<V extends string>({ value, onChange, items, ariaLabel }: TabsProps<V>) {
  const hostRef = useRef<HTMLDivElement>(null);

  useDomPatch(hostRef, (root) => {
    setAttrs(root.querySelector('.wx-tabs'), { role: 'tablist', 'aria-label': ariaLabel });
    root.querySelectorAll('button').forEach((button, index) => {
      const selected = items[index]?.value === value;
      setAttrs(button, {
        type: 'button',
        role: 'tab',
        'aria-selected': String(selected),
        tabindex: selected ? '0' : '-1',
      });
    });
  });

  function move(delta: number | 'first' | 'last') {
    const index = items.findIndex((i) => i.value === value);
    let next: number;
    if (delta === 'first') next = 0;
    else if (delta === 'last') next = items.length - 1;
    else next = (index + delta + items.length) % items.length;
    const target = items[next];
    if (!target) return;
    onChange(target.value);
    // Después del render, el foco va a la pestaña nueva.
    requestAnimationFrame(() => {
      hostRef.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
    });
  }

  return (
    <div
      ref={hostRef}
      className="app-tabs"
      onKeyDown={(event) => {
        const keys: Record<string, number | 'first' | 'last'> = {
          ArrowRight: 1,
          ArrowLeft: -1,
          Home: 'first',
          End: 'last',
        };
        const delta = keys[event.key];
        if (delta === undefined) return;
        event.preventDefault();
        move(delta);
      }}
    >
      <SvarTabs
        value={value}
        options={items.map((i) => ({ id: i.value, label: i.label, icon: wxiClass(i.icon) || undefined }))}
        onChange={({ value: next }) => {
          if (next !== value) onChange(next as V);
        }}
      />
    </div>
  );
}
