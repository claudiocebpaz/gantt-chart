/**
 * Utilidades internas de /src/ui (no se exportan desde el barrel).
 */
import { useLayoutEffect, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';

/** Une clases ignorando las vacías. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

type AttrValue = string | number | boolean | null | undefined;

/** Pone o quita atributos: `null`, `undefined` y `false` lo quitan; `true` lo deja vacío. */
export function setAttrs(el: Element | null | undefined, attrs: Record<string, AttrValue>): void {
  if (!el) return;
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) el.removeAttribute(name);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
}

/**
 * Completa el markup que renderiza SVAR con atributos que su API no expone (aria-*, autocomplete, name, type de
 * los botones…). Corre después de cada render, antes de pintar.
 *
 * Es una extensión registrada en EXTENSIONS.md ("Atributos de accesibilidad sobre el markup de SVAR Core"):
 * solo agrega atributos que SVAR no maneja; nunca cambia clases, estructura ni eventos.
 */
export function useDomPatch(ref: RefObject<HTMLElement | null>, patch: (root: HTMLElement) => void): void {
  useLayoutEffect(() => {
    if (ref.current) patch(ref.current);
  });
}

/** Elementos que pueden recibir foco con Tab dentro de un contenedor. */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute('inert') && el.getClientRects().length > 0,
  );
}

/** Mantiene el Tab dentro de `root` (para modales). Devuelve true si manejó el evento. */
export function trapTab(root: HTMLElement, event: KeyboardEvent | ReactKeyboardEvent): boolean {
  if (event.key !== 'Tab') return false;
  const items = focusableWithin(root);
  if (items.length === 0) {
    event.preventDefault();
    return true;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !root.contains(active))) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && (active === last || !root.contains(active))) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

/**
 * Hay una lista desplegable de SVAR abierta (Combo, MultiCombo): Esc y Enter son para ella, no para el modal, el
 * drawer ni el formulario que la contienen. `.wx-popup` y `.wx-list` son clases documentadas (core/combo.md).
 */
export function svarListOpen(): boolean {
  return document.querySelector('.wx-popup .wx-list') !== null;
}
