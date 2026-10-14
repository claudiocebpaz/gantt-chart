// Atajos de la pantalla del proyecto (docs/ui-ux.md §4.5). Se ignoran con el foco en un campo de texto, dentro de un
// diálogo (drawer, modal, menú) o con modificadores. Supr / Backspace y Shift+F10 los resuelven el Gantt y la Lista.
import { useEffect, useRef } from 'react';

export interface ProjectShortcuts {
  /** `n`: nueva tarea (debajo de la seleccionada). */
  onNewTask?: () => void;
  /** `g` `l` / `g` `g`: cambiar de vista. */
  onView: (view: 'gantt' | 'list') => void;
  /** `Enter` sobre el Gantt con una tarea seleccionada: abrir el detalle. */
  onOpenSelected?: () => void;
  /** `?`: ayuda de atajos. */
  onHelp: () => void;
}

/** Tiempo para la segunda tecla de `g` `l` / `g` `g`. */
const CHORD_MS = 1200;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest('input, textarea, select, [role="dialog"], [role="menu"], [role="listbox"]')) return true;
  return false;
}

export function useProjectShortcuts(handlers: ProjectShortcuts): void {
  const live = useRef(handlers);
  useEffect(() => {
    live.current = handlers;
  });

  useEffect(() => {
    let chord = 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const h = live.current;
      const key = event.key;
      if (chord && Date.now() - chord < CHORD_MS && (key === 'l' || key === 'g')) {
        chord = 0;
        event.preventDefault();
        h.onView(key === 'l' ? 'list' : 'gantt');
        return;
      }
      chord = 0;
      if (key === 'g') {
        chord = Date.now();
        return;
      }
      if (key === 'n' && h.onNewTask) {
        event.preventDefault();
        h.onNewTask();
      } else if (key === '?') {
        event.preventDefault();
        h.onHelp();
      } else if (key === 'Enter' && h.onOpenSelected && event.target instanceof HTMLElement) {
        // Solo en el Gantt: en la Lista, Enter edita la celda.
        if (event.target.closest('[data-project-view="gantt"]')) h.onOpenSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
